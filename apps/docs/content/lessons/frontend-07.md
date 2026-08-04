---
id: frontend-07
track: frontend
order: 7
title: A REST client that does not trust the server
duration: 20
difficulty: intermediate
summary: Parsing responses at the boundary, typed errors, and the fetch behaviour that causes unhandled failures.
objectives:
  - Validate API responses with the same Zod schemas the server used
  - Model network failure and API failure as distinct, typed errors
  - Know why fetch does not reject on a 500
---

## Why validate a response you control

Two reasons, and the second is the one that bites.

**Versions skew.** With rolling deploys and cached bundles, "the frontend and backend are the same version" is an assumption, not a fact. A user with yesterday's JavaScript is talking to today's server.

**`await response.json()` is typed `any`.** Casting it to `JoinResponse` makes the compiler stop asking questions without making the data correct. Every downstream `.participant.id` then becomes a runtime crash waiting for a schema change — and the crash surfaces in a component, far from the cause.

```ts
const parsed = schema.safeParse(payload);
if (!parsed.success) {
  throw new ApiRequestError(
    'The server returned data this version of the app does not understand. Try reloading.',
    'SCHEMA_MISMATCH',
    response.status,
  );
}
return parsed.data;
```

One clear error at the boundary beats five unclear ones downstream.

## fetch does not reject on HTTP errors

This is the single most common `fetch` mistake:

```ts
const data = await fetch(url).then((r) => r.json()); // a 500 flows straight through
```

`fetch` rejects only on _network-level_ failure — offline, DNS, CORS, connection refused. A 404 or a 500 is a **resolved** promise with `ok: false`. So we handle two distinct categories:

```ts
try {
  response = await fetch(url, init);
} catch (cause) {
  if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
  throw new NetworkError(cause); // could not reach the server at all
}

if (!response.ok) {
  throw new ApiRequestError(message, code, response.status); // server said no
}
```

Those need different messages. "Check your connection" is unhelpful when the real answer is "that meeting is full".

Note the `AbortError` re-throw: an aborted request is a _deliberate cancellation_, not a failure, and swallowing it into `NetworkError` would show an error toast every time a user navigates away mid-request.

## One error shape, everywhere

The server always returns:

```json
{ "error": { "code": "ROOM_FULL", "message": "This meeting is full.", "details": [] } }
```

A client that has to guess whether a failure is `{ error }`, `{ message }` or `{ errors: [] }` will render `[object Object]` to a real user eventually.

## Cancellation

```ts
useEffect(() => {
  const controller = new AbortController();
  api.lookupRoom(roomId, controller.signal).then(setState).catch(handle);
  return () => {
    controller.abort();
  };
}, [roomId]);
```

This prevents a state update after unmount and — more usefully — cancels a request nobody is waiting for.

## Common mistakes

- Assuming `fetch` throws on 4xx/5xx
- Treating `AbortError` as a real failure
- Casting the response instead of parsing it
- Forgetting that a `catch` around `fetch` does not catch a `.json()` parse failure

## Challenge

Add retry with exponential backoff for idempotent requests only (`GET`). Then explain, in a comment, why `POST /api/rooms` must **not** be retried automatically — and what would have to change on the server for it to be safe.

## AI prompt

> Design an error-handling strategy for a TypeScript fetch client. I want to distinguish: network unreachable, request timeout, request aborted by the caller, HTTP 4xx with a parseable body, HTTP 5xx, and a 200 whose body fails schema validation.
>
> For each, show how to detect it precisely (including the exact `DOMException` names), what the class should carry, and whether it is retryable. Then show how to surface these to a React component so the UI can distinguish "retry might help" from "retrying is pointless". Use Zod 4 and native `AbortSignal.timeout()`.

## Summary

- Parse responses with the same schemas the server validated against
- `fetch` rejects on network failure only — a 500 is a resolved promise
- `AbortError` is a cancellation, not a failure
- One error shape across the whole API

**Next:** the browser's media devices.
