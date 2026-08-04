import type { ClientMessage, IceCandidate, SessionDescription } from '@meetlab/shared';
import { useCallback, useEffect, useRef } from 'react';
import type { PeerQuality } from '@/stores/meeting-store';

/**
 * A full-mesh WebRTC implementation.
 *
 * ## Why a mesh, and where it stops working
 *
 * Every participant opens a direct `RTCPeerConnection` to every other
 * participant. With N people that is N-1 connections each, and each one
 * carries a separate encoded copy of your video upstream. Upload is the
 * binding constraint: at roughly 1.5 Mbps per stream, a 5-person call asks
 * ~6 Mbps of every participant, which a typical home connection manages. A
 * 10-person call asks ~13.5 Mbps, which it does not.
 *
 * That is the entire reason `MAX_PARTICIPANTS_PER_ROOM` is 8, and the entire
 * reason production products use an SFU — a server that receives one stream
 * per person and forwards it, turning N-1 uploads into 1. Lesson backend-18
 * covers that migration. A mesh is the right thing to build first because
 * every concept here (offer, answer, ICE, tracks, renegotiation) is identical
 * with an SFU; only the topology changes.
 *
 * ## Perfect negotiation
 *
 * The hard part of WebRTC is not the first connection — it is what happens
 * when both sides try to renegotiate at the same moment, which is exactly what
 * happens when two people start screen sharing together. Both send an offer,
 * both receive an offer while already having a local offer pending, and both
 * connections wedge in `have-local-offer` forever. This is called *glare*.
 *
 * The W3C's "perfect negotiation" pattern solves it by making the roles
 * asymmetric. One peer is **polite** and one is **impolite**, decided the same
 * way on both sides. On a collision, the polite peer rolls back its own offer
 * and accepts the other's; the impolite peer ignores the incoming offer and
 * carries on. Exactly one side yields, so the deadlock cannot form.
 *
 * The role is derived from comparing participant ids — both peers compute the
 * same answer from the same two uuids with no extra negotiation.
 */

export interface UseWebRtcMeshOptions {
  selfId: string | null;
  localStream: MediaStream | null;
  /** When set, this replaces the camera track on every outbound connection. */
  screenStream: MediaStream | null;
  /**
   * Read lazily, as a function, rather than taken as an array.
   *
   * ICE servers arrive in the `welcome` frame, and the very same handler
   * immediately calls `connect()` for each existing peer. A prop would still
   * hold its previous value at that moment — React has not re-rendered yet —
   * so every connection in the room would be created with an empty server
   * list and would fail to traverse NAT. A getter reads the current value at
   * the instant the connection is built.
   */
  getIceServers: () => RTCIceServer[];
  send: (message: ClientMessage) => void;
  onRemoteStream: (peerId: string, stream: MediaStream) => void;
  onQualityChange: (peerId: string, quality: PeerQuality) => void;
}

export interface WebRtcMesh {
  /** Open a connection and send the first offer. Called for existing peers. */
  connect: (peerId: string) => void;
  /** Tear down one peer's connection. */
  disconnect: (peerId: string) => void;
  handleOffer: (peerId: string, description: SessionDescription) => void;
  handleAnswer: (peerId: string, description: SessionDescription) => void;
  handleCandidate: (peerId: string, candidate: IceCandidate) => void;
  closeAll: () => void;
}

interface PeerEntry {
  pc: RTCPeerConnection;
  /** Decided by id comparison; identical on both ends. */
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  isSettingRemoteAnswerPending: boolean;
  videoSender: RTCRtpSender | null;
  audioSender: RTCRtpSender | null;
  /**
   * ICE candidates that arrived before the remote description was set.
   * `addIceCandidate` throws in that window, so they are held and flushed.
   */
  pendingCandidates: IceCandidate[];
}

export function useWebRtcMesh(options: UseWebRtcMeshOptions): WebRtcMesh {
  const peersRef = useRef(new Map<string, PeerEntry>());

  /**
   * Everything the callbacks need, mirrored into a ref.
   *
   * `RTCPeerConnection` event handlers are registered once, when the
   * connection is created, and then live for the whole call. If they closed
   * over props directly they would capture whichever render created them and
   * go stale — sending ICE candidates through a `send` function belonging to a
   * socket that closed ten minutes ago.
   */
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });

  /** The video track we should currently be sending: screen if sharing, else camera. */
  const activeVideoTrack = useCallback((): MediaStreamTrack | null => {
    const { screenStream, localStream } = latest.current;
    return screenStream?.getVideoTracks()[0] ?? localStream?.getVideoTracks()[0] ?? null;
  }, []);

  const createPeer = useCallback((peerId: string): PeerEntry => {
    const existing = peersRef.current.get(peerId);
    if (existing) return existing;

    const { selfId, getIceServers, localStream } = latest.current;

    const pc = new RTCPeerConnection({
      iceServers: getIceServers(),
      /*
       * Pre-gather a small pool of candidates before they are needed. It
       * shaves a noticeable slice off time-to-first-frame, because ICE
       * gathering can start before the offer is even created.
       */
      iceCandidatePoolSize: 4,
      bundlePolicy: 'max-bundle',
    });

    // Deterministic and symmetric: with two uuids, exactly one side sees
    // its own id as smaller, so exactly one side is polite.
    const polite = (selfId ?? '') < peerId;

    const entry: PeerEntry = {
      pc,
      polite,
      makingOffer: false,
      ignoreOffer: false,
      isSettingRemoteAnswerPending: false,
      videoSender: null,
      audioSender: null,
      pendingCandidates: [],
    };

    /* -- outbound media -------------------------------------------------- */

    if (localStream) {
      for (const track of localStream.getTracks()) {
        const sender = pc.addTrack(track, localStream);
        if (track.kind === 'video') entry.videoSender = sender;
        else entry.audioSender = sender;
      }
    } else {
      /*
       * No camera — a denied permission, or no device at all.
       *
       * Explicit receive-only transceivers are required, not optional. A peer
       * connection with no tracks and no transceivers has nothing to describe,
       * so `negotiationneeded` never fires, no offer is ever created, and the
       * participant silently fails to connect to anyone. Declaring what we
       * want to *receive* gives the negotiation something to talk about, and
       * the user joins as a viewer instead of joining as a black rectangle.
       */
      pc.addTransceiver('audio', { direction: 'recvonly' });
      pc.addTransceiver('video', { direction: 'recvonly' });
    }

    // If we are already screen sharing when a new peer joins, they should
    // see the screen, not the camera.
    const screenTrack = latest.current.screenStream?.getVideoTracks()[0];
    if (screenTrack && entry.videoSender) {
      void entry.videoSender.replaceTrack(screenTrack);
    }

    /* -- inbound media --------------------------------------------------- */

    pc.addEventListener('track', (event) => {
      /*
       * `event.streams[0]` rather than building a stream from
       * `event.track`. The browser groups tracks that belong together — the
       * remote peer's audio and video arrive as one `MediaStream` — and
       * using it means a single `srcObject` assignment gets both, keeping
       * them synchronised. Assembling your own stream per track is a
       * classic way to get audio that drifts out of sync with video.
       */
      const [stream] = event.streams;
      if (stream) latest.current.onRemoteStream(peerId, stream);
    });

    /* -- ICE -------------------------------------------------------------- */

    pc.addEventListener('icecandidate', (event) => {
      // A null candidate means gathering finished. Some implementations
      // expect the end-of-candidates signal, so it is forwarded as an empty
      // candidate string rather than swallowed.
      latest.current.send({
        type: 'ice-candidate',
        to: peerId,
        candidate: event.candidate
          ? {
              candidate: event.candidate.candidate,
              sdpMid: event.candidate.sdpMid,
              sdpMLineIndex: event.candidate.sdpMLineIndex,
              usernameFragment: event.candidate.usernameFragment,
            }
          : { candidate: '', sdpMid: null, sdpMLineIndex: null },
      });
    });

    /* -- negotiation ------------------------------------------------------ */

    pc.addEventListener('negotiationneeded', () => {
      void (async () => {
        try {
          entry.makingOffer = true;
          /*
           * `setLocalDescription()` with no argument. The modern form asks
           * the browser to create the right description for the current
           * signaling state and apply it in one step, which removes the
           * `createOffer` → `setLocalDescription` race that the old
           * two-call form is prone to.
           */
          await pc.setLocalDescription();
          if (!pc.localDescription) return;

          latest.current.send({
            type: 'offer',
            to: peerId,
            description: {
              type: pc.localDescription.type,
              sdp: pc.localDescription.sdp,
            },
          });
        } catch (error) {
          console.error('Negotiation failed', error);
        } finally {
          entry.makingOffer = false;
        }
      })();
    });

    /* -- connection health -------------------------------------------------- */

    pc.addEventListener('connectionstatechange', () => {
      const quality: PeerQuality =
        pc.connectionState === 'connected'
          ? 'good'
          : pc.connectionState === 'failed' || pc.connectionState === 'closed'
            ? 'failed'
            : pc.connectionState === 'disconnected'
              ? 'poor'
              : 'connecting';

      latest.current.onQualityChange(peerId, quality);

      /*
       * `failed` is recoverable — `restartIce()` re-gathers candidates and
       * tries to find a new path, which is what rescues a call when someone
       * moves from wifi to cellular. Without it the tile simply goes black
       * and stays black.
       */
      if (pc.connectionState === 'failed') {
        pc.restartIce();
      }
    });

    peersRef.current.set(peerId, entry);
    return entry;
  }, []);

  /* -- flush buffered candidates ----------------------------------------- */

  const flushCandidates = useCallback(async (entry: PeerEntry): Promise<void> => {
    const buffered = entry.pendingCandidates;
    entry.pendingCandidates = [];

    for (const candidate of buffered) {
      try {
        await entry.pc.addIceCandidate(candidate.candidate === '' ? undefined : candidate);
      } catch (error) {
        if (!entry.ignoreOffer) console.error('Failed to add buffered candidate', error);
      }
    }
  }, []);

  /* -- public surface ------------------------------------------------------ */

  const connect = useCallback(
    (peerId: string) => {
      // Creating the connection and adding tracks fires `negotiationneeded`,
      // which sends the offer. There is no separate "make an offer" step.
      createPeer(peerId);
    },
    [createPeer],
  );

  const disconnect = useCallback((peerId: string) => {
    const entry = peersRef.current.get(peerId);
    if (!entry) return;

    // Detach handlers before closing. A `connectionstatechange` firing during
    // teardown would push a `failed` quality for a peer that simply left.
    entry.pc.onconnectionstatechange = null;
    entry.pc.ontrack = null;
    entry.pc.onicecandidate = null;
    entry.pc.onnegotiationneeded = null;
    entry.pc.close();

    peersRef.current.delete(peerId);
  }, []);

  const handleOffer = useCallback(
    (peerId: string, description: SessionDescription) => {
      void (async () => {
        const entry = createPeer(peerId);
        const { pc } = entry;

        /*
         * The glare check, and the heart of perfect negotiation.
         *
         * We are ready for an offer only if we are not mid-offer ourselves and
         * the connection is stable. If an offer arrives while we have our own
         * outstanding, that is a collision — and the impolite peer wins by
         * ignoring it.
         */
        const readyForOffer =
          !entry.makingOffer &&
          (pc.signalingState === 'stable' || entry.isSettingRemoteAnswerPending);
        const offerCollision = !readyForOffer;

        entry.ignoreOffer = !entry.polite && offerCollision;
        if (entry.ignoreOffer) return;

        try {
          /*
           * The polite peer handles a collision here. `setRemoteDescription`
           * with an offer while we hold a local offer performs an implicit
           * rollback in modern browsers, discarding ours and accepting theirs.
           */
          await pc.setRemoteDescription(description);
          await flushCandidates(entry);

          await pc.setLocalDescription();
          if (!pc.localDescription) return;

          latest.current.send({
            type: 'answer',
            to: peerId,
            description: { type: pc.localDescription.type, sdp: pc.localDescription.sdp },
          });
        } catch (error) {
          console.error('Failed to handle offer', error);
        }
      })();
    },
    [createPeer, flushCandidates],
  );

  const handleAnswer = useCallback(
    (peerId: string, description: SessionDescription) => {
      void (async () => {
        const entry = peersRef.current.get(peerId);
        if (!entry) return;

        try {
          entry.isSettingRemoteAnswerPending = true;
          await entry.pc.setRemoteDescription(description);
          await flushCandidates(entry);
        } catch (error) {
          console.error('Failed to apply answer', error);
        } finally {
          entry.isSettingRemoteAnswerPending = false;
        }
      })();
    },
    [flushCandidates],
  );

  const handleCandidate = useCallback((peerId: string, candidate: IceCandidate) => {
    void (async () => {
      const entry = peersRef.current.get(peerId);
      if (!entry) return;

      // Buffer until there is a remote description to attach candidates to.
      if (!entry.pc.remoteDescription) {
        entry.pendingCandidates.push(candidate);
        return;
      }

      try {
        await entry.pc.addIceCandidate(candidate.candidate === '' ? undefined : candidate);
      } catch (error) {
        // Expected when we ignored the corresponding offer as the impolite
        // peer: candidates for a negotiation that never happened.
        if (!entry.ignoreOffer) console.error('Failed to add ICE candidate', error);
      }
    })();
  }, []);

  const closeAll = useCallback(() => {
    for (const peerId of [...peersRef.current.keys()]) {
      disconnect(peerId);
    }
  }, [disconnect]);

  /* -- react to local track changes --------------------------------------- */

  /**
   * Swap the outbound video track when screen sharing starts or stops.
   *
   * `replaceTrack` rather than remove-and-add. It substitutes the track on an
   * existing sender **without triggering renegotiation**, so the switch is
   * instantaneous and no SDP is exchanged. Removing and re-adding would
   * renegotiate with every peer at once and produce a visible stall for
   * everyone in the call.
   */
  useEffect(() => {
    const track = activeVideoTrack();
    for (const entry of peersRef.current.values()) {
      if (entry.videoSender) {
        void entry.videoSender.replaceTrack(track);
      }
    }
  }, [options.screenStream, options.localStream, activeVideoTrack]);

  /** Close every connection when the component owning the mesh goes away. */
  useEffect(() => {
    const peers = peersRef.current;
    return () => {
      for (const entry of peers.values()) {
        entry.pc.close();
      }
      peers.clear();
    };
  }, []);

  return { connect, disconnect, handleOffer, handleAnswer, handleCandidate, closeAll };
}
