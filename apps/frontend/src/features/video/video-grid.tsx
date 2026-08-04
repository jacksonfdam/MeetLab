import type { Participant } from '@meetlab/shared';
import { useMeetingStore } from '@/stores/meeting-store';
import { cn } from '@/lib/utils';
import { VideoTile } from './video-tile';

/**
 * The participant grid.
 *
 * Column counts are chosen explicitly rather than left to
 * `auto-fit/minmax(...)`. A pure CSS solution gets the columns right and the
 * *aspect ratio* wrong: with three participants, `auto-fit` produces three
 * short wide tiles across one row, when what reads best is a 2×2 with one
 * tile spanning. Video is the content here, so the layout is worth being
 * deliberate about.
 */
function gridClassFor(count: number): string {
  if (count <= 1) return 'grid-cols-1';
  if (count === 2) return 'grid-cols-1 sm:grid-cols-2';
  if (count <= 4) return 'grid-cols-1 sm:grid-cols-2';
  if (count <= 6) return 'grid-cols-2 lg:grid-cols-3';
  return 'grid-cols-2 lg:grid-cols-4';
}

export interface VideoGridProps {
  self: Participant | null;
  peers: Participant[];
  localStream: MediaStream | null;
  isScreenSharing: boolean;
}

export function VideoGrid({ self, peers, localStream, isScreenSharing }: VideoGridProps) {
  /*
   * Two narrow subscriptions rather than one broad one.
   *
   * `useMeetingStore((s) => s.remoteStreams)` re-renders this component only
   * when that specific object identity changes. Destructuring the whole store
   * would re-render the entire grid on every chat message.
   */
  const remoteStreams = useMeetingStore((state) => state.remoteStreams);
  const peerQuality = useMeetingStore((state) => state.peerQuality);

  const total = peers.length + (self ? 1 : 0);

  /**
   * When someone shares a screen, they get the stage and everyone else is
   * demoted to a filmstrip. A shared screen is almost always the reason the
   * meeting exists at that moment, and showing it at the same size as eight
   * faces makes it unreadable.
   */
  const presenter = peers.find((peer) => peer.media.screen) ?? (isScreenSharing ? self : null);

  if (presenter) {
    const others = [...(self ? [self] : []), ...peers].filter((p) => p.id !== presenter.id);

    return (
      <div className="flex h-full flex-col gap-3 lg:flex-row">
        <div className="min-h-0 flex-1">
          <VideoTile
            className="h-full w-full"
            stream={presenter.id === self?.id ? localStream : (remoteStreams[presenter.id] ?? null)}
            name={presenter.displayName}
            participantId={presenter.id}
            isLocal={presenter.id === self?.id}
            isMuted={!presenter.media.audio}
            isCameraOff={false}
            isScreenSharing
            isHost={presenter.isHost}
            quality={peerQuality[presenter.id] ?? 'good'}
          />
        </div>

        <div className="scrollbar-slim flex shrink-0 gap-3 overflow-x-auto lg:w-56 lg:flex-col lg:overflow-x-visible lg:overflow-y-auto">
          {others.map((participant) => (
            <VideoTile
              key={participant.id}
              className="aspect-video w-40 shrink-0 lg:w-full"
              stream={
                participant.id === self?.id ? localStream : (remoteStreams[participant.id] ?? null)
              }
              name={participant.displayName}
              participantId={participant.id}
              isLocal={participant.id === self?.id}
              isMuted={!participant.media.audio}
              isCameraOff={!participant.media.video}
              isHost={participant.isHost}
              mirror={participant.id === self?.id}
              quality={peerQuality[participant.id] ?? 'good'}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={cn('grid h-full auto-rows-fr gap-3', gridClassFor(total))}>
      {self && (
        <VideoTile
          stream={localStream}
          name={self.displayName}
          participantId={self.id}
          isLocal
          mirror
          isMuted={!self.media.audio}
          isCameraOff={!self.media.video}
          isHost={self.isHost}
        />
      )}

      {peers.map((peer) => (
        <VideoTile
          key={peer.id}
          stream={remoteStreams[peer.id] ?? null}
          name={peer.displayName}
          participantId={peer.id}
          isMuted={!peer.media.audio}
          isCameraOff={!peer.media.video}
          isHost={peer.isHost}
          quality={peerQuality[peer.id] ?? 'connecting'}
        />
      ))}
    </div>
  );
}
