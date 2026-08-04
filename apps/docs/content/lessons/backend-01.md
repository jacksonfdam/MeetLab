---
id: backend-01
track: backend
order: 1
title: Express 5 and middleware order as behaviour
duration: 20
difficulty: beginner
summary: The async error handling change that removes a whole bug class, and why the order of app.use calls is logic.
objectives:
  - Understand what Express 5 changed and why it matters
  - Build the app as a factory rather than a module-level singleton
  - Order middleware deliberately, knowing what each position means
---

## The change that matters

In Express 4, a rejected promise inside an async route handler was **not** caught. The request hung until it timed out. You needed a wrapper on every single route:

```ts
// Express 4 — required boilerplate
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
app.get(
  '/rooms/:id',
  asyncHandler(async (req, res) => {
    /* ... */
  }),
);
```

Express 5 forwards rejections to error middleware automatically. That is why no route in this codebase wraps itself in try/catch or a helper — `throw` is enough:

```ts
router.get(
  '/:roomId',
  withParams(roomParamsSchema, (params, _req, res) => {
    res.json(rooms.lookupRoom(params.roomId)); // throws NotFoundError; the handler catches it
  }),
);
```

Other Express 5 changes worth knowing: path patterns no longer accept a bare `*` (use `/*splat`), and `req.query` is a getter you cannot assign to.

## A factory, not a singleton

```ts
export function createApp(deps: AppDependencies): Express {
  const app = express();
  // ...
  return app;
}
```

`const app = express()` at module scope means every test shares one app over one store, and state leaks between cases. A factory can be called any number of times with different dependencies, so each test gets a clean app.

## Middleware order is logic

It reads top to bottom, and moving one line changes what the server does:

```ts
app.use(securityHeaders());      // before anything can respond, including errors
app.use(cors(...));              // must precede routes, or preflight requests 404
app.use(express.json(...));      // must precede routes, or req.body is undefined
app.use(requestContext());       // before routes, so handlers have req.log
app.use('/api/rooms', router);
app.use(notFoundHandler());      // after all routes, or it swallows everything
app.use(errorHandler());         // last, always
```

Two classics: put `notFoundHandler` before your routes and every request 404s; put `express.json()` after them and `req.body` is `undefined` with no error to explain why.

## Two small hardening steps

```ts
if (env.isProduction) app.set('trust proxy', 1);
app.disable('x-powered-by');
```

Behind Railway or Render the client address arrives in `x-forwarded-for`. Without `trust proxy`, `req.ip` is the proxy's address and the rate limiter treats the entire internet as one caller.

`1` — trust exactly one hop — rather than `true`. Trusting every hop lets a client spoof `x-forwarded-for` and evade the limiter entirely.

`x-powered-by` tells an attacker which server and version to look up exploits for. There is no reason to send it.

```ts
app.use(express.json({ limit: '16kb' }));
```

The largest legitimate request here is a display name. The 100 KB default is an invitation to make the server parse megabytes of JSON on an unauthenticated endpoint.

## Common mistakes

- Still wrapping handlers in `asyncHandler` out of Express 4 habit
- A module-level `app` that tests must share
- `notFoundHandler` registered before the routes
- `trust proxy: true` instead of a hop count

## Challenge

Write a test that starts the app, sends a request to a route that throws asynchronously, and asserts a 500 with the standard error shape. Then deliberately move `errorHandler()` above the routes and watch the test fail — that failure teaches the ordering rule better than reading it.

## AI prompt

> List the breaking changes from Express 4 to Express 5 that affect a JSON API: async error handling, path-to-regexp syntax, `req.query` immutability, removed methods, and changed defaults. For each, show the v4 code and the v5 equivalent.
>
> Then: I have a v4 app with `express-async-errors` and a custom `asyncHandler`. What can I delete after upgrading, and what looks safe to delete but is not? Include how the change interacts with a handler that calls `next(err)` explicitly _and_ throws.

## Summary

- Express 5 catches async rejections — delete the wrapper
- A factory keeps tests isolated
- Middleware order is behaviour: security, cors, body, context, routes, 404, errors
- `trust proxy: 1`, not `true`

**Next:** configuration that fails at boot instead of at 3am.
