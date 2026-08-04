import { normalizeRoomId } from '@meetlab/shared';
import { AlertTriangle, Camera, Loader2, Mic, MicOff, Video, VideoOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select-field';
import { VideoTile } from '@/features/video/video-tile';
import { useLocalMedia } from '@/hooks/use-local-media';
import { useMediaDevices } from '@/hooks/use-media-devices';
import { ApiRequestError, NetworkError, api } from '@/lib/api';
import { useSessionStore } from '@/stores/session-store';
import { useSettingsStore } from '@/stores/settings-store';

/**
 * The lobby — "green room" in broadcast terms.
 *
 * This screen exists to move every failure that can happen *before* anyone is
 * watching. Camera blocked, wrong microphone selected, headset not connected,
 * name not set: all of it surfaces here, alone, instead of thirty seconds into
 * a call with colleagues.
 *
 * It also gets the permission prompt out of the way early, which matters for a
 * subtler reason: `enumerateDevices` returns unlabelled entries until
 * permission is granted, so a device picker is close to useless until the user
 * has said yes at least once.
 */
export function LobbyPage() {
  const { roomId: rawRoomId } = useParams<{ roomId: string }>();
  const roomId = normalizeRoomId(rawRoomId ?? '');
  const navigate = useNavigate();

  const displayName = useSettingsStore((state) => state.displayName);
  const setDisplayName = useSettingsStore((state) => state.setDisplayName);
  const audioDeviceId = useSettingsStore((state) => state.audioDeviceId);
  const videoDeviceId = useSettingsStore((state) => state.videoDeviceId);
  const setAudioDeviceId = useSettingsStore((state) => state.setAudioDeviceId);
  const setVideoDeviceId = useSettingsStore((state) => state.setVideoDeviceId);

  const setCredentials = useSessionStore((state) => state.setCredentials);

  const devices = useMediaDevices();
  const media = useLocalMedia({ audioDeviceId, videoDeviceId });

  const [roomState, setRoomState] = useState<'checking' | 'ok' | 'missing' | 'full'>('checking');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* Confirm the room exists before offering to join it. */
  useEffect(() => {
    const controller = new AbortController();

    api
      .lookupRoom(roomId, controller.signal)
      .then((result) => {
        setRoomState(result.joinable ? 'ok' : 'full');
      })
      .catch((cause: unknown) => {
        if (cause instanceof DOMException && cause.name === 'AbortError') return;
        setRoomState(cause instanceof ApiRequestError && cause.status === 404 ? 'missing' : 'ok');
      });

    // Aborting on unmount prevents a state update on an unmounted component
    // and, more usefully, cancels a request nobody is waiting for any more.
    return () => {
      controller.abort();
    };
  }, [roomId]);

  // Once permission is granted the device labels become readable, so re-read
  // them rather than leaving the picker showing "Microphone 1".
  //
  // `refresh` is pulled out of `devices` because the hook returns a fresh
  // object every render. Depending on `devices` would re-run this on every
  // render; depending on the stable `refresh` callback runs it exactly when
  // the media status changes.
  const { refresh: refreshDevices } = devices;
  useEffect(() => {
    if (media.status === 'ready') void refreshDevices();
  }, [media.status, refreshDevices]);

  const name = displayName.trim();
  const canJoin = name.length > 0 && roomState === 'ok' && !joining;

  async function handleJoin(): Promise<void> {
    if (!canJoin) return;

    setJoining(true);
    setError(null);

    try {
      const credentials = await api.joinRoom(roomId, name);
      setCredentials(credentials);
      void navigate(`/${roomId}/call`);
    } catch (cause) {
      setError(
        cause instanceof ApiRequestError || cause instanceof NetworkError
          ? cause.message
          : 'Could not join the meeting. Please try again.',
      );
      setJoining(false);
    }
  }

  if (roomState === 'missing') {
    return (
      <main className="bg-canvas flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
        <AlertTriangle className="text-warning size-10" />
        <h1 className="text-content text-2xl font-semibold">This meeting does not exist</h1>
        <p className="text-content-muted max-w-sm text-sm">
          The code <span className="font-mono">{roomId}</span> did not match any meeting. It may
          have ended — meetings are removed shortly after everyone leaves.
        </p>
        <Button asChild size="lg" className="mt-2">
          <Link to="/">Start a new meeting</Link>
        </Button>
      </main>
    );
  }

  return (
    <main className="bg-canvas min-h-dvh">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Link to="/" className="text-content flex items-center gap-2 text-lg font-semibold">
          <div className="bg-accent text-accent-content flex size-9 items-center justify-center rounded-xl">
            <Video className="size-5" />
          </div>
          MeetLab
        </Link>
        <ThemeToggle />
      </header>

      <div className="mx-auto grid max-w-6xl items-start gap-8 px-6 py-8 lg:grid-cols-[1.4fr_1fr]">
        {/* Preview */}
        <section>
          <div className="relative aspect-video overflow-hidden rounded-3xl">
            <VideoTile
              className="h-full w-full"
              stream={media.stream}
              name={name || 'You'}
              participantId="self-preview"
              isLocal
              mirror
              isMuted={!media.audioEnabled}
              isCameraOff={!media.videoEnabled}
            />

            {media.status === 'requesting' && (
              <div className="bg-surface-sunken/80 absolute inset-0 flex flex-col items-center justify-center gap-3">
                <Loader2 className="text-accent size-8 animate-spin" />
                <p className="text-content-muted text-sm">Waiting for camera permission…</p>
              </div>
            )}

            {media.failure && (
              <div className="bg-surface-sunken/95 absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                <AlertTriangle className="text-warning size-8" />
                <h2 className="text-content font-semibold">{media.failure.title}</h2>
                <p className="text-content-muted max-w-sm text-sm">{media.failure.detail}</p>
                <Button variant="secondary" onClick={media.retry} className="mt-1">
                  Try again
                </Button>
              </div>
            )}
          </div>

          <div className="mt-4 flex justify-center gap-3">
            <Button
              variant={media.audioEnabled ? 'secondary' : 'danger'}
              size="control"
              onClick={media.toggleAudio}
              disabled={!media.stream}
              aria-pressed={!media.audioEnabled}
              aria-label={media.audioEnabled ? 'Mute microphone' : 'Unmute microphone'}
            >
              {media.audioEnabled ? <Mic /> : <MicOff />}
            </Button>
            <Button
              variant={media.videoEnabled ? 'secondary' : 'danger'}
              size="control"
              onClick={media.toggleVideo}
              disabled={!media.stream}
              aria-pressed={!media.videoEnabled}
              aria-label={media.videoEnabled ? 'Turn off camera' : 'Turn on camera'}
            >
              {media.videoEnabled ? <Video /> : <VideoOff />}
            </Button>
          </div>
        </section>

        {/* Join panel */}
        <section className="bg-surface border-line rounded-3xl border p-6">
          <h1 className="text-content text-xl font-semibold">Ready to join?</h1>
          <p className="text-content-muted mt-1 text-sm">
            Meeting code <span className="text-content font-mono">{roomId}</span>
          </p>

          {roomState === 'full' && (
            <p role="alert" className="bg-warning/10 text-content mt-4 rounded-xl p-3 text-sm">
              This meeting is full. A peer-to-peer mesh is capped at 8 participants — see the
              codelab on migrating to an SFU for why.
            </p>
          )}

          <div className="mt-5 space-y-4">
            <div>
              <label htmlFor="lobby-name" className="text-content mb-1.5 block text-sm font-medium">
                Your name
              </label>
              <Input
                id="lobby-name"
                value={displayName}
                onChange={(event) => {
                  setDisplayName(event.target.value);
                }}
                placeholder="Ada Lovelace"
                maxLength={32}
                autoComplete="name"
              />
            </div>

            <SelectField
              label="Microphone"
              icon={<Mic className="size-4" />}
              value={audioDeviceId ?? ''}
              onChange={(event) => {
                setAudioDeviceId(event.target.value || null);
              }}
            >
              <option value="">System default</option>
              {devices.microphones.map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label}
                </option>
              ))}
            </SelectField>

            <SelectField
              label="Camera"
              icon={<Camera className="size-4" />}
              value={videoDeviceId ?? ''}
              onChange={(event) => {
                setVideoDeviceId(event.target.value || null);
              }}
            >
              <option value="">System default</option>
              {devices.cameras.map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label}
                </option>
              ))}
            </SelectField>

            {!devices.hasLabels && (
              <p className="text-content-muted text-xs">
                Device names appear once you allow camera access — browsers hide them beforehand to
                prevent fingerprinting.
              </p>
            )}
          </div>

          <Button
            size="lg"
            className="mt-6 w-full"
            disabled={!canJoin}
            onClick={() => {
              void handleJoin();
            }}
          >
            {joining ? <Loader2 className="animate-spin" /> : null}
            Join now
          </Button>

          {error && (
            <p role="alert" className="text-danger mt-3 text-sm">
              {error}
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
