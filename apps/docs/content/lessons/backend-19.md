---
id: backend-19
track: backend
order: 19
title: Testing a real server, end to end
duration: 25
difficulty: intermediate
summary: Port 0, real sockets, no mocks — and testing the boundary rather than the happy path.
objectives:
  - Boot a real server in a test and drive it over real HTTP and WebSocket
  - Write a helper that awaits a specific frame without flaky sleeps
  - Choose what to test at the boundary versus in a unit test
---

## No mocks

```ts
beforeAll(async () => {
  server = buildServer();
  const address = await server.listen(0, '127.0.0.1');
  baseUrl = `http://127.0.0.1:${address.port}`;
  wsUrl = `ws://127.0.0.1:${address.port}/ws`;
});

afterAll(async () => {
  await server.close();
});
```

**Port 0** asks the OS for any free port, which means tests never collide with your dev server or with each other in parallel.

Unit tests over `Room` would be faster, but they cannot catch what actually breaks in a signaling server: an upgrade that should have been refused, a relay that crosses a room boundary, a close event that evicts the wrong participant. Those are all _integration_ properties.

## Await a frame, do not sleep

The single most important helper. Sleeping for a fixed duration produces tests that are slow when they pass and flaky when they fail.

```ts
waitFor: <T extends ServerMessageType>(type: T, timeoutMs = 3_000) =>
  new Promise<Extract<ServerMessage, { type: T }>>((resolve, reject) => {
    const buffered = inbox.find((m) => m.type === type);
    if (buffered) { resolve(buffered as never); return; }

    const timer = setTimeout(() => reject(new Error(`Timed out waiting for a "${type}" frame`)), timeoutMs);
    waiters.push({ type, resolve: (m) => { clearTimeout(timer); resolve(m as never); } });
  }),
```

Note it checks the **buffer first**. Frames can arrive before you ask for them — `welcome` in particular arrives almost immediately — and a naive listener-only implementation deadlocks waiting for something already received.

The generic return type means `await peer.waitFor('welcome')` is typed as the welcome variant, so `result.peers` type-checks with no cast.

## Test the boundary

The happy path is exercised constantly by running the app. What is never exercised in development and always exercised in production is the malformed frame, the oversized payload, and the field a client made up.

```ts
it('refuses to relay to a peer in a different room', async () => {
  const mine = await createRoom('Ada');
  const theirs = await createRoom('Mallory');
  const ada = await connect(mine.accessToken);
  await ada.waitFor('welcome');

  ada.send({
    type: 'offer',
    to: theirs.participant.id,
    description: { type: 'offer', sdp: 'v=0\r\n' },
  });

  expect((await ada.waitFor('error')).code).toBe('UNKNOWN_PEER');
});
```

That test encodes a **security property**, and it will fail loudly if someone later "simplifies" the relay by dropping the membership check.

Others worth having: an invalid token is refused at upgrade with 401; a malformed frame returns an error _and leaves the socket open_; the sender receives their own chat message; `peer-left` carries `reason: 'left'` after a deliberate leave.

## Quiet the logs

```ts
export default defineConfig({
  test: { env: { NODE_ENV: 'test', LOG_LEVEL: 'error' }, isolate: true },
});
```

The suite boots a real server, so it produces real request logs — useful in production, pure noise around an assertion failure. Raising the threshold means anything the tests _do_ print is worth reading.

## Common mistakes

- `await sleep(500)` instead of awaiting a specific frame
- No buffer check, so tests deadlock on frames that already arrived
- Only testing the happy path
- Mocking the WebSocket, and testing the mock instead of the server

## Challenge

Add a test for the reconnect race from lesson 16: connect, reconnect with the same token, then confirm the participant is still in the room after the old socket's close event fires. You will need to trigger the late close deliberately — this is the test that would have caught that bug.

## AI prompt

> I have integration tests that boot a real HTTP + WebSocket server on port 0. Help me make them fast and reliable.
>
> Cover: how to await specific messages without arbitrary sleeps, how to avoid cross-test pollution when the server holds in-memory state, whether to share one server across a file or boot per test, and how to test time-dependent behaviour like a 40-second heartbeat timeout without waiting 40 seconds. Show the Vitest configuration for fake timers alongside real sockets, and explain where that combination breaks down.

## Summary

- Boot the real server on port 0; no mocks
- Await specific frames, and check the buffer first
- Test the boundary — malformed input and security properties
- Encode security rules as tests so a later refactor cannot quietly remove them

**Next:** where this architecture stops.
