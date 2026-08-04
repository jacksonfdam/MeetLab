---
id: backend-07
track: backend
order: 7
title: The room registry and the reaper
duration: 20
difficulty: intermediate
summary: An interface first, an in-memory implementation second, and the timer that stops a textbook memory leak.
objectives:
  - Apply dependency inversion where it will actually pay off
  - Implement reaping with a grace period, and know why the grace period exists
  - Understand exactly when an in-memory store stops working
---

## The interface comes first

```ts
export interface RoomStore {
  create(now: number): Room;
  get(roomId: string): Room | undefined;
  delete(roomId: string): void;
  stats(): { rooms: number; participants: number };
  reap(now: number): number;
}
```

Every consumer depends on `RoomStore`, not on `InMemoryRoomRegistry`. Swapping in a Redis-backed store later touches exactly one file — the composition root.

This is dependency inversion doing real work rather than ceremony, and the reason it is real is that **both implementations are genuinely correct in their own context**. In-memory is the right choice for a single instance. It is the wrong choice the moment you run two, because each would hold half the participants of the same room and neither could relay between them.

## Collisions are unlikely, not impossible

```ts
let id = generateRoomId();
while (this.rooms.has(id)) id = generateRoomId();
```

~1.7 × 10¹³ possibilities makes a collision vanishingly unlikely. But "vanishingly unlikely" is not "impossible", and the failure mode is dropping a stranger into someone's meeting. Two lines.

## The reaper, and why the delay

```ts
reap(now: number): number {
  let removed = 0;
  for (const [id, room] of this.rooms) {
    const emptySince = room.emptySince;
    if (emptySince !== null && now - emptySince > EMPTY_ROOM_TTL_MS) {
      this.rooms.delete(id);
      removed += 1;
    }
  }
  return removed;
}
```

Without this, `rooms` is a `Map` that only ever grows: every meeting anyone ever creates stays resident until the process restarts. It is the most common memory leak in servers shaped like this one, and it is invisible in development because you never create more than a handful of rooms.

**Why not delete the instant a room empties?** Because a participant whose wifi drops for three seconds would come back to "room not found" instead of to their meeting. The TTL is a grace period for exactly that.

A freshly created room starts as a reaping candidate:

```ts
this.emptiedAt = now; // in the constructor
```

Otherwise a room created by a client that then crashes before joining would leak forever — a room that was never occupied is never _emptied_, so a naive reaper would skip it.

## Unref the timer

```ts
const reaper = setInterval(() => {
  store.reap(Date.now());
}, EMPTY_ROOM_TTL_MS);
reaper.unref();
```

`unref()` tells Node this timer should not keep the process alive. Without it, a graceful shutdown waits for a timer that will never stop firing.

## Common mistakes

- Depending on the concrete class throughout the codebase
- No reaper — the leak that only shows up in production, months in
- Reaping instantly, so a brief disconnect destroys the meeting
- A timer without `unref()` that blocks shutdown

## Challenge

Implement `RedisRoomStore` against the same interface. You will immediately hit the real problem: `Room` holds mutable in-memory state, and two instances must not each hold their own copy. Work out what has to move into Redis, what can stay local, and what needs a pub/sub channel between instances. Do not write it all — just produce the design and the list of problems.

## AI prompt

> I have an in-memory `RoomStore` behind an interface and want to scale a WebSocket signaling server to multiple instances. Explain precisely what breaks when two participants in the same room connect to different instances.
>
> Then compare: Redis pub/sub for cross-instance relay, sticky sessions by room id at the load balancer, and a dedicated coordination service. For each, cover failure behaviour when an instance dies mid-call, operational complexity, and latency added to signaling. Recommend one for a service expecting 10,000 concurrent participants across many small rooms.

## Summary

- Define the interface first; the payoff is a one-file swap later
- Loop on id collision — unlikely is not impossible
- Reap empty rooms, but leave a grace period for brief disconnects
- New rooms start as reaping candidates, and timers get `unref()`

**Next:** the service layer.
