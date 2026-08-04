---
id: integration-03
track: integration
order: 3
title: Deploying the signaling server
duration: 25
difficulty: intermediate
summary: A long-lived WebSocket process cannot run on a serverless function, and TURN is not optional.
objectives:
  - Deploy the backend to Railway or Render
  - Understand why this workload is not serverless
  - Configure TURN for production
---

## Why not Vercel for the backend

This is the most common mistake when deploying this architecture.

Serverless functions are request-scoped: they spin up, handle a request, and are frozen or destroyed. A signaling server needs **long-lived WebSocket connections and in-memory room state that outlives any single request**. Neither survives a function invocation.

So the backend goes to a platform that runs a persistent process — Railway, Render, Fly.io, or a plain VPS. The frontend and docs, which are static files, go to Vercel.

```mermaid
graph LR
    U[Browser] -->|static| V["Vercel<br/>frontend + docs"]
    U -->|"HTTPS + WSS"| R["Railway / Render<br/>signaling server"]
    U <-->|"encrypted media"| U2[Other browser]
    U -.->|"relay, ~12% of calls"| T["TURN<br/>coturn or managed"]
    style V fill:#000,color:#fff
    style R fill:#8b5cf6,color:#fff
    style T fill:#f59e0b,color:#000
```

## Railway

```bash
railway init
railway up
```

Build and start commands:

```bash
# build
pnpm install --frozen-lockfile && pnpm --filter @meetlab/shared build && pnpm --filter @meetlab/backend build

# start
node apps/backend/dist/index.js
```

Environment:

```bash
NODE_ENV=production
JWT_SECRET=<openssl rand -base64 48>
CORS_ORIGINS=https://meetlab.vercel.app
PUBLIC_WS_URL=wss://your-service.up.railway.app/ws
LOG_LEVEL=info
```

Do **not** set `PORT` — the platform injects it, which is why `src/config/env.ts` reads it rather than hardcoding one.

Note `wss://`, not `ws://`. A page served over HTTPS cannot open an insecure WebSocket; the browser blocks it as mixed content.

## Render

`render.yaml`:

```yaml
services:
  - type: web
    name: meetlab-signaling
    runtime: node
    plan: starter
    buildCommand: pnpm install --frozen-lockfile && pnpm --filter @meetlab/shared build && pnpm --filter @meetlab/backend build
    startCommand: node apps/backend/dist/index.js
    healthCheckPath: /api/health
    envVars:
      - key: NODE_ENV
        value: production
      - key: JWT_SECRET
        generateValue: true
      - key: CORS_ORIGINS
        sync: false
      - key: PUBLIC_WS_URL
        sync: false
```

`healthCheckPath` is why backend-10 exists. `generateValue: true` has Render mint the secret so it never passes through your machine.

**Warning about free tiers:** they sleep after inactivity. A sleeping signaling server means the first person to join waits ~30 seconds and probably gives up. Fine for a demo, not for anything real.

## TURN is not optional

Without TURN, **10–15% of your users cannot connect**, and nothing in your logs will say so.

Managed options — Twilio Network Traversal, Cloudflare Calls, Metered — are the fastest path. Self-hosting coturn is cheaper at volume:

```bash
# /etc/turnserver.conf
listening-port=3478
tls-listening-port=5349
realm=turn.example.com
use-auth-secret
static-auth-secret=<a long random string>
```

`use-auth-secret` enables time-limited credentials: the username is an expiry timestamp and the password is an HMAC of it. Static credentials in a frontend bundle are a public relay for anyone who views source — a genuinely expensive mistake.

Generate them server-side and deliver them in the `welcome` frame, which is exactly why `iceServers` is sent at runtime rather than compiled into the client.

## Verify the deployment

```bash
curl https://your-service.up.railway.app/api/health
# {"status":"ok","uptimeSeconds":42,...}

curl -i -N -H "Connection: Upgrade" -H "Upgrade: websocket" \
     -H "Sec-WebSocket-Version: 13" -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" \
     https://your-service.up.railway.app/ws
# HTTP/1.1 401 Unauthorized  ← correct: no token
```

A 401 there is a **success**: the upgrade path is reachable and authentication is working. A 404 means the route is wrong; a 502 means the process is not running.

## Common mistakes

- Deploying to a serverless platform
- `ws://` from an HTTPS page
- Hardcoding `PORT`
- Shipping without TURN and losing a tenth of your users silently
- Static TURN credentials in the client bundle

## Challenge

Deploy the backend, then run the frontend locally against it by setting `VITE_API_URL` to the deployed URL. You will need to add `http://localhost:5173` to `CORS_ORIGINS`. This split setup is the fastest way to debug production signaling.

## AI prompt

> Compare Railway, Render, Fly.io and a plain VPS for hosting a Node WebSocket server with in-memory state: cold starts, WebSocket connection limits, how each handles zero-downtime deploys with long-lived connections, egress pricing, and regional deployment.
>
> Then: what happens to an in-progress WebRTC call when the signaling server restarts during a rolling deploy? Distinguish calls still negotiating from calls with established media, and describe what the client should do in each case.

## Summary

- WebSockets and in-memory state rule out serverless — use a persistent process
- `wss://` from an HTTPS page, always
- Health check path exists for the platform to poll
- TURN with time-limited credentials, delivered at runtime

**Next:** deploying the frontend and the docs.
