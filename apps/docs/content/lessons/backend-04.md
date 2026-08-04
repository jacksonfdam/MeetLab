---
id: backend-04
track: backend
order: 4
title: Errors as values, errors as responses
duration: 20
difficulty: intermediate
summary: A typed error hierarchy, one place that formats responses, and never leaking internals to a client.
objectives:
  - Build an error hierarchy carrying status, code and safe messages
  - Format every error response in exactly one place
  - Distinguish expected failures from bugs, in logs and in output
---

## Why not just respond inline

Because the moment error responses are constructed at call sites, they diverge. One route returns `{ error: 'not found' }`, another `{ message: 'Not found' }`, a third leaks a stack trace in production.

There is a second, subtler reason. Inline responses look like this:

```ts
if (!room) {
  res.status(404).json({ error: 'not found' });
  return; // forget this and execution continues
}
```

Forgetting that `return` is one of the most common Express bugs there is. Throwing removes the possibility.

## The hierarchy

```ts
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ErrorDetail[] | undefined;
  readonly expose: boolean;

  constructor(status: number, code: string, message: string, options?: {...}) {
    super(message, options?.cause === undefined ? undefined : { cause: options.cause });
    this.name = new.target.name;
    this.status = status;
    this.code = code;
    this.expose = status < 500;
  }
}
```

`new.target.name` gives each subclass its own `name` without repeating it. `expose` encodes the security rule: 4xx messages are written for users, 5xx messages are not.

Then the specific ones: `BadRequestError`, `UnauthorizedError`, `NotFoundError`, `ConflictError`, `TooManyRequestsError`.

## One formatter

```ts
if (err instanceof AppError) {
  log.warn('request failed', { code: err.code, status: err.status });
  res
    .status(err.status)
    .json({
      error: { code: err.code, message: err.message, ...(err.details && { details: err.details }) },
    });
  return;
}

log.error('unhandled error', { err });
res
  .status(500)
  .json({ error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } });
```

Two different behaviours:

- **Expected failures** are logged at `warn` with their code, and the message goes to the client. It was written for them.
- **Unexpected errors** are logged in full at `error`, and the client is told nothing. An unexpected error's message may contain a file path, a query, or a secret.

## The four-argument signature is not stylistic

```ts
return (err, req, res, _next) => {
  /* ... */
};
```

Express identifies error middleware **by arity**. Drop `next` because it looks unused and this silently becomes ordinary middleware that never runs on errors. Keep it, and name it `_next` so the linter stays quiet.

## Headers already sent

```ts
if (res.headersSent) {
  req.log.error('error after response started', { err });
  res.end();
  return;
}
```

If a stream fails halfway you cannot produce a clean response. Hand back to Express so it destroys the socket, rather than throwing "Cannot set headers after they are sent" _over_ the original error and losing it.

## Common mistakes

- Constructing error responses at call sites
- Forgetting `return` after `res.json()`
- A three-argument error handler that never runs
- Leaking `err.message` from a 500

## Challenge

Add `RetryableError` with a `retryAfterSeconds` field, make the handler emit a `Retry-After` header, and teach the frontend client to honour it. Then decide which existing errors should become retryable — the answer is fewer than you would think.

## AI prompt

> Design an error taxonomy for a TypeScript HTTP API. I want to distinguish: client input errors, authentication failures, authorisation failures, resource-not-found, conflict/precondition failures, rate limits, upstream dependency failures, and genuine bugs.
>
> For each: the HTTP status, whether the message is safe to expose, whether it should page an on-call engineer, and whether a client should retry. Then show a discriminated-union alternative to a class hierarchy and argue which fits better for a service where most errors cross an async boundary.

## Summary

- Throw typed errors; format them in exactly one place
- 4xx messages are for users; 5xx messages are for logs only
- Error middleware is identified by its four arguments
- Handle `headersSent` or you lose the original error

**Next:** validating input at the boundary.
