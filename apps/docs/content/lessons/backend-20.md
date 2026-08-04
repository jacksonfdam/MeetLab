---
id: backend-20
track: backend
order: 20
title: Scaling — where the mesh stops and the SFU begins
duration: 25
difficulty: advanced
summary: Two limits with different causes, and what actually changes when you move to an SFU.
objectives:
  - Distinguish the client bandwidth limit from the server instance limit
  - Understand what an SFU does and what it costs you
  - Plan the migration path from this architecture
---

## Two different ceilings

They are frequently confused, and they have nothing to do with each other.

### 1. The mesh caps the room at about eight

A client bandwidth problem. Each participant uploads N−1 separately encoded copies of their video. At ~1.5 Mbps each, eight people need ~10.5 Mbps upstream from every participant. Home connections are asymmetric and typically cannot.

**This has nothing to do with your server**, which is idle during the call.

### 2. One server instance caps concurrent rooms

An entirely different problem, and much further away. The signaling server handles a few dozen small JSON messages per call and then goes quiet. A modest instance handles thousands of concurrent meetings.

You will hit limit 1 long before limit 2 — which is why the room cap exists and the server is still a single process.

## What an SFU changes

A **Selective Forwarding Unit** receives one stream from each participant and forwards copies.

```mermaid
graph TB
    subgraph "Mesh — 4 people, 3 uploads each"
        A1((A)) --- B1((B))
        A1 --- C1((C))
        A1 --- D1((D))
        B1 --- C1
        B1 --- D1
        C1 --- D1
    end
    subgraph "SFU — 4 people, 1 upload each"
        A2((A)) --> S[SFU]
        B2((B)) --> S
        C2((C)) --> S
        D2((D)) --> S
        S --> A2
        S --> B2
        S --> C2
        S --> D2
    end
    style S fill:#f59e0b,color:#000
```

|                          | Mesh            | SFU                        |
| ------------------------ | --------------- | -------------------------- |
| Upload per participant   | (N−1) × bitrate | 1 × bitrate                |
| Download per participant | (N−1) × bitrate | (N−1) × bitrate            |
| Client encode cost       | N−1 encoders    | 1 encoder                  |
| Server bandwidth         | zero            | N × (N−1) × bitrate        |
| Server cost              | near zero       | significant, and it scales |
| End-to-end encryption    | by default      | needs Insertable Streams   |
| Practical ceiling        | ~8              | hundreds                   |

The honest summary: **you trade client cost for server cost**. A mesh is free to run and cannot scale. An SFU scales and you pay for every minute.

An SFU also unlocks **simulcast**: each client sends two or three quality layers, and the SFU forwards the appropriate one per receiver — full resolution to whoever is on the main stage, a thumbnail to everyone else. That is how large meetings stay usable, and it is impossible in a mesh.

## What does _not_ change

This is the encouraging part, and the reason building a mesh first is not wasted work.

Every concept from the frontend track is identical: offer, answer, ICE candidates, tracks, transceivers, `replaceTrack`, perfect negotiation. Only the **topology** changes. Instead of N−1 peer connections to N−1 browsers, each client holds **one** peer connection — to the SFU.

Your signaling server largely survives too. It still authenticates, still manages rooms, still tracks presence. What it stops doing is relaying SDP between peers; instead it relays between each peer and the SFU.

## Scaling the signaling server itself

If you did need multiple instances, the problem is precise: **two participants in the same room connecting to different instances cannot reach each other**, because `connections` is a per-process `Map`.

Three approaches:

1. **Sticky sessions by room id** at the load balancer. Simplest. Fails when an instance dies — every room on it drops at once.
2. **Redis pub/sub** for cross-instance relay. Each instance subscribes to the rooms it holds. Adds a hop of latency and a dependency that must be highly available.
3. **A dedicated coordination service.** Most control, most operational burden.

For most products the answer is (1) plus enough instances to make a single failure tolerable.

## Where to start if you migrate

Evaluate **mediasoup** (Node, library-shaped, you build the service around it), **LiveKit** (a full product with a good SDK, self-hostable or managed), or **Janus** (mature, C, plugin-based). LiveKit is usually the fastest path from here.

## Challenge

Instrument the frontend to report each peer connection's outbound bitrate via `getStats()`, aggregate it, and display total upload. Join with four tabs and watch it climb. Then extrapolate to twelve participants and compare with a typical home upload speed — this makes the argument concrete in a way a table cannot.

## AI prompt

> I have a working WebRTC mesh with a Node signaling server, capped at 8 participants. Plan a migration to an SFU.
>
> Compare mediasoup, LiveKit and Janus on: how much of my existing signaling server survives, client-side code changes required, simulcast and SVC support, whether end-to-end encryption remains possible, self-hosting operational burden, and cost at 1,000 concurrent participants.
>
> Then give me a phased migration that keeps the mesh for small rooms and routes larger ones to the SFU, including how the client decides which path to take and what happens if a room crosses the threshold mid-call.

## Summary

- The mesh cap is a _client upload_ limit; the instance cap is a different, more distant problem
- An SFU trades client cost for server cost, and unlocks simulcast
- Every WebRTC concept you learned transfers — only the topology changes
- Scaling signaling means solving cross-instance relay: sticky sessions, Redis, or a coordinator

**Next:** the integration track — connecting the two halves.
