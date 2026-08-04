---
id: backend-15
track: backend
order: 15
title: Relaying offers, answers and candidates
duration: 25
difficulty: advanced
summary: A dumb switch with three security rules, and the write guard that keeps one dead socket from silencing a room.
objectives:
  - Relay signaling messages to a specific peer safely
  - Enforce the room boundary on every relay
  - Understand why the sender is stamped server-side
---

## The three rules

**1. The sender is never taken from the payload.**

```ts
case 'offer':
  this.relay(connection, message.to, {
    type: 'offer',
    from: connection.id,          // ← from the authenticated connection, not the message
    description: message.description,
  });
```

The client message has a `to` but no `from`. The server stamps the id it authenticated at upgrade time. Otherwise any participant could impersonate any other by editing one field.

**2. Relays are room-scoped.**

```ts
private relay(from: PeerConnection, toId: string, message: ServerMessage): void {
  const room = this.store.get(from.roomId);
  if (!room?.hasParticipant(toId)) {
    from.sendError(ErrorCode.UnknownPeer, 'That participant is not in this meeting.');
    return;
  }
  this.connections.get(toId)?.send(message);
}
```

A token proves membership of room A. Without this check it would let you push an SDP offer at someone in room B. The membership check is the security boundary — not the token alone.

**3. A bad frame does not close the socket.** Covered in the previous lesson.

## The write guard that matters

```ts
get isOpen(): boolean {
  return this.socket.readyState === 1;   // 1 === OPEN
}

send(message: ServerMessage): void {
  if (!this.isOpen) return;
  try { this.socket.send(encodeServerMessage(message)); }
  catch (err) { this.log.warn('failed to write to socket', { err }); }
}
```

This is not defensive programming for its own sake.

Sockets close **asynchronously**. A peer can vanish between the moment we build the recipient list and the moment we write to it. Writing to a closed `ws` socket throws — and an exception thrown mid-broadcast would abort the loop and **silently deny the message to every peer after the dead one**.

One participant with a flaky connection would intermittently stop chat working for half the room. The guard plus the try/catch is what prevents that.

## Broadcast

```ts
private broadcast(roomId: string, message: ServerMessage, exceptId?: string): void {
  const room = this.store.get(roomId);
  if (!room) return;
  for (const participant of room.listParticipants()) {
    if (participant.id === exceptId) continue;
    this.connections.get(participant.id)?.send(message);
  }
}
```

Iterate over **room membership**, not over the global connection map. The connection map spans every room in the process.

Note which messages exclude the sender and which do not:

- `typing`, `media-state`, `peer-joined` — exclude the sender; they already know
- `chat`, `reaction` — **include** the sender, so every transcript is identical and ordered by the server

That second choice is deliberate. If the sender optimistically appended their own message locally, their ordering could differ from everyone else's.

## Flooding

```ts
const MESSAGE_LIMIT = 300;
const MESSAGE_WINDOW_MS = 10_000;
```

Generous, because a fresh join in a full mesh legitimately produces a burst: seven peers times an offer, an answer and twenty-odd ICE candidates each. The point is to stop a loop sending tens of thousands, not to police normal negotiation.

Set this too tight and you break joining for large rooms — a bug that appears only when the room is nearly full.

## Common mistakes

- Trusting a `from` field in a client message
- Relaying without checking room membership
- No `readyState` guard, so one dead socket aborts a broadcast
- A flood limit tuned without accounting for ICE bursts

## Challenge

Add a per-message-type limit: chat at 10 per 10s, ICE candidates at 300. Then work out how to keep that from breaking a legitimate ICE restart, which produces a second full burst mid-call.

## AI prompt

> I am building a WebSocket relay for WebRTC signaling. Design the authorisation model: what the server must verify on each message type, what it can trust from the connection versus the payload, and what an attacker with a valid token for one room could attempt.
>
> Then enumerate abuse vectors specific to signaling — SDP injection, candidate flooding, impersonation, room enumeration, and using the relay as an amplification vector — and give a concrete mitigation for each with its performance cost.

## Summary

- Stamp the sender from the authenticated connection, never from the payload
- Check room membership on every relay — that is the security boundary
- Guard every write, or one dead socket silences a broadcast
- Size flood limits around real ICE bursts

**Next:** the sockets that never close.
