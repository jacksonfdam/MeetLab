import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Acquire and control the local camera and microphone.
 *
 * This is the hook that touches the operating system, and it is where most of
 * the genuinely hard-won knowledge in a video app lives.
 *
 * ## Mute is not "stop the track"
 *
 * There are two ways to silence a microphone and they are not
 * interchangeable:
 *
 * - `track.enabled = false` keeps the track alive and transmitting, but every
 *   frame is black or silent. The camera light stays on. Unmuting is instant.
 * - `track.stop()` releases the device. The light goes off. But the track is
 *   now permanently dead — you cannot restart it, you must call
 *   `getUserMedia` again, which takes hundreds of milliseconds and can
 *   re-prompt for permission.
 *
 * Meet, Zoom and this app all use `enabled` for mute, because a mute button
 * that takes half a second and might show a permission dialog is not a mute
 * button. The cost is the honest one: the camera light stays lit while muted,
 * which is exactly why we also send an explicit `media-state` message so other
 * participants see a real mute indicator rather than guessing from a frozen
 * frame.
 *
 * ## Cleanup is not optional
 *
 * Every acquired track must be stopped when the component unmounts. Miss it
 * and the camera light stays on after the user leaves the meeting — the single
 * most alarming bug you can ship in a video app. React StrictMode's
 * double-mount in development exists precisely to surface this.
 */

export type MediaStatus = 'idle' | 'requesting' | 'ready' | 'denied' | 'unavailable';

export interface MediaFailure {
  status: Extract<MediaStatus, 'denied' | 'unavailable'>;
  title: string;
  detail: string;
}

export interface UseLocalMediaOptions {
  audioDeviceId?: string | null;
  videoDeviceId?: string | null;
  startMuted?: boolean;
  startVideoOff?: boolean;
  /** Skip acquisition entirely — used before the user has opted in. */
  enabled?: boolean;
}

export interface LocalMedia {
  /** Camera + mic. Bound to the local preview `<video>`. */
  stream: MediaStream | null;
  /** The screen capture stream while sharing, otherwise null. */
  screenStream: MediaStream | null;
  status: MediaStatus;
  failure: MediaFailure | null;

  audioEnabled: boolean;
  videoEnabled: boolean;
  isScreenSharing: boolean;

  toggleAudio: () => void;
  toggleVideo: () => void;
  startScreenShare: () => Promise<void>;
  stopScreenShare: () => void;
  retry: () => void;
}

/**
 * Turn a `getUserMedia` rejection into something a human can act on.
 *
 * The spec's error names are precise but meaningless to a user, and the
 * distinction genuinely matters: "you denied permission" needs different
 * advice from "another app is using the camera", and showing the wrong one
 * sends people to the wrong settings page.
 */
function describeFailure(error: unknown): MediaFailure {
  const name = error instanceof DOMException ? error.name : '';

  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return {
        status: 'denied',
        title: 'Camera and microphone are blocked',
        detail:
          'Your browser blocked access. Click the camera icon in the address bar to allow it, then try again.',
      };

    case 'NotFoundError':
    case 'OverconstrainedError':
      return {
        status: 'unavailable',
        title: 'No camera or microphone found',
        detail:
          'We could not find a device to use. Connect one and try again — you can also join with audio only.',
      };

    case 'NotReadableError':
      // Windows in particular gives exclusive device access to one app.
      return {
        status: 'unavailable',
        title: 'Your camera is in use',
        detail:
          'Another application is using the camera. Close it — video call apps are the usual culprit — and try again.',
      };

    default:
      return {
        status: 'unavailable',
        title: 'Could not start your camera',
        detail: 'Something went wrong while accessing your devices. Try again.',
      };
  }
}

/**
 * Build constraints from a remembered device id.
 *
 * `deviceId: { ideal }` rather than `{ exact }` is a deliberate and important
 * choice. With `exact`, unplugging the headset you used yesterday means
 * `getUserMedia` throws `OverconstrainedError` and the user gets a black
 * screen with no camera at all. With `ideal`, the browser silently falls back
 * to the default device — which is what the user wanted.
 */
function buildConstraints(
  audioDeviceId: string | null | undefined,
  videoDeviceId: string | null | undefined,
): MediaStreamConstraints {
  return {
    audio: {
      ...(audioDeviceId ? { deviceId: { ideal: audioDeviceId } } : {}),
      // Browser-native DSP. Free, and dramatically better than nothing:
      // echo cancellation alone is the difference between a usable call and
      // a feedback loop whenever someone is not wearing headphones.
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    video: {
      ...(videoDeviceId ? { deviceId: { ideal: videoDeviceId } } : {}),
      // `ideal`, not `exact`: a 720p request on a 480p webcam should downgrade
      // gracefully, not fail.
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 30 },
    },
  };
}

export function useLocalMedia(options: UseLocalMediaOptions = {}): LocalMedia {
  const {
    audioDeviceId,
    videoDeviceId,
    startMuted = false,
    startVideoOff = false,
    enabled = true,
  } = options;

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [status, setStatus] = useState<MediaStatus>('idle');
  const [failure, setFailure] = useState<MediaFailure | null>(null);
  const [audioEnabled, setAudioEnabled] = useState(!startMuted);
  const [videoEnabled, setVideoEnabled] = useState(!startVideoOff);
  const [attempt, setAttempt] = useState(0);

  /**
   * The live stream, mirrored into a ref.
   *
   * The cleanup function below must stop whatever stream is current *at
   * unmount*, but it closes over the value from the render it was created in.
   * A ref is the standard escape hatch for "read the latest value from a
   * callback that outlives the render".
   */
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (!enabled) return;

    // `getUserMedia` exists only in a secure context. Localhost counts as
    // secure; a bare LAN IP over http does not, which is the usual reason
    // "it works on my machine but not on my phone".
    if (!navigator.mediaDevices?.getUserMedia) {
      /* Recording a capability of the host environment. Not derivable during
         render — `navigator` is exactly the "external system" this effect
         exists to synchronise React with. */
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStatus('unavailable');
      setFailure({
        status: 'unavailable',
        title: 'Media devices are unavailable',
        detail:
          'Your browser will only share a camera over HTTPS. Open this page over https:// or on localhost.',
      });
      return;
    }

    // Guards against StrictMode's double-invoke and against a device switch
    // landing after a newer request has already resolved.
    let cancelled = false;

    setStatus('requesting');
    setFailure(null);

    navigator.mediaDevices
      .getUserMedia(buildConstraints(audioDeviceId, videoDeviceId))
      .then((acquired) => {
        if (cancelled) {
          // A stream we are about to discard must still be stopped, or the
          // camera light stays on with nothing holding a reference to it.
          acquired.getTracks().forEach((track) => {
            track.stop();
          });
          return;
        }

        // Apply the "start muted" preferences before anything can be
        // transmitted.
        acquired.getAudioTracks().forEach((track) => {
          track.enabled = !startMuted;
        });
        acquired.getVideoTracks().forEach((track) => {
          track.enabled = !startVideoOff;
        });

        streamRef.current = acquired;
        setStream(acquired);
        setAudioEnabled(!startMuted);
        setVideoEnabled(!startVideoOff);
        setStatus('ready');
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const described = describeFailure(error);
        setStatus(described.status);
        setFailure(described);
      });

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((track) => {
        track.stop();
      });
      streamRef.current = null;
      setStream(null);
    };
    // `attempt` is in the dependency list purely so `retry()` can re-run this.
  }, [enabled, audioDeviceId, videoDeviceId, startMuted, startVideoOff, attempt]);

  /* -- controls ---------------------------------------------------------- */

  const toggleAudio = useCallback(() => {
    const current = streamRef.current;
    if (!current) return;

    setAudioEnabled((wasEnabled) => {
      const next = !wasEnabled;
      current.getAudioTracks().forEach((track) => {
        track.enabled = next;
      });
      return next;
    });
  }, []);

  const toggleVideo = useCallback(() => {
    const current = streamRef.current;
    if (!current) return;

    setVideoEnabled((wasEnabled) => {
      const next = !wasEnabled;
      current.getVideoTracks().forEach((track) => {
        track.enabled = next;
      });
      return next;
    });
  }, []);

  const stopScreenShare = useCallback(() => {
    setScreenStream((current) => {
      current?.getTracks().forEach((track) => {
        track.stop();
      });
      return null;
    });
  }, []);

  const startScreenShare = useCallback(async () => {
    if (!navigator.mediaDevices.getDisplayMedia) return;

    try {
      const display = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 15 } },
        // Tab audio, where the browser offers it. Chrome does for a tab
        // share; Firefox and Safari largely do not.
        audio: false,
      });

      /*
       * The browser draws its own "Stop sharing" affordance outside the page,
       * and clicking it ends the track without telling the app. Without this
       * listener the UI would keep showing "you are presenting" indefinitely.
       */
      const [videoTrack] = display.getVideoTracks();
      videoTrack?.addEventListener('ended', () => {
        stopScreenShare();
      });

      setScreenStream(display);
    } catch (error) {
      // The user dismissing the picker rejects with NotAllowedError. That is
      // a normal outcome, not an error worth surfacing.
      if (error instanceof DOMException && error.name === 'NotAllowedError') return;
      console.error('Screen share failed', error);
    }
  }, [stopScreenShare]);

  const retry = useCallback(() => {
    setAttempt((value) => value + 1);
  }, []);

  // Stop the screen share if the component goes away while sharing.
  useEffect(
    () => () => {
      setScreenStream((current) => {
        current?.getTracks().forEach((track) => {
          track.stop();
        });
        return null;
      });
    },
    [],
  );

  return {
    stream,
    screenStream,
    status,
    failure,
    audioEnabled,
    videoEnabled,
    isScreenSharing: screenStream !== null,
    toggleAudio,
    toggleVideo,
    startScreenShare,
    stopScreenShare,
    retry,
  };
}
