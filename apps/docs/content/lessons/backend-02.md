---
id: backend-02
track: backend
order: 2
title: Configuration that cannot be wrong
duration: 20
difficulty: beginner
summary: Validate the environment once at startup and refuse to boot when it is broken.
objectives:
  - Parse and validate process.env with Zod at startup
  - Require in production what can be relaxed in development
  - Understand the Zod 4 default-value change that will catch you out
---

## The rule

**The process must refuse to start if it is misconfigured.**

The alternative — reading `process.env.JWT_SECRET` at the point of use — turns a deployment mistake into a runtime 500 that surfaces an hour later, for one unlucky user, in a code path nobody was watching.

Fail at boot and the bad deploy never becomes the live deploy. Every platform's health check catches it and rolls back.

```ts
const result = envSchema.safeParse(process.env);
if (!result.success) {
  console.error('Invalid environment configuration:\n');
  console.error(z.prettifyError(result.error));
  process.exit(1);
}
```

`console.error`, not the logger — the logger is configured _from_ this value and may not exist yet.

## Strict in production, forgiving locally

```ts
.superRefine((value, ctx) => {
  if (value.NODE_ENV === 'production') {
    if (!value.JWT_SECRET) {
      ctx.addIssue({ code: 'custom', path: ['JWT_SECRET'],
        message: 'JWT_SECRET is required in production. Generate one with: openssl rand -base64 48' });
    }
  }
});
```

In development we mint an ephemeral secret rather than making every student create a `.env` before the server will boot. Restarting invalidates existing tokens, which is exactly right locally — and exactly what you must never ship, which is why production requires a real one.

Note the error message contains the **command to fix it**. An error that tells you what to do is worth ten that tell you what went wrong.

## All-or-nothing groups

```ts
const turnFields = [value.TURN_URL, value.TURN_USERNAME, value.TURN_CREDENTIAL];
const provided = turnFields.filter((f) => f !== undefined).length;
if (provided > 0 && provided < turnFields.length) {
  ctx.addIssue({
    code: 'custom',
    path: ['TURN_URL'],
    message: 'TURN_URL, TURN_USERNAME and TURN_CREDENTIAL must be set together, or not at all.',
  });
}
```

A half-configured TURN server fails in the worst possible way: silently, and only for the ~10% of users behind a symmetric NAT. You will not notice; they will.

## The Zod 4 change that will catch you

```ts
const csvSchema = z
  .string()
  .transform((v) => v.split(','))
  .pipe(z.array(z.string()));

csvSchema.default('a,b'); // ❌ type error in Zod 4
csvSchema.default(['a', 'b']); // ✅
```

In Zod 4 a default applies to the schema's **output** type — it short-circuits the transform rather than feeding it. Zod 3 did the opposite. If you want the old input-side behaviour, `.prefault()` is the v4 spelling.

## Export a shaped object, not raw env

```ts
export const env = {
  nodeEnv: raw.NODE_ENV,
  isProduction: raw.NODE_ENV === 'production',
  port: raw.PORT,
  jwtSecret: resolveJwtSecret(),
  iceServers: buildIceServers(),
} as const;
```

Everything downstream imports `env` and gets a fully typed, fully populated value. `process.env` is read in exactly one file — so there is exactly one place to look when a variable is missing.

## Common mistakes

- Reading `process.env` throughout the codebase
- `PORT` hardcoded — every platform injects it
- Defaults in production that should be hard requirements
- Assuming Zod 3 default semantics

## Challenge

Add `MAX_PARTICIPANTS_PER_ROOM` as an environment variable with a default of 8 and a validated range of 2–16. Then make the frontend read the real limit from the API rather than the shared constant, so raising it does not require a frontend deploy.

## AI prompt

> Design environment configuration for a Node service deployed to Railway, Render and Fly. Show a Zod 4 schema covering: platform-injected variables, secrets that must exist only in production, optional feature-flag groups that are all-or-nothing, and comma-separated lists.
>
> Then explain the tradeoffs of failing fast at boot versus degrading gracefully, specifically for a service behind a load balancer doing rolling deploys — including what a health check should report while the process is refusing to start, and how this interacts with a platform that restarts a crash-looping container.

## Summary

- Validate once at boot and exit on failure — a bad deploy never goes live
- Production requires what development may relax; say so explicitly
- Error messages should contain the fix
- Zod 4 defaults apply to the output type; use `.prefault()` for the old behaviour

**Next:** logs you can actually search.
