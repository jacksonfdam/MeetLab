---
id: backend-11
track: backend
order: 11
title: Security headers, CORS and rate limiting
duration: 25
difficulty: intermediate
summary: A small set of headers for a JSON API, CORS that is not a wildcard, and an honest look at what an in-memory limiter cannot do.
objectives:
  - Set the response headers a JSON API actually needs, and explain each
  - Configure CORS to an explicit allow-list
  - Implement rate limiting and understand its real limitations
---

## Headers, and why each one

Written out rather than pulled from Helmet, because this service returns only JSON and needs a much smaller set than Helmet's HTML-oriented defaults — and because a header you can explain is worth more than one you inherited.

```ts
res.setHeader('x-content-type-options', 'nosniff');
res.setHeader('content-security-policy', "default-src 'none'; frame-ancestors 'none'");
res.setHeader('x-frame-options', 'DENY');
res.setHeader('referrer-policy', 'no-referrer');
res.setHeader('cross-origin-resource-policy', 'same-site');
```

- **`nosniff`** stops a browser second-guessing our `content-type`. Without it, a JSON response containing attacker-chosen text can be sniffed as HTML and executed as stored XSS.
- **`default-src 'none'`** — this API serves no HTML, scripts, styles or images, so the correct policy is "load nothing". It neutralises any response that somehow gets rendered as a document.
- **`referrer-policy: no-referrer`** matters here specifically: **room codes appear in URLs**. Without it, following an external link could leak the meeting code in the `Referer` header.

```ts
if (env.isProduction) {
  res.setHeader('strict-transport-security', 'max-age=31536000; includeSubDomains');
}
```

Production only. HSTS over plain HTTP is ignored, and setting it locally would pin `localhost` to HTTPS in your browser and break every other project you run on it. That is a genuinely annoying afternoon.

## CORS is an allow-list

```ts
cors({
  origin: env.corsOrigins, // explicit list from the environment
  methods: ['GET', 'POST'],
  credentials: false,
  maxAge: 86_400,
});
```

`origin: '*'` is the reflex and it is wrong for anything but a truly public read-only API. Here it would let any page on the internet create rooms against your server.

`credentials: false` because no cookies are used — the access token travels in the response body and then as a WebSocket query parameter. Note the browser forbids `origin: '*'` together with `credentials: true`, which is a useful guardrail.

`maxAge` caches the preflight for a day, removing an `OPTIONS` round trip before every request.

## Rate limiting, honestly

```ts
const sweeper = setInterval(() => {
  const now = Date.now();
  for (const [key, window] of windows) if (window.resetAt <= now) windows.delete(key);
}, options.windowMs);
sweeper.unref();
```

The sweeper is not optional — without it, `windows` grows once per unique IP forever. A rate limiter that leaks memory is a denial-of-service tool pointed at yourself.

Now the limitations, which matter more than the code:

- **In-memory.** Counters are per-process, so two instances behind a load balancer each allow the full quota.
- **Fixed window, not sliding.** A caller can send the full quota at the end of one window and again at the start of the next — twice the nominal rate across the boundary.
- **Keyed on IP.** Everyone behind one corporate NAT shares a bucket.

It is still worth having. The goal is not to stop a determined attacker; it is to stop a runaway script and make casual abuse inconvenient. Real protection belongs at the edge — Cloudflare, or a platform WAF — before traffic reaches Node at all.

Standard headers so a well-behaved client can back off on its own:

```ts
res.setHeader('ratelimit-limit', options.limit);
res.setHeader('ratelimit-remaining', remaining);
res.setHeader('ratelimit-reset', secondsUntilReset);
```

## Common mistakes

- `origin: '*'` on an API that mutates state
- HSTS in development, pinning localhost to HTTPS
- A limiter with no sweeper
- Believing an in-process limiter protects a multi-instance deployment

## Challenge

Implement a sliding-window limiter using a small array of timestamps per key, then measure the memory difference against the fixed-window version at 10,000 unique IPs. Decide whether the added accuracy is worth it for _this_ endpoint.

## AI prompt

> Design rate limiting for an API with an unauthenticated create endpoint and an authenticated WebSocket. Compare fixed window, sliding window log, sliding window counter, token bucket and leaky bucket — on memory per key, burst tolerance, and accuracy at window boundaries.
>
> Then: given a load balancer with no sticky sessions and three Node instances, compare Redis-backed counters, approximate local counters with periodic sync, and pushing the limit to the edge. Cover added latency, failure behaviour when Redis is unavailable, and cost.

## Summary

- A JSON API needs a small, explainable set of headers — `referrer-policy` matters because room codes are in URLs
- CORS is an allow-list from configuration, never a wildcard
- Rate limiters must sweep, or they leak
- An in-process limiter stops scripts, not attackers — say so out loud

**Next:** access tokens.
