---
id: backend-18
track: backend
order: 18
title: Graceful shutdown and process lifecycle
duration: 20
difficulty: intermediate
summary: Spending your last few seconds well, and why an uncaught exception should be fatal.
objectives:
  - Close sockets and the server in the correct order on SIGTERM
  - Separate the process entry point from the server it runs
  - Understand why crashing is safer than continuing
---

## Split build from start

```ts
export function buildServer(options: BuildOptions = {}): MeetLabServer {
  // wires store, service, app, signaling, reaper
  return { httpServer, store, signaling, listen, close };
}
```

Splitting "build" from "start" is what makes the whole thing testable. A test calls `buildServer()`, listens on **port 0** so the OS hands back a free port, runs assertions against a real HTTP server and a real WebSocket, then calls `close()`. No mocking of Express, no faking of sockets — the thing under test is the thing that ships.

It is also why `index.ts` stays tiny: process concerns live there, everything else lives in `server.ts`.

## Order matters on the way down

```ts
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return; // SIGINT twice should not run this twice
  shuttingDown = true;

  logger.info('shutting down', { signal });
  await server.close();
  logger.info('shutdown complete');
  process.exit(0);
}
```

And inside `close()`:

```ts
clearInterval(reaper);
await signaling.close(); // sockets FIRST
await new Promise<void>((resolve) => {
  httpServer.close(() => {
    resolve();
  });
});
```

**Sockets first.** Open WebSockets hold the HTTP server open, so `httpServer.close()` in the other order simply waits for a timeout that will not come.

Each socket gets a real close code:

```ts
connection.close(CloseCode.ServerShuttingDown, 'Server is restarting');
```

On SIGTERM a platform gives you a few seconds before SIGKILL. Spending them well means every participant gets a close frame with a known code and can reconnect deliberately — instead of every socket dying at once with code 1006 and every client guessing whether the network broke.

## Crash loudly

```ts
process.on('uncaughtException', (err) => {
  logger.error('uncaught exception', { err });
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  logger.error('unhandled rejection', { err: reason });
  process.exit(1);
});
```

The instinct is to log and keep running. **Resist it.**

After an uncaught exception the process is in an unknown state — a socket may be half-written, a room half-updated. Continuing to serve traffic from there produces corruption that is far harder to diagnose than a restart. Log it, exit, let the supervisor start a clean process.

Note this is the _opposite_ of the per-socket policy. A malformed frame from one client must not take down the server; an exception escaping to the top level means our own invariants are already broken.

## `unref()` your timers

```ts
reaper.unref();
sweeper.unref();
```

Without it, a graceful shutdown waits for timers that never stop firing.

## Common mistakes

- Closing the HTTP server before the sockets and timing out
- No re-entrancy guard, so two SIGINTs run shutdown twice
- Swallowing `uncaughtException` and serving from a corrupt state
- Timers without `unref()`

## Challenge

Add a shutdown deadline: if graceful close does not finish within 10 seconds, log what is still open and `process.exit(1)`. A shutdown that hangs is worse than a hard kill, because the platform's SIGKILL arrives with no diagnostic at all.

## AI prompt

> Design graceful shutdown for a Node service with long-lived WebSocket connections behind a load balancer doing rolling deploys.
>
> Cover the exact sequence: when to fail the readiness check, how long to wait for the load balancer to notice, how to drain WebSockets versus in-flight HTTP requests, and what close code to send. Then explain how this differs on Kubernetes (`preStop` hook, `terminationGracePeriodSeconds`) versus Railway/Render, and what happens to clients that reconnect immediately and land on an instance that is also shutting down.

## Summary

- Build and start are separate, which is what makes the server testable
- Close sockets before the HTTP server
- Send a real close code so clients can reconnect deliberately
- An uncaught exception means restart, not continue

**Next:** testing it for real.
