---
id: backend-16
track: backend
order: 16
title: Heartbeats and the sockets that never close
duration: 20
difficulty: advanced
summary: TCP will not tell you the other end disappeared, and the ordering hazard in handling a disconnect.
objectives:
  - Detect dead connections that still report OPEN
  - Choose heartbeat interval and timeout deliberately
  - Handle the reconnect-then-late-close race correctly
---

## The problem TCP does not solve

**TCP does not tell you when the other end disappears.**

A laptop that goes to sleep, a phone that leaves wifi, a cable pulled out — none of these produce a FIN packet. The socket sits in `OPEN` forever.

The consequences in this app are concrete: a ghost holds a seat in a room capped at eight, and every other participant keeps rendering a frozen video tile for someone who left the building.

The only reliable answer is to require **proof of life on a schedule**.

## The timings

```ts
export const HEARTBEAT_INTERVAL_MS = 15_000; // client sends a ping
export const HEARTBEAT_TIMEOUT_MS = 40_000; // server gives up
const SWEEP_INTERVAL_MS = 10_000; // server checks
```

The timeout is deliberately more than 2× the interval. A single dropped packet on a mobile network must not end a call. With 15s pings and a 40s timeout you tolerate two consecutive misses.

Too tight and you disconnect healthy users on bad networks — the worst kind of bug, because it only affects the people already having a poor experience. Too loose and ghosts linger.

## Any traffic counts

```ts
private handleMessage(connection: PeerConnection, data: RawData): void {
  connection.lastSeenAt = Date.now();
  // ...
}
```

Note this is "last frame received", not "last pong". Any inbound traffic proves the socket is alive, so a client that is actively chatting is never disconnected for missing a ping.

Protocol-level pongs are tracked separately, since they never reach `message`:

```ts
ws.on('pong', () => {
  connection.lastSeenAt = Date.now();
});
```

## The sweeper

```ts
private sweep(now: number): void {
  for (const connection of this.connections.values()) {
    if (now - connection.lastSeenAt <= HEARTBEAT_TIMEOUT_MS) continue;

    connection.log.warn('heartbeat timeout', { silentForMs: now - connection.lastSeenAt });
    this.handleDisconnect(connection, 'timeout');
    connection.terminate();
  }
}
```

`terminate()`, not `close()`. `close()` starts a polite closing handshake and waits for a reply — from a peer that is, by definition, not answering.

## The ordering hazard

This one is genuinely subtle and worth reading twice.

```ts
private handleDisconnect(connection: PeerConnection, reason): void {
  // A replaced connection has already been removed from the map and the room
  // by acceptConnection. Without this guard, the old socket's late `close`
  // event would evict the participant who just reconnected.
  if (this.connections.get(connection.id) !== connection) return;
  // ...
}
```

The sequence:

1. Ada's laptop sleeps. Her socket is dead but still `OPEN`.
2. She wakes and reconnects. `acceptConnection` replaces the old connection and calls `close()` on it.
3. Ada is now in the room on a healthy socket.
4. The **old** socket's `close` event finally fires.
5. Without the guard, `handleDisconnect` removes Ada — who is connected and fine.

She would be silently ejected seconds after successfully rejoining, and the logs would show a clean "participant left". Comparing the connection **identity**, not just the id, is the fix.

```mermaid
sequenceDiagram
    participant O as Old socket
    participant S as Server
    participant N as New socket
    O--xS: dies silently (no FIN)
    N->>S: connect (same token)
    S->>S: replace: delete old, room.leave, room.join
    O-->>S: close event (late!)
    Note over S: guard: connections.get(id) !== oldConnection → ignore ✓
```

## Distinguish the reasons

```ts
ws.on('close', (code) => {
  this.handleDisconnect(connection, code === 1000 ? 'left' : 'disconnected');
});
```

`1000` is a normal closure — the user pressed Leave. Anything else is a drop. The frontend renders these differently: "Grace left" versus "Grace disconnected".

## Common mistakes

- No heartbeat, and ghosts holding seats
- Timeout under 2× the interval, disconnecting healthy mobile users
- `close()` instead of `terminate()` on a dead socket
- No identity guard, ejecting the participant who just reconnected

## Challenge

Simulate a half-open connection: connect a client, then kill its process with `SIGKILL` so no close frame is sent. Confirm the server keeps the participant for the full timeout and then cleans up. Now reduce the timeout to 5s and try it on a throttled connection — you should be able to make a healthy client get disconnected, which is the failure mode you are tuning against.

## AI prompt

> Explain why TCP keepalive is inadequate for detecting dead WebSocket connections in a browser application, including default keepalive timings on Linux and why they cannot be configured from a browser.
>
> Then help me choose heartbeat parameters for a signaling server whose users are 60% mobile. Cover: the tradeoff between detection latency and false positives, how radio sleep on cellular affects timer accuracy, what happens when a device is backgrounded (and how `visibilitychange` should factor in), and how to pick an interval that also defeats a proxy idling connections out at 60 seconds.

## Summary

- TCP does not report a vanished peer — you must require proof of life
- Timeout well above 2× the interval, or you punish bad networks
- Any inbound frame counts as liveness, not just a pong
- Guard on connection identity, or a reconnect evicts itself

**Next:** broadcast messages.
