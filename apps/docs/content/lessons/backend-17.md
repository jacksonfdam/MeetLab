---
id: backend-17
track: backend
order: 17
title: Broadcast — chat, reactions and media state
duration: 15
difficulty: intermediate
summary: Server-stamped metadata, fixed palettes, and the races that are not errors.
objectives:
  - Broadcast to a room and choose who to exclude
  - Stamp author and timestamp server-side, and know why
  - Treat post-departure messages as normal, not as failures
---

## Stamp it server-side

```ts
case 'chat':
  this.broadcast(connection.roomId, {
    type: 'chat',
    message: {
      id: crypto.randomUUID(),
      from: connection.id,
      fromName: connection.displayName,
      text: message.text,
      at: now,
    },
  });
```

The client sends **only** `text`. Everything else is added by the server.

A client-supplied timestamp can be wrong by hours (a badly set clock) or wrong on purpose — pinning a message to the top of everyone's transcript forever. A client-supplied author is straightforward impersonation.

## Fixed palettes

```ts
z.object({ type: z.literal('reaction'), emoji: z.enum(REACTION_EMOJIS) });
```

Not `z.string()`. The palette is fixed server-side so a client cannot push arbitrary strings — including very long ones, or ones designed to break rendering — into every other participant's DOM.

Constraining input to an enumeration is almost always better than sanitising free text, because there is nothing left to sanitise.

## Races that are not errors

```ts
case 'media-state': {
  const room = this.store.get(connection.roomId);
  const updated = room?.updateMediaState(connection.id, message.state);
  if (!updated) return;      // participant already left — normal, not an error
  this.broadcast(/* ... */);
}
```

A `media-state` frame arriving just after `leave` is a **normal race**, not a failure. It happens whenever someone toggles their microphone as they hang up.

Logging it as an error trains people to ignore errors. Recognising which races are benign is a real skill in real-time systems; the test is whether the client did anything wrong, and here it did not.

## Who to exclude

| Message       | Sender receives it? | Why                                               |
| ------------- | ------------------- | ------------------------------------------------- |
| `chat`        | **yes**             | Identical, server-ordered transcript for everyone |
| `reaction`    | **yes**             | Same                                              |
| `typing`      | no                  | They know they are typing                         |
| `media-state` | no                  | Their own UI already updated optimistically       |
| `peer-joined` | n/a                 | They got `welcome` instead                        |

Echoing chat back to the sender is the interesting choice. It costs one extra frame and it guarantees that if two people send at the same instant, **everyone sees the same order** — the server's. Optimistic local append cannot promise that.

## Common mistakes

- Trusting client timestamps or author names
- Free-text emoji, so a client can inject anything
- Logging benign races as errors
- Optimistic local chat, so orderings differ between participants

## Challenge

Add a "message delivered" indicator: the sender's own echoed message arriving is the acknowledgement. Then decide what to show if it never arrives — and how long to wait before saying so.

## AI prompt

> Design the message ordering guarantees for a chat feature inside a WebRTC meeting. The server relays over WebSocket to N participants.
>
> Explain: what ordering guarantees a single WebSocket connection provides, what happens to ordering when one participant reconnects mid-conversation, and whether two participants can observe different orders. Then compare server-echo (sender receives their own message) with optimistic local append plus reconciliation, on perceived latency, code complexity, and correctness under reconnection.

## Summary

- The server stamps id, author and timestamp — clients supply only content
- Fixed palettes remove the need to sanitise
- A message arriving just after departure is a race, not an error
- Echoing chat to the sender buys one consistent order for everyone

**Next:** shutting down properly.
