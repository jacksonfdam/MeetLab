import type { Participant } from '@meetlab/shared';
import { Mic, MicOff, MonitorUp, Video, VideoOff, X } from 'lucide-react';
import { Avatar } from '@/components/avatar';
import { Button } from '@/components/ui/button';

export interface ParticipantsPanelProps {
  self: Participant | null;
  peers: Participant[];
  onClose: () => void;
}

export function ParticipantsPanel({ self, peers, onClose }: ParticipantsPanelProps) {
  const everyone = [...(self ? [self] : []), ...peers];

  return (
    <aside
      className="bg-surface border-line flex h-full w-full flex-col rounded-2xl border"
      aria-label="Participants"
    >
      <header className="border-line flex items-center justify-between border-b px-4 py-3">
        <h2 className="text-content text-sm font-semibold">
          Participants ({everyone.length})
        </h2>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close participants">
          <X />
        </Button>
      </header>

      {/* A `<ul>` rather than a stack of divs: assistive technology announces
          "list, 4 items", which is genuinely useful information here. */}
      <ul className="scrollbar-slim flex-1 space-y-1 overflow-y-auto p-2">
        {everyone.map((participant) => (
          <li
            key={participant.id}
            className="hover:bg-surface-raised flex items-center gap-3 rounded-xl px-2 py-2"
          >
            <Avatar name={participant.displayName} id={participant.id} size="sm" />

            <span className="text-content min-w-0 flex-1 truncate text-sm">
              {participant.displayName}
              {participant.id === self?.id && (
                <span className="text-content-muted"> (you)</span>
              )}
            </span>

            {participant.isHost && (
              <span className="bg-accent-soft text-content rounded px-1.5 py-0.5 text-[10px] font-semibold">
                HOST
              </span>
            )}

            {participant.media.screen && (
              <MonitorUp className="text-accent size-4" aria-label="Presenting" />
            )}

            {participant.media.audio ? (
              <Mic className="text-content-muted size-4" aria-label="Microphone on" />
            ) : (
              <MicOff className="text-danger size-4" aria-label="Muted" />
            )}

            {participant.media.video ? (
              <Video className="text-content-muted size-4" aria-label="Camera on" />
            ) : (
              <VideoOff className="text-content-muted size-4" aria-label="Camera off" />
            )}
          </li>
        ))}
      </ul>
    </aside>
  );
}
