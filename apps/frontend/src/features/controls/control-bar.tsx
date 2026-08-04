import { REACTION_EMOJIS, type ReactionEmoji } from '@meetlab/shared';
import { AnimatePresence, motion } from 'motion/react';
import {
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Smile,
  Users,
  Video,
  VideoOff,
} from 'lucide-react';
import { useState } from 'react';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export interface ControlBarProps {
  audioEnabled: boolean;
  videoEnabled: boolean;
  isScreenSharing: boolean;
  canScreenShare: boolean;
  chatOpen: boolean;
  participantsOpen: boolean;
  unreadCount: number;
  participantCount: number;
  onToggleAudio: () => void;
  onToggleVideo: () => void;
  onToggleScreenShare: () => void;
  onToggleChat: () => void;
  onToggleParticipants: () => void;
  onReact: (emoji: ReactionEmoji) => void;
  onLeave: () => void;
}

export function ControlBar(props: ControlBarProps) {
  const [reactionsOpen, setReactionsOpen] = useState(false);

  return (
    <div className="flex items-center justify-center gap-2 py-3">
      <div className="bg-surface/90 border-line flex items-center gap-1.5 rounded-full border p-1.5 shadow-lg backdrop-blur">
        {/*
          Microphone.

          `aria-pressed` rather than a plain button: this is a toggle, and a
          screen reader user needs to know its current state. `aria-label`
          states the *action*, which is the convention that reads best —
          "Mute microphone" when unmuted.
        */}
        <Tooltip label={props.audioEnabled ? 'Mute microphone (m)' : 'Unmute microphone (m)'}>
          <Button
            variant={props.audioEnabled ? 'control' : 'controlActive'}
            size="control"
            aria-pressed={!props.audioEnabled}
            aria-label={props.audioEnabled ? 'Mute microphone' : 'Unmute microphone'}
            onClick={props.onToggleAudio}
          >
            {props.audioEnabled ? <Mic /> : <MicOff />}
          </Button>
        </Tooltip>

        <Tooltip label={props.videoEnabled ? 'Turn off camera (v)' : 'Turn on camera (v)'}>
          <Button
            variant={props.videoEnabled ? 'control' : 'controlActive'}
            size="control"
            aria-pressed={!props.videoEnabled}
            aria-label={props.videoEnabled ? 'Turn off camera' : 'Turn on camera'}
            onClick={props.onToggleVideo}
          >
            {props.videoEnabled ? <Video /> : <VideoOff />}
          </Button>
        </Tooltip>

        {/* Hidden rather than disabled where unsupported — iOS Safari has no
            getDisplayMedia at all, and a permanently greyed-out button just
            raises questions. */}
        {props.canScreenShare && (
          <Tooltip label={props.isScreenSharing ? 'Stop presenting' : 'Present your screen'}>
            <Button
              variant={props.isScreenSharing ? 'primary' : 'control'}
              size="control"
              aria-pressed={props.isScreenSharing}
              aria-label={props.isScreenSharing ? 'Stop presenting' : 'Present your screen'}
              onClick={props.onToggleScreenShare}
            >
              <MonitorUp />
            </Button>
          </Tooltip>
        )}

        {/* Reactions */}
        <div className="relative">
          <Tooltip label="Send a reaction">
            <Button
              variant="control"
              size="control"
              aria-label="Send a reaction"
              aria-expanded={reactionsOpen}
              onClick={() => {
                setReactionsOpen((open) => !open);
              }}
            >
              <Smile />
            </Button>
          </Tooltip>

          <AnimatePresence>
            {reactionsOpen && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.95 }}
                transition={{ duration: 0.15 }}
                className="bg-surface-raised border-line absolute bottom-full left-1/2 mb-3 flex -translate-x-1/2 gap-1 rounded-2xl border p-2 shadow-xl"
              >
                {REACTION_EMOJIS.map((emoji: ReactionEmoji) => (
                  <button
                    key={emoji}
                    type="button"
                    aria-label={`React with ${emoji}`}
                    className="hover:bg-line rounded-xl p-2 text-xl transition-transform hover:scale-125"
                    onClick={() => {
                      props.onReact(emoji);
                      setReactionsOpen(false);
                    }}
                  >
                    {emoji}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="bg-line mx-1 h-8 w-px" aria-hidden="true" />

        <Tooltip label="Participants">
          <Button
            variant={props.participantsOpen ? 'primary' : 'control'}
            size="control"
            aria-pressed={props.participantsOpen}
            aria-label={`Participants (${String(props.participantCount)})`}
            onClick={props.onToggleParticipants}
          >
            <div className="relative">
              <Users />
              <span className="bg-accent text-accent-content absolute -top-2 -right-2.5 rounded-full px-1.5 text-[10px] font-bold">
                {props.participantCount}
              </span>
            </div>
          </Button>
        </Tooltip>

        <Tooltip label="Chat (c)">
          <Button
            variant={props.chatOpen ? 'primary' : 'control'}
            size="control"
            aria-pressed={props.chatOpen}
            aria-label={
              props.unreadCount > 0 ? `Chat, ${String(props.unreadCount)} unread messages` : 'Chat'
            }
            onClick={props.onToggleChat}
          >
            <div className="relative">
              <MessageSquare />
              {props.unreadCount > 0 && !props.chatOpen && (
                <span
                  className={cn(
                    'bg-danger text-danger-content absolute -top-2 -right-2.5 rounded-full px-1.5 text-[10px] font-bold',
                  )}
                >
                  {props.unreadCount > 9 ? '9+' : props.unreadCount}
                </span>
              )}
            </div>
          </Button>
        </Tooltip>

        <ThemeToggle className="size-12 rounded-full" />

        <div className="bg-line mx-1 h-8 w-px" aria-hidden="true" />

        <Tooltip label="Leave the meeting">
          <Button
            variant="danger"
            size="control"
            className="w-16"
            aria-label="Leave the meeting"
            onClick={props.onLeave}
          >
            <PhoneOff />
          </Button>
        </Tooltip>
      </div>
    </div>
  );
}
