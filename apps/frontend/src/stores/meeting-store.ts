import type { ChatMessage, MediaState, Participant, ReactionEmoji } from '@meetlab/shared';
import { create } from 'zustand';

/**
 * Live meeting state.
 *
 * The single most important decision in this file is what is *not* in it:
 * `RTCPeerConnection` objects and the WebSocket. Those are mutable, stateful
 * browser objects with their own lifecycles. Putting them in a store invites
 * components to re-render when a connection's internals change, and invites
 * React's reconciler to hold references to things that must be explicitly
 * closed. They live in refs inside the hooks that own them; the store holds
 * only the *description* of the meeting, which is what the UI actually
 * renders.
 *
 * `MediaStream` is the deliberate exception. It is an opaque handle passed
 * straight to a `<video>` element rather than something React diffs, and every
 * tile needs to find its peer's stream by id. Keeping streams here avoids
 * threading a second map through the whole tree.
 */

export type ConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  /** The socket dropped and we are retrying with backoff. Media may survive. */
  | 'reconnecting'
  /** Terminal: a new token is required. */
  | 'failed'
  | 'left';

export interface Reaction {
  id: string;
  from: string;
  fromName: string;
  emoji: ReactionEmoji;
  at: number;
}

/** How a peer's WebRTC connection is doing, for the per-tile indicator. */
export type PeerQuality = 'connecting' | 'good' | 'poor' | 'failed';

interface MeetingState {
  status: ConnectionStatus;
  /** Human-readable reason we are disconnected, for the UI to render. */
  statusDetail: string | null;

  roomId: string | null;
  self: Participant | null;

  /** Keyed by participant id. */
  peers: Record<string, Participant>;
  remoteStreams: Record<string, MediaStream>;
  peerQuality: Record<string, PeerQuality>;

  messages: ChatMessage[];
  reactions: Reaction[];
  /** Participant ids currently typing. */
  typingPeers: string[];

  /** Chat messages received while the chat panel was closed. */
  unreadCount: number;

  /* -- actions ----------------------------------------------------------- */
  setStatus: (status: ConnectionStatus, detail?: string | null) => void;
  initialise: (roomId: string, self: Participant, peers: Participant[]) => void;
  addPeer: (peer: Participant) => void;
  removePeer: (peerId: string) => void;
  updatePeerMedia: (peerId: string, media: MediaState) => void;
  setSelfMedia: (media: MediaState) => void;
  setRemoteStream: (peerId: string, stream: MediaStream) => void;
  setPeerQuality: (peerId: string, quality: PeerQuality) => void;
  addMessage: (message: ChatMessage) => void;
  addReaction: (reaction: Reaction) => void;
  expireReaction: (id: string) => void;
  setTyping: (peerId: string, isTyping: boolean) => void;
  clearUnread: () => void;
  reset: () => void;
}

const initialState = {
  status: 'idle' as ConnectionStatus,
  statusDetail: null,
  roomId: null,
  self: null,
  peers: {},
  remoteStreams: {},
  peerQuality: {},
  messages: [],
  reactions: [],
  typingPeers: [],
  unreadCount: 0,
};

export const useMeetingStore = create<MeetingState>()((set) => ({
  ...initialState,

  setStatus: (status, detail = null) => {
    set({ status, statusDetail: detail });
  },

  initialise: (roomId, self, peers) => {
    set({
      roomId,
      self,
      peers: Object.fromEntries(peers.map((peer) => [peer.id, peer])),
      status: 'connected',
      statusDetail: null,
    });
  },

  addPeer: (peer) => {
    set((state) => ({ peers: { ...state.peers, [peer.id]: peer } }));
  },

  /**
   * Removing a peer must clean up *all* the maps keyed by its id.
   *
   * Forgetting one is a real leak: an orphaned `MediaStream` keeps decoding,
   * and its entry keeps the tile's memory alive for the rest of the meeting.
   */
  removePeer: (peerId) => {
    set((state) => {
      const { [peerId]: _removedPeer, ...peers } = state.peers;
      const { [peerId]: _removedStream, ...remoteStreams } = state.remoteStreams;
      const { [peerId]: _removedQuality, ...peerQuality } = state.peerQuality;

      return {
        peers,
        remoteStreams,
        peerQuality,
        typingPeers: state.typingPeers.filter((id) => id !== peerId),
      };
    });
  },

  updatePeerMedia: (peerId, media) => {
    set((state) => {
      const peer = state.peers[peerId];
      if (!peer) return state;
      return { peers: { ...state.peers, [peerId]: { ...peer, media } } };
    });
  },

  setSelfMedia: (media) => {
    set((state) => (state.self ? { self: { ...state.self, media } } : state));
  },

  setRemoteStream: (peerId, stream) => {
    set((state) => ({ remoteStreams: { ...state.remoteStreams, [peerId]: stream } }));
  },

  setPeerQuality: (peerId, quality) => {
    set((state) => ({ peerQuality: { ...state.peerQuality, [peerId]: quality } }));
  },

  addMessage: (message) => {
    set((state) => ({
      // Bounded. An unbounded transcript in a long meeting is a slow memory
      // leak and, worse, a list React has to reconcile on every new message.
      messages: [...state.messages, message].slice(-500),
      unreadCount: state.unreadCount + 1,
    }));
  },

  addReaction: (reaction) => {
    set((state) => ({ reactions: [...state.reactions, reaction].slice(-30) }));
  },

  expireReaction: (id) => {
    set((state) => ({ reactions: state.reactions.filter((r) => r.id !== id) }));
  },

  setTyping: (peerId, isTyping) => {
    set((state) => {
      const present = state.typingPeers.includes(peerId);
      if (isTyping === present) return state;
      return {
        typingPeers: isTyping
          ? [...state.typingPeers, peerId]
          : state.typingPeers.filter((id) => id !== peerId),
      };
    });
  },

  clearUnread: () => {
    set({ unreadCount: 0 });
  },

  reset: () => {
    set(initialState);
  },
}));

/* -------------------------------------------------------------------------- */
/* Selectors                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Why selectors are exported rather than left to call sites.
 *
 * `const { peers } = useMeetingStore()` subscribes the component to the entire
 * store, so a single keystroke in the chat box re-renders every video tile.
 * `useMeetingStore(selectPeerList)` subscribes only to what it reads.
 *
 * The catch, and it is the classic Zustand footgun: a selector that builds a
 * new object or array on every call — `Object.values(...)` here — returns a
 * value that is never reference-equal to the last one. Zustand compares with
 * `Object.is`, so the component re-renders, which re-runs the selector, which
 * produces another new array. React gives up with "Maximum update depth
 * exceeded".
 *
 * The fix is `useShallow` at the call site, and it is required rather than
 * merely advisable:
 *
 *     const peers = useMeetingStore(useShallow(selectPeerList));
 *
 * See `room-page.tsx`. This bug is invisible to TypeScript and to a unit test;
 * it only appears when the component actually mounts.
 */
export const selectPeerList = (state: MeetingState): Participant[] => Object.values(state.peers);

export const selectParticipantCount = (state: MeetingState): number =>
  Object.keys(state.peers).length + (state.self ? 1 : 0);
