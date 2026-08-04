import { MicOff, MonitorUp, WifiOff } from 'lucide-react';
import { memo, useEffect, useRef } from 'react';
import { Avatar } from '@/components/avatar';
import { cn } from '@/lib/utils';
import type { PeerQuality } from '@/stores/meeting-store';

/**
 * One participant's video tile.
 *
 * ## `srcObject` cannot be a JSX prop
 *
 * `<video src={...}>` takes a URL string. A `MediaStream` is an object, and it
 * has to be assigned to the DOM property `video.srcObject` imperatively. React
 * has no special handling for it, so writing `<video srcObject={stream}>`
 * silently does nothing — React sets it as an *attribute*, which stringifies
 * the stream to `"[object MediaStream]"`. You get a black tile and no error.
 * A ref plus an effect is the only correct way.
 *
 * ## Muting your own tile is mandatory
 *
 * The local preview must have `muted`, or the microphone feeds the speakers
 * and the room howls. This is not a preference — it is the difference between
 * a working app and one nobody can use without headphones.
 *
 * ## `playsInline` is why it works on iPhone
 *
 * Without it, iOS Safari takes any playing `<video>` fullscreen. In a grid of
 * eight participants that is catastrophic, and it is invisible until someone
 * opens the app on a phone.
 */
export interface VideoTileProps {
  stream: MediaStream | null;
  name: string;
  participantId: string;
  isLocal?: boolean;
  isMuted: boolean;
  isCameraOff: boolean;
  isScreenSharing?: boolean;
  isHost?: boolean;
  quality?: PeerQuality;
  /** Mirror the local camera. Applied to self only — see below. */
  mirror?: boolean;
  className?: string;
}

function VideoTileComponent({
  stream,
  name,
  participantId,
  isLocal = false,
  isMuted,
  isCameraOff,
  isScreenSharing = false,
  isHost = false,
  quality,
  mirror = false,
  className,
}: VideoTileProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;

    // Assigning the same stream again would restart playback and cause a
    // visible flicker, so only write when it actually changed.
    if (element.srcObject !== stream) {
      element.srcObject = stream;
    }

    return () => {
      // Release the reference on unmount. Leaving it attached keeps the
      // decoder alive for a tile that no longer exists.
      if (element.srcObject) element.srcObject = null;
    };
  }, [stream]);

  useEffect(() => {
    const element = videoRef.current;
    if (!element || !stream) return;

    /*
     * Autoplay can be refused.
     *
     * Browsers block autoplay of media with sound until the user has
     * interacted with the page. Remote tiles are unmuted, so `play()` can
     * reject — most often when a call is joined from a link in another app.
     * The rejection is a promise, so an unhandled one shows up in the console
     * as a confusing error rather than as a black tile with a cause.
     */
    void element.play().catch(() => {
      // Left silent on purpose: the user gesture that joins the meeting
      // normally satisfies the policy on the next attempt.
    });
  }, [stream]);

  const showVideo = stream !== null && !isCameraOff;

  return (
    <div
      className={cn(
        'group bg-surface-sunken relative flex items-center justify-center overflow-hidden rounded-2xl',
        'ring-1 ring-inset',
        quality === 'failed' ? 'ring-danger/50' : 'ring-line/50',
        className,
      )}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        // Never play your own audio back through the speakers.
        muted={isLocal}
        className={cn(
          'h-full w-full',
          // `contain` for a shared screen so no content is cropped; `cover`
          // for a camera so the tile is filled rather than letterboxed.
          isScreenSharing ? 'object-contain' : 'object-cover',
          // Mirror only the local camera. People expect their own image to
          // behave like a mirror; mirroring a *remote* participant would flip
          // any text they hold up, which is disorienting.
          mirror && !isScreenSharing && 'scale-x-[-1]',
          showVideo ? 'opacity-100' : 'opacity-0',
        )}
      />

      {!showVideo && (
        <div className="absolute inset-0 flex items-center justify-center">
          <Avatar name={name} id={participantId} size="lg" />
        </div>
      )}

      {/* Name plate */}
      <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/70 to-transparent p-3">
        {isMuted ? <MicOff className="size-4 shrink-0 text-white" aria-hidden="true" /> : null}
        <span className="truncate text-sm font-medium text-white">
          {name}
          {isLocal && ' (you)'}
        </span>
        {isHost && (
          <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-semibold text-white">
            HOST
          </span>
        )}
        {isScreenSharing && (
          <MonitorUp className="ml-auto size-4 shrink-0 text-white" aria-hidden="true" />
        )}
      </div>

      {/* Connection trouble */}
      {(quality === 'poor' || quality === 'failed') && (
        <div className="absolute top-3 right-3 flex items-center gap-1.5 rounded-full bg-black/60 px-2 py-1">
          <WifiOff className="text-warning size-3.5" aria-hidden="true" />
          <span className="text-[10px] font-medium text-white">
            {quality === 'failed' ? 'Reconnecting' : 'Weak signal'}
          </span>
        </div>
      )}

      {/* Announce mute changes to assistive technology without a visual change. */}
      <span className="sr-only" aria-live="polite">
        {`${name} is ${isMuted ? 'muted' : 'unmuted'}`}
      </span>
    </div>
  );
}

/**
 * `memo` matters here more than almost anywhere else in the app.
 *
 * The grid re-renders on every chat message, every typing indicator and every
 * reaction. Without memoisation each of those re-renders every tile, and a
 * re-rendered `<video>` risks dropping frames. The props are all primitives
 * plus a stream reference that only changes when the stream genuinely does, so
 * the default shallow comparison is exactly right.
 */
export const VideoTile = memo(VideoTileComponent);
