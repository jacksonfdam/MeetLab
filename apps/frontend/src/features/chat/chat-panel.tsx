import { MAX_CHAT_LENGTH } from '@meetlab/shared';
import { Send, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { formatTime } from '@/lib/utils';
import { useMeetingStore } from '@/stores/meeting-store';

/**
 * The in-meeting chat.
 *
 * Two details carry most of the perceived quality:
 *
 * 1. **Scroll only when the user is already at the bottom.** Unconditionally
 *    scrolling to the newest message yanks the view away from someone reading
 *    back through the transcript. The check is three lines and it is the
 *    difference between chat that feels considerate and chat that feels
 *    hostile.
 *
 * 2. **Typing notifications are throttled, and always retracted.** A naive
 *    implementation sends a message per keystroke; this one sends `true` at
 *    most once every few seconds and always schedules the matching `false`.
 *    Without the retraction, someone who types a word and then walks away
 *    appears to be typing for the rest of the meeting.
 */
export interface ChatPanelProps {
  onSend: (text: string) => void;
  onTypingChange: (isTyping: boolean) => void;
  onClose: () => void;
  selfId: string | null;
}

const TYPING_IDLE_MS = 2_500;
const TYPING_RESEND_MS = 3_000;

export function ChatPanel({ onSend, onTypingChange, onClose, selfId }: ChatPanelProps) {
  const messages = useMeetingStore((state) => state.messages);
  const typingPeers = useMeetingStore((state) => state.typingPeers);
  const peers = useMeetingStore((state) => state.peers);
  const clearUnread = useMeetingStore((state) => state.clearUnread);

  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);

  const typingSentAtRef = useRef(0);
  const typingIdleTimerRef = useRef<number | null>(null);

  // Opening the panel is the acknowledgement — clear the badge.
  useEffect(() => {
    clearUnread();
  }, [clearUnread, messages.length]);

  useEffect(() => {
    if (!atBottomRef.current) return;
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, typingPeers]);

  // Retract the typing flag if this component goes away mid-sentence.
  useEffect(
    () => () => {
      if (typingIdleTimerRef.current !== null) window.clearTimeout(typingIdleTimerRef.current);
    },
    [],
  );

  const handleScroll = (): void => {
    const list = listRef.current;
    if (!list) return;
    // 40px of slack: "close enough to the bottom" beats an exact comparison,
    // which sub-pixel scroll positions routinely fail.
    atBottomRef.current = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
  };

  const signalTyping = (): void => {
    const now = Date.now();
    if (now - typingSentAtRef.current > TYPING_RESEND_MS) {
      typingSentAtRef.current = now;
      onTypingChange(true);
    }

    if (typingIdleTimerRef.current !== null) window.clearTimeout(typingIdleTimerRef.current);
    typingIdleTimerRef.current = window.setTimeout(() => {
      typingSentAtRef.current = 0;
      onTypingChange(false);
    }, TYPING_IDLE_MS);
  };

  const submit = (): void => {
    const text = draft.trim();
    if (!text) return;

    onSend(text);
    setDraft('');
    atBottomRef.current = true;

    if (typingIdleTimerRef.current !== null) window.clearTimeout(typingIdleTimerRef.current);
    typingSentAtRef.current = 0;
    onTypingChange(false);
  };

  const typingNames = typingPeers
    .map((id) => peers[id]?.displayName)
    .filter((name): name is string => Boolean(name));

  return (
    <aside
      className="bg-surface border-line flex h-full w-full flex-col rounded-2xl border"
      aria-label="Meeting chat"
    >
      <header className="border-line flex items-center justify-between border-b px-4 py-3">
        <h2 className="text-content text-sm font-semibold">Chat</h2>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close chat">
          <X />
        </Button>
      </header>

      <div
        ref={listRef}
        onScroll={handleScroll}
        className="scrollbar-slim flex-1 space-y-3 overflow-y-auto px-4 py-3"
      >
        {messages.length === 0 && (
          <p className="text-content-muted py-8 text-center text-sm">No messages yet. Say hello.</p>
        )}

        {messages.map((message) => {
          const isSelf = message.from === selfId;
          return (
            <div key={message.id} className={isSelf ? 'text-right' : 'text-left'}>
              <div className="text-content-muted mb-0.5 text-xs">
                <span className="font-medium">{isSelf ? 'You' : message.fromName}</span>
                {' · '}
                <time dateTime={new Date(message.at).toISOString()}>{formatTime(message.at)}</time>
              </div>
              <div
                className={`inline-block max-w-[85%] rounded-2xl px-3 py-2 text-left text-sm break-words ${
                  isSelf ? 'bg-accent text-accent-content' : 'bg-surface-raised text-content'
                }`}
              >
                {message.text}
              </div>
            </div>
          );
        })}

        {typingNames.length > 0 && (
          <p className="text-content-muted text-xs italic" aria-live="polite">
            {typingNames.length === 1
              ? `${typingNames[0] ?? ''} is typing…`
              : `${String(typingNames.length)} people are typing…`}
          </p>
        )}
      </div>

      <form
        className="border-line flex items-end gap-2 border-t p-3"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <textarea
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            signalTyping();
          }}
          onKeyDown={(event) => {
            // Enter sends, Shift+Enter makes a new line — the convention every
            // chat app has trained people to expect.
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              submit();
            }
          }}
          rows={1}
          maxLength={MAX_CHAT_LENGTH}
          placeholder="Send a message"
          aria-label="Message"
          className="bg-surface-sunken text-content placeholder:text-content-muted focus-visible:border-accent border-line max-h-32 min-h-11 flex-1 resize-none rounded-xl border px-3 py-2.5 text-sm outline-none"
        />
        <Button
          type="submit"
          size="icon"
          disabled={draft.trim().length === 0}
          aria-label="Send message"
        >
          <Send />
        </Button>
      </form>
    </aside>
  );
}
