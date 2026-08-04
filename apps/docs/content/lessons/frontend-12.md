---
id: frontend-12
track: frontend
order: 12
title: The signaling socket — reconnection, backoff and heartbeat
duration: 30
difficulty: advanced
summary: Why jitter matters, which close codes are worth retrying, and the ref that stops a reconnect loop.
objectives:
  - Reconnect with exponential backoff and full jitter
  - Distinguish terminal close codes from transient ones
  - Keep a socket alive through proxies with an application-level heartbeat
  - Avoid the callback-identity bug that reopens the socket every render
---

## Why not just `new WebSocket(url)`

Because that works perfectly until the first network hiccup, which on mobile is every few minutes. Everything below exists to make that survivable.

## Exponential backoff, and why jitter is not optional

If a server restarts and two hundred clients all reconnect after exactly 1s, then 2s, then 4s, they arrive in synchronised waves and knock it over again. That is the **thundering herd**, and plain exponential backoff causes it.

```ts
function backoffDelay(attempt: number): number {
  const ceiling = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** attempt);
  return Math.random() * ceiling; // full jitter
}
```

_Full jitter_ — a uniform random delay in `[0, ceiling)` rather than `ceiling ± a bit` — de-synchronises clients most effectively. It is one line, and it is the difference between a server that recovers and one that does not.

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    C->>S: connect
    S--xC: close 1006 (network dropped)
    Note over C: attempt 0 → wait rand(0, 500ms)
    C->>S: reconnect
    S--xC: close 1006
    Note over C: attempt 1 → wait rand(0, 1000ms)
    C->>S: reconnect
    S-->>C: open ✓
    Note over C: attempt counter resets to 0
```

## Not every close deserves a retry

The server closes with codes in the application-private 4000–4999 range:

| Code | Meaning                    | Retry?                                            |
| ---- | -------------------------- | ------------------------------------------------- |
| 4001 | Unauthorized               | **No** — the token is bad; retrying loops forever |
| 4002 | Room full                  | **No**                                            |
| 4003 | Room not found             | **No**                                            |
| 4005 | Heartbeat timeout          | Yes                                               |
| 4006 | Replaced by a new session  | **No** — you joined in another tab                |
| 1006 | Abnormal closure (network) | Yes                                               |

```ts
if (TERMINAL_CLOSE_CODES.includes(event.code)) {
  updateStatus('failed', describeCloseCode(event.code));
  return;
}
```

Retrying a terminal code is an infinite loop that hammers the server and never succeeds.

## Application-level heartbeat

The browser `WebSocket` API gives no way to send a protocol-level ping frame — that is `ws`-on-Node territory. So the client sends a `ping` **message** on a timer and the server replies `pong`.

Beyond liveness, this keeps intermediaries from closing what looks to them like an idle connection. Many proxies and mobile carriers drop a silent socket after about sixty seconds.

## The bug that reopens your socket every render

```ts
const onMessageRef = useRef(options.onMessage);
useEffect(() => {
  onMessageRef.current = options.onMessage;
});
```

`onMessage` is almost always an inline arrow function, so it is a **new reference every render**. If the connect effect depended on it directly, every render would tear down and reopen the WebSocket.

The symptom is a mysterious reconnect loop with no error, and it is one of the most common bugs in real-time React code. Keep the callback in a ref; depend only on the URL.

## Dropped, not queued

```ts
if (socket?.readyState !== WebSocket.OPEN) {
  console.warn('Dropped a message sent while the socket was closed', message.type);
  return;
}
```

Deliberate. Signaling messages are time-sensitive: replaying a stale ICE candidate after a reconnect applies it to a negotiation that has already moved on. Chat could reasonably be queued; signaling must not be.

## The `error` event tells you nothing

By design. Exposing _why_ a cross-origin connection failed would be an information leak. All real handling goes in `close`, which always follows.

## Common mistakes

- Backoff without jitter
- Retrying terminal close codes forever
- Depending on `onMessage` in the connect effect
- Expecting `event.error` to contain a reason

## Challenge

Add a message queue for chat only — buffer chat sent while disconnected and flush on reconnect, dropping anything older than thirty seconds. Then write down why signaling messages must be excluded from that queue.

## AI prompt

> Design a production WebSocket reconnection strategy for a browser client. Cover: full jitter versus equal jitter versus decorrelated jitter (with the maths); which of the standard close codes (1000, 1001, 1006, 1011, 1012, 1013) are retryable and why; and how to use `navigator.onLine` and the `online`/`offline` events to reconnect immediately instead of waiting out a backoff.
>
> Then explain how to detect a "zombie" socket — `readyState === OPEN` but no traffic actually flowing — and what heartbeat interval and timeout to choose given a proxy that idles connections out after 60 seconds. Show the TypeScript.

## Summary

- Backoff needs jitter, or you rebuild the thundering herd
- Terminal close codes must not be retried
- An application-level heartbeat is required; the browser gives you no ping frame
- Keep callbacks in refs so the socket does not reopen every render

**Next:** your first peer connection.
