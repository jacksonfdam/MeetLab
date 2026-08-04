import type { ClientMessage, ReactionEmoji, ServerMessage } from '@meetlab/shared';
import { Check, Copy, Loader2, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { ChatPanel } from '@/features/chat/chat-panel';
import { ControlBar } from '@/features/controls/control-bar';
import { ParticipantsPanel } from '@/features/participants/participants-panel';
import { ReactionOverlay } from '@/features/reactions/reaction-overlay';
import { VideoGrid } from '@/features/video/video-grid';
import { useLocalMedia } from '@/hooks/use-local-media';
import { useSignaling } from '@/hooks/use-signaling';
import { useWebRtcMesh } from '@/hooks/use-webrtc-mesh';
import { formatDuration } from '@/lib/utils';
import { selectPeerList, useMeetingStore, type PeerQuality } from '@/stores/meeting-store';
import { useSessionStore } from '@/stores/session-store';
import { useSettingsStore } from '@/stores/settings-store';
import { useShallow } from 'zustand/react/shallow';

/**
 * The meeting.
 *
 * This component is the *conductor*: it owns no protocol logic of its own and
 * instead wires four independent pieces together.
 *
 *   useLocalMedia   → the camera and microphone
 *   useSignaling    → the WebSocket to the server
 *   useWebRtcMesh   → one RTCPeerConnection per peer
 *   useMeetingStore → what the UI renders
 *
 * The interesting design decision is the direction of the arrows. Signaling
 * messages come *in* here and are fanned out to the mesh and the store;
 * outbound messages go *out* through one `send`. Neither the mesh nor the
 * store knows the other exists, which is what keeps each of them testable and
 * replaceable on its own.
 */
export function RoomPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();

  const credentials = useSessionStore((state) => state.credentials);
  const clearSession = useSessionStore((state) => state.clear);

  const audioDeviceId = useSettingsStore((state) => state.audioDeviceId);
  const videoDeviceId = useSettingsStore((state) => state.videoDeviceId);

  const self = useMeetingStore((state) => state.self);
  /*
   * `useShallow` is mandatory here, not an optimisation.
   *
   * `selectPeerList` calls `Object.values(...)`, which builds a new array on
   * every invocation. Zustand compares the selector's result with `Object.is`,
   * so a fresh array is always "changed" — the component re-renders, the
   * selector runs again, and React aborts with "Maximum update depth
   * exceeded". `useShallow` compares element by element instead, so an
   * unchanged peer list compares equal and the loop never starts.
   */
  const peers = useMeetingStore(useShallow(selectPeerList));
  const status = useMeetingStore((state) => state.status);
  const statusDetail = useMeetingStore((state) => state.statusDetail);
  const unreadCount = useMeetingStore((state) => state.unreadCount);
  const store = useMeetingStore;

  const [chatOpen, setChatOpen] = useState(false);
  const [participantsOpen, setParticipantsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [startedAt] = useState(() => Date.now());
  const [elapsed, setElapsed] = useState(0);

  const media = useLocalMedia({ audioDeviceId, videoDeviceId });

  /**
   * `send` is reached through a ref because of a genuine ordering problem: the
   * mesh needs to send signaling messages, and the signaling hook needs a
   * message handler that talks to the mesh. One of the two has to be created
   * first. Indirecting through a ref breaks the cycle without either hook
   * having to know about the other.
   */
  const sendRef = useRef<(message: ClientMessage) => void>(() => undefined);
  const send = useCallback((message: ClientMessage) => {
    sendRef.current(message);
  }, []);

  /**
   * ICE servers are delivered at runtime in the `welcome` frame, so that TURN
   * credentials can be rotated without shipping a new frontend. They land in a
   * ref because `welcome` connects to every existing peer in the same tick —
   * before React has re-rendered — so state would still be empty at the moment
   * the connections are created.
   */
  const iceServersRef = useRef<RTCIceServer[]>([]);

  const mesh = useWebRtcMesh({
    selfId: credentials?.participant.id ?? null,
    localStream: media.stream,
    screenStream: media.screenStream,
    getIceServers: useCallback(() => iceServersRef.current, []),
    send,
    onRemoteStream: useCallback(
      (peerId: string, stream: MediaStream) => {
        store.getState().setRemoteStream(peerId, stream);
      },
      [store],
    ),
    onQualityChange: useCallback(
      (peerId: string, quality: PeerQuality) => {
        store.getState().setPeerQuality(peerId, quality);
      },
      [store],
    ),
  });

  /* -- inbound signaling ---------------------------------------------------- */

  const handleMessage = useCallback(
    (message: ServerMessage) => {
      const state = store.getState();

      switch (message.type) {
        case 'welcome':
          // Must be set before `connect()` below — see `iceServersRef`.
          iceServersRef.current = message.iceServers;
          state.initialise(message.roomId, message.self, message.peers);
          /*
           * The newcomer calls everyone already present; the incumbents wait.
           * That asymmetry is the entire glare-avoidance strategy at the
           * application level — see `peer-joined` below, which deliberately
           * does *not* connect.
           */
          for (const peer of message.peers) {
            mesh.connect(peer.id);
          }
          return;

        case 'peer-joined':
          // No `mesh.connect` here on purpose: they will offer to us.
          state.addPeer(message.peer);
          return;

        case 'peer-left':
          mesh.disconnect(message.peerId);
          state.removePeer(message.peerId);
          return;

        case 'offer':
          mesh.handleOffer(message.from, message.description);
          return;

        case 'answer':
          mesh.handleAnswer(message.from, message.description);
          return;

        case 'ice-candidate':
          mesh.handleCandidate(message.from, message.candidate);
          return;

        case 'media-state':
          state.updatePeerMedia(message.peerId, message.state);
          return;

        case 'chat':
          state.addMessage(message.message);
          return;

        case 'reaction':
          state.addReaction({
            id: message.id,
            from: message.from,
            fromName: message.fromName,
            emoji: message.emoji,
            at: message.at,
          });
          return;

        case 'typing':
          state.setTyping(message.from, message.isTyping);
          return;

        case 'error':
          console.error('Signaling error', message.code, message.message);
          return;

        case 'pong':
          return;

        default: {
          const unreachable: never = message;
          console.error('Unhandled server message', unreachable);
        }
      }
    },
    [mesh, store],
  );

  /**
   * Do not open the socket until the camera request has resolved.
   *
   * This ordering is load-bearing, and getting it wrong produces a bug that
   * looks nothing like its cause. `getUserMedia` takes a few hundred
   * milliseconds; the WebSocket connects in a few. Connect them in parallel
   * and `welcome` arrives — carrying the list of peers to call — while
   * `localStream` is still `null`. Every `RTCPeerConnection` is then built
   * with no tracks, `negotiationneeded` never fires because there is nothing
   * to negotiate, no offer is ever sent, and both participants sit looking at
   * a permanently black tile with no error anywhere.
   *
   * Waiting for media to *settle* — not to succeed — is the fix. A user who
   * denied camera access still joins; they simply join as a receiver.
   */
  const mediaSettled =
    media.status === 'ready' || media.status === 'denied' || media.status === 'unavailable';

  const socketUrl = useMemo(() => {
    if (!credentials || !mediaSettled) return null;
    return `${credentials.socketUrl}?token=${encodeURIComponent(credentials.accessToken)}`;
  }, [credentials, mediaSettled]);

  const signaling = useSignaling({
    url: socketUrl,
    onMessage: handleMessage,
    onStatusChange: useCallback(
      (next: string, detail: string | null) => {
        const state = store.getState();
        if (next === 'open') state.setStatus('connected');
        else if (next === 'connecting') state.setStatus('connecting');
        else if (next === 'reconnecting') state.setStatus('reconnecting', detail);
        else if (next === 'failed') state.setStatus('failed', detail);
      },
      [store],
    ),
  });

  useEffect(() => {
    sendRef.current = signaling.send;
  }, [signaling.send]);

  /* -- outbound media state ------------------------------------------------- */

  /**
   * Tell everyone else what we are publishing.
   *
   * This cannot be inferred from the stream on the receiving end: a muted
   * track is still a live track, so a peer has no way to distinguish "muted"
   * from "silent right now". The intent has to be sent explicitly.
   */
  useEffect(() => {
    if (signaling.status !== 'open') return;

    const state = {
      audio: media.audioEnabled,
      video: media.videoEnabled,
      screen: media.isScreenSharing,
    };

    send({ type: 'media-state', state });
    store.getState().setSelfMedia(state);
  }, [
    media.audioEnabled,
    media.videoEnabled,
    media.isScreenSharing,
    signaling.status,
    send,
    store,
  ]);

  /* -- meeting timer --------------------------------------------------------- */

  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsed(Date.now() - startedAt);
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [startedAt]);

  /* -- leaving ---------------------------------------------------------------- */

  const handleLeave = useCallback(() => {
    send({ type: 'leave' });
    signaling.disconnect();
    mesh.closeAll();
    store.getState().reset();
    clearSession();
    void navigate('/');
  }, [send, signaling, mesh, store, clearSession, navigate]);

  /* -- keyboard shortcuts ------------------------------------------------------ */

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      // Never hijack a key while the user is typing into something.
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      switch (event.key.toLowerCase()) {
        case 'm':
          event.preventDefault();
          media.toggleAudio();
          break;
        case 'v':
          event.preventDefault();
          media.toggleVideo();
          break;
        case 'c':
          event.preventDefault();
          setChatOpen((open) => !open);
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handler);
    return () => {
      window.removeEventListener('keydown', handler);
    };
  }, [media]);

  /* -- share link -------------------------------------------------------------- */

  const copyLink = useCallback(() => {
    /*
     * `BASE_URL` rather than a hardcoded path.
     *
     * This app is served from `/demo/` on the codelab's domain, so the
     * invitation link must be `https://host/demo/abc-defg-hij` — not
     * `https://host/abc-defg-hij`, which lands on the docs site and 404s.
     *
     * Vite sets `import.meta.env.BASE_URL` from `base` in `vite.config.ts`
     * (with a trailing slash), so this stays correct if the app is ever moved
     * back to a domain root or mounted somewhere else entirely.
     */
    const url = `${window.location.origin}${import.meta.env.BASE_URL}${roomId ?? ''}`;
    void navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      window.setTimeout(() => {
        setCopied(false);
      }, 2000);
    });
  }, [roomId]);

  /*
   * Arriving here without credentials means a refresh (the session store is
   * in-memory) or a pasted deep link. Either way the fix is the same: go to
   * the lobby and join properly.
   */
  if (!credentials) {
    return <Navigate to={`/${roomId ?? ''}`} replace />;
  }

  const sidePanelOpen = chatOpen || participantsOpen;

  return (
    <main className="bg-canvas flex h-dvh flex-col overflow-hidden">
      {/* Header */}
      <header className="flex shrink-0 items-center justify-between px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="text-content font-mono text-sm">{roomId}</span>
          <Button variant="ghost" size="sm" onClick={copyLink} aria-label="Copy the meeting link">
            {copied ? <Check className="text-success" /> : <Copy />}
            {copied ? 'Copied' : 'Copy link'}
          </Button>
        </div>

        <div className="flex items-center gap-3">
          {status === 'reconnecting' && (
            <span className="text-warning flex items-center gap-1.5 text-xs" role="status">
              <Loader2 className="size-3.5 animate-spin" />
              {statusDetail ?? 'Reconnecting…'}
            </span>
          )}
          {status === 'failed' && (
            <span className="text-danger flex items-center gap-1.5 text-xs" role="alert">
              <WifiOff className="size-3.5" />
              {statusDetail ?? 'Disconnected'}
            </span>
          )}
          <span className="text-content-muted text-xs tabular-nums">{formatDuration(elapsed)}</span>
        </div>
      </header>

      {/* Stage */}
      <div className="relative flex min-h-0 flex-1 gap-3 px-3 pb-1">
        <div className="relative min-w-0 flex-1">
          <VideoGrid
            self={self}
            peers={peers}
            localStream={media.stream}
            isScreenSharing={media.isScreenSharing}
          />
          <ReactionOverlay />
        </div>

        {sidePanelOpen && (
          <div className="w-full max-w-sm shrink-0 md:w-80">
            {chatOpen ? (
              <ChatPanel
                selfId={self?.id ?? null}
                onSend={(text) => {
                  send({ type: 'chat', text });
                }}
                onTypingChange={(isTyping) => {
                  send({ type: 'typing', isTyping });
                }}
                onClose={() => {
                  setChatOpen(false);
                }}
              />
            ) : (
              <ParticipantsPanel
                self={self}
                peers={peers}
                onClose={() => {
                  setParticipantsOpen(false);
                }}
              />
            )}
          </div>
        )}
      </div>

      <ControlBar
        audioEnabled={media.audioEnabled}
        videoEnabled={media.videoEnabled}
        isScreenSharing={media.isScreenSharing}
        canScreenShare={typeof navigator.mediaDevices?.getDisplayMedia === 'function'}
        chatOpen={chatOpen}
        participantsOpen={participantsOpen}
        unreadCount={unreadCount}
        participantCount={peers.length + (self ? 1 : 0)}
        onToggleAudio={media.toggleAudio}
        onToggleVideo={media.toggleVideo}
        onToggleScreenShare={() => {
          if (media.isScreenSharing) media.stopScreenShare();
          else void media.startScreenShare();
        }}
        onToggleChat={() => {
          setChatOpen((open) => !open);
          setParticipantsOpen(false);
        }}
        onToggleParticipants={() => {
          setParticipantsOpen((open) => !open);
          setChatOpen(false);
        }}
        onReact={(emoji: ReactionEmoji) => {
          send({ type: 'reaction', emoji });
        }}
        onLeave={handleLeave}
      />
    </main>
  );
}
