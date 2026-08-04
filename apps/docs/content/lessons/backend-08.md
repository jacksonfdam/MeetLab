---
id: backend-08
track: backend
order: 8
title: Use cases and the service layer
duration: 20
difficulty: intermediate
summary: Where the rules live, dependency injection that earns its keep, and why a token does not reserve a seat.
objectives:
  - Separate HTTP concerns from business rules
  - Inject dependencies rather than importing singletons
  - Understand why membership starts at the socket, not at the token
---

## The layering

```mermaid
graph TD
    R["Routes<br/>validate · call · serialise"] --> S["RoomService<br/>the rules"]
    S --> D["RoomStore<br/>where rooms live"]
    S --> T["Tokens<br/>sign · verify"]
    style S fill:#4c8dff,color:#fff
```

Routes do three things and nothing else: hand validated input to the service, take the result, serialise it. All the actual rules — who becomes host, when a room is full, what a join token contains — live in the service, where they can be tested by calling a function.

The payoff shows up the first time you need a second entry point. Adding a "create room" WebSocket command, or a CLI, or a job that pre-provisions rooms, means calling `RoomService` — not reimplementing the rules or faking an Express request in a test.

## Injection, not import

```ts
export class RoomService {
  constructor(store: RoomStore, resolveSocketUrl: () => string) {
    this.store = store;
    this.resolveSocketUrl = resolveSocketUrl;
  }
}
```

`RoomService` does not know whether rooms live in a `Map` or in Redis. Tests hand it an in-memory store; production hands it whatever the composition root decides.

`resolveSocketUrl` is injected as a **function** rather than a string for a concrete reason: in tests the server binds to port 0 and the OS picks a port, so the URL is not known until after `listen()` resolves.

## Create and join are one operation

```ts
createRoom(displayName: string, now = Date.now()): JoinResponse {
  const room = this.store.create(now);
  return this.admit(room.id, displayName, now);
}
```

Deliberately atomic. If they were separate, a client could create a room and never join, and the gap between the two is a window where a stranger with a lucky guess could take the host slot.

## A token does not reserve a seat

This is the subtle one.

```ts
private admit(roomId: string, displayName: string, now: number): JoinResponse {
  const participantId = generateParticipantId();
  const accessToken = signAccessToken({ sub: participantId, room: roomId, name: displayName, isHost });
  return { room: room.toSummary(), participant: {...}, accessToken, socketUrl: this.resolveSocketUrl() };
}
```

Note what does **not** happen: the participant is not added to the room. Membership begins when the WebSocket connects.

Otherwise a client that requests a token and then closes the tab would occupy a seat until the reaper noticed — and with a cap of eight, a handful of abandoned tabs makes the room unjoinable.

## Errors from the service, not the route

```ts
if (!room) throw new NotFoundError(`No meeting found with the code "${roomId}".`, 'ROOM_NOT_FOUND');
if (room.isFull)
  throw new ConflictError(`This meeting is full (8 participants maximum).`, 'ROOM_FULL');
```

The service knows _why_ something failed. The route would have to re-derive it.

## Common mistakes

- Business rules in route handlers
- Importing a store singleton instead of injecting it
- Adding participants at token-issue time
- Services returning `null` and forcing every caller to re-interpret it

## Challenge

Add `RoomService.kickParticipant(roomId, hostId, targetId)` that verifies the caller is the host, removes the participant and closes their socket. Note that this requires the service to reach the signaling layer, which currently it cannot — solve that without creating a circular dependency. An event emitter or a callback are both defensible.

## AI prompt

> Explain the service layer pattern for a Node API and where it becomes over-engineering. Give me concrete signals that a project needs one and concrete signals it does not.
>
> Then: my `RoomService` needs to close a participant's WebSocket, but the signaling server already depends on the store the service uses. Show three ways to structure this without a circular dependency — an event emitter, a callback injected at construction, and a mediator — and compare them on testability, type safety and how obvious the control flow is to a new reader.

## Summary

- Routes validate and serialise; services hold the rules
- Inject dependencies so tests can substitute them
- Creating and joining are atomic, or the host slot is racy
- A token grants the right to join; the socket is what takes the seat

**Next:** the REST endpoints.
