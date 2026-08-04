---
id: frontend-18
track: frontend
order: 18
title: Chat, reactions and typing indicators
duration: 20
difficulty: intermediate
summary: Scroll behaviour that respects the reader, throttled presence signals, and animations that clean up after themselves.
objectives:
  - Auto-scroll only when the reader is already at the bottom
  - Throttle typing notifications and always retract them
  - Animate floating reactions without leaking state
---

## Why chat goes over the signaling socket

The socket is already open, already authenticated, and already knows who is in the room. A data channel would work too, but in a mesh it means N−1 copies of every message and no server-side ordering — so everyone's transcript could differ. One relay, one order, one transcript.

## Scroll that respects the reader

```ts
const handleScroll = () => {
  const list = listRef.current;
  if (!list) return;
  atBottomRef.current = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
};

useEffect(() => {
  if (!atBottomRef.current) return;
  if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
}, [messages]);
```

Unconditionally scrolling to the newest message yanks the view away from someone reading back through the transcript. Three lines, and it is the difference between chat that feels considerate and chat that feels hostile.

The 40px slack matters: sub-pixel scroll positions routinely fail an exact comparison.

## Typing: throttle, and always retract

A naive implementation sends a message per keystroke. This one sends `true` at most once every few seconds and always schedules the matching `false`:

```ts
const signalTyping = () => {
  const now = Date.now();
  if (now - typingSentAtRef.current > TYPING_RESEND_MS) {
    typingSentAtRef.current = now;
    onTypingChange(true);
  }
  window.clearTimeout(typingIdleTimerRef.current);
  typingIdleTimerRef.current = window.setTimeout(() => {
    typingSentAtRef.current = 0;
    onTypingChange(false);
  }, TYPING_IDLE_MS);
};
```

**The retraction is the part people forget.** Without it, someone who types a word and then walks away appears to be typing for the rest of the meeting. Retract on unmount too.

## Enter sends, Shift+Enter newlines

```ts
if (event.key === 'Enter' && !event.shiftKey) {
  event.preventDefault();
  submit();
}
```

Every chat app has trained people to expect this. Violating it is a small, constant irritation.

## Reactions clean up after themselves

```ts
useEffect(() => {
  if (reactions.length === 0) return;
  const timers = reactions.map((r) =>
    window.setTimeout(() => expireReaction(r.id), REACTION_LIFETIME_MS),
  );
  return () => {
    timers.forEach(window.clearTimeout);
  };
}, [reactions, expireReaction]);
```

Each reaction removes itself after its animation. Leaving them grows the array forever and increases the work `AnimatePresence` does on every render.

The overlay needs `pointer-events-none` — it covers the entire meeting, and without it every reaction swallows clicks meant for the controls underneath.

## Server-stamped, always

The server sets the message id, author and timestamp. A client-supplied timestamp can be wrong by hours (a badly set clock) or wrong on purpose (pinning a message to the top of everyone's transcript). The emoji comes from a fixed server-side palette, so a malicious client cannot push arbitrary strings — including very long ones — into every participant's DOM.

## Common mistakes

- Scrolling unconditionally on every new message
- Sending a typing event per keystroke
- Never retracting the typing flag
- Rendering reactions in a layer that captures pointer events

## Challenge

Add message persistence for the duration of the meeting: a participant who joins late should see the last 50 messages. Decide whether the server sends them in `welcome` or in a separate frame, and justify the choice in terms of `welcome` frame size — an SDP-sized payload is already sizeable.

## AI prompt

> I have a chat panel in a video app. Design the auto-scroll behaviour precisely: when to scroll to the bottom, when to preserve position, how to handle a message arriving while the user is scrolled up, and how to show a "N new messages" affordance that jumps them down.
>
> Cover the implementation with `IntersectionObserver` versus manual `scrollTop` arithmetic, how each behaves when images or code blocks change height after render, and how to keep it accessible for screen reader users who navigate by element rather than scrolling. Show React 19 code.

## Summary

- Chat rides the signaling socket: one relay, one order, one transcript
- Only auto-scroll when the reader is already at the bottom
- Throttle typing signals and always retract them
- Expire reactions, and never let the overlay capture pointer events

**Next:** layout, motion and dark mode.
