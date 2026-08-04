---
id: backend-03
track: backend
order: 3
title: Structured logging and correlation ids
duration: 20
difficulty: beginner
summary: Log objects rather than sentences, one line per event, and the single field that makes production debuggable.
objectives:
  - Write a dependency-free structured logger
  - Understand why Error objects vanish from JSON logs
  - Correlate every line of a request with one id
---

## Two rules that matter more than the library

**Log objects, not sentences.**

```ts
logger.info('peer joined', { roomId, participantId }); // filterable, groupable, countable
logger.info(`peer joined room ${roomId}`); // greppable, if you recall the wording
```

**One line per event.** Every hosted log platform splits on newlines, so a pretty-printed multi-line object arrives as N unrelated entries with the context spread across them.

In development we trade the second rule for readability, because a human is reading a terminal.

## The bug that eats your stack traces

```ts
JSON.stringify(new Error('boom')); // "{}"
```

`Error` has no enumerable own properties, so `message` and `stack` are silently dropped. This is how stack traces quietly disappear from production logs.

```ts
function serialiseValue(value: unknown): unknown {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack,
      ...(value.cause === undefined ? {} : { cause: serialiseValue(value.cause) }),
    };
  }
  return value;
}
```

The `cause` recursion matters: `new Error('failed to join', { cause: originalError })` is the right way to wrap an error, and without unwrapping it you lose the original.

## Correlation ids

The single highest-value field you can add. Without one, debugging a production report means reading interleaved lines from dozens of concurrent requests and guessing which belong together.

```ts
const inbound = req.header('x-request-id');
const id = inbound && inbound.length <= 64 ? inbound : crypto.randomUUID();

req.id = id;
req.log = logger.child({ requestId: id, method: req.method, path: req.path });
res.setHeader('x-request-id', id);
```

Honour an inbound id so it survives across a proxy; echo it back so a user can quote it in a bug report. Cap the length — never trust an inbound header blindly, or a client can push megabytes into every log line you write.

## Child loggers

```ts
log: logger.child({ participantId: id, roomId });
```

This is what makes the logs usable. Every line from that socket is automatically correlated, with no threading of ids through twelve call sites.

## Log the outcome, not the arrival

```ts
res.on('finish', () => {
  const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
  const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
  req.log[level]('request completed', { status: res.statusCode, durationMs });
});
```

`finish` fires when the response has been handed to the OS, so it can include the status and duration — the two fields you actually filter on.

## Levels mean something

An expected 404 is a **warning**, not an error. Logging every 404 at error level is how alerting fatigue starts, and alerting fatigue is how a real error gets ignored.

## Common mistakes

- Interpolating values into the message string
- Logging `Error` objects without unwrapping them
- No correlation id
- 404s at error level

## Challenge

Add `AsyncLocalStorage` so any function deep in the call stack can reach the current request's logger without it being passed down. Then decide whether that convenience is worth the implicit dependency — there is a real argument on both sides.

## AI prompt

> Compare structured logging approaches for a Node service: a hand-rolled JSON logger, Pino, and OpenTelemetry logs. Cover performance under load, ecosystem transports, and how each integrates with correlation ids and distributed tracing.
>
> Then design a log schema for a WebSocket signaling server. Which events are worth logging per connection versus per message, what cardinality problems arise from logging a participant id on every frame, and what sampling strategy keeps a busy room's logs useful without generating gigabytes per hour?

## Summary

- Log objects with fields, one line per event
- Unwrap `Error` — `JSON.stringify` drops message and stack
- A correlation id is the highest-value field in the whole system
- Child loggers bind context once instead of at every call site

**Next:** errors as values.
