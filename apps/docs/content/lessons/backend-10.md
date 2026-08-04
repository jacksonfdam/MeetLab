---
id: backend-10
track: backend
order: 10
title: Health checks that are worth having
duration: 10
difficulty: beginner
summary: Cheap, uncached, and honest about what it actually proves.
objectives:
  - Implement a health endpoint every platform can poll
  - Understand why it must not be cached
  - Know the difference between liveness and readiness
---

## Two properties

Every platform that runs this — Railway, Render, Fly, Kubernetes — polls an endpoint to decide whether the instance should receive traffic.

**It must be cheap.** Called every few seconds, forever. No I/O, no external service. A health check that queries the database turns a slow database into a total outage, because every instance is marked unhealthy at once.

**It must not be cached.**

```ts
res.setHeader('cache-control', 'no-store');
```

A cached `200` from a dead process is worse than no health check at all. A CDN or proxy will happily serve one.

## The payload

```ts
const body: HealthResponse = {
  status: 'ok',
  uptimeSeconds: Math.floor((Date.now() - bootedAt) / 1000),
  rooms,
  participants,
  version,
};
```

`uptimeSeconds` reveals a crash-looping container at a glance. `version` confirms which build is actually live — invaluable during a rollout when you are asking "did my fix deploy?".

The room and participant counts make this a poor man's metrics scrape while the app is small enough not to warrant Prometheus.

## Liveness versus readiness

Worth knowing even though we expose one endpoint:

- **Liveness** — "is this process alive?" A failure means restart it.
- **Readiness** — "should it receive traffic _right now_?" A failure means route around it; do not restart.

They differ during startup and during shutdown. A process draining connections after SIGTERM is alive but not ready — restarting it would abort the drain.

For a stateless signaling server with no external dependencies, one endpoint is honest. Add the split when you add a dependency that can be down while the process is fine.

## What this does not prove

It proves the event loop is turning and Express is routing. It does **not** prove WebSocket upgrades work, that TURN credentials are valid, or that a peer connection can actually establish. Do not let a green check convince you the product works — that is what the end-to-end tests in backend-19 are for.

## Challenge

Add `/api/health/ready` returning 503 while shutting down. Then verify with a load balancer (or a script polling both) that traffic stops arriving before the process exits, and that in-flight requests still complete.

## AI prompt

> Explain the difference between liveness, readiness and startup probes in Kubernetes, and map each onto what Railway, Render and Fly.io actually support.
>
> Then design health checks for a WebSocket signaling server. What should readiness report while draining after SIGTERM? Should the check verify the WebSocket upgrade path, and if so how without leaving connections open? What are the failure modes of a check that is too thorough?

## Summary

- Cheap and uncached, or it does more harm than good
- Include uptime and version — both answer real operational questions
- Liveness restarts; readiness routes around
- A green check proves less than it appears to

**Next:** security headers, CORS and rate limiting.
