---
id: backend-00
track: backend
order: 0
title: What a signaling server is for
duration: 15
difficulty: beginner
summary: The server never sees a frame of video. Understanding why shapes every decision that follows.
objectives:
  - Explain what the signaling server does and, more importantly, what it does not
  - Set up the backend workspace package
  - Understand why one port serves both HTTP and WebSocket
---

## The one-sentence job description

**The signaling server is a trusted introducer.**

Two browsers cannot find each other. Both sit behind NAT with private addresses. Something reachable by both has to pass messages between them until they have exchanged enough information to connect directly.

That is all this server does. Once negotiation completes, **media flows peer to peer and this process is idle for the rest of the call**.

```mermaid
graph TB
    subgraph "Signaling — via the server"
        A1[Browser A] -->|SDP offer| S[Signaling server]
        S -->|SDP offer| B1[Browser B]
        B1 -->|SDP answer| S
        S -->|SDP answer| A1
    end
    subgraph "Media — never touches the server"
        A2[Browser A] <-->|encrypted RTP| B2[Browser B]
    end
    style S fill:#4c8dff,color:#fff
```

## What follows from that

The consequences are worth stating explicitly, because they justify choices in every later lesson:

- **The server is not on the hot path.** It handles a few dozen small JSON messages per call. A single modest instance handles a great many concurrent meetings.
- **It cannot see call content.** Media is encrypted end to end by WebRTC (DTLS-SRTP) and never routed here. Not a feature we built — a property of the topology.
- **State is small and ephemeral.** Who is in which room. It fits comfortably in memory, which is why lesson 07 uses a `Map` and lesson 20 explains exactly when that stops being true.

## Two protocols, one port

```mermaid
graph LR
    C[Client] -->|POST /api/rooms| H["HTTP<br/>create · look up · get a token"]
    C -->|"WS /ws?token=..."| W["WebSocket<br/>offer · answer · ICE · chat"]
    H --- P[One Node process, one port]
    W --- P
```

HTTP suits one-shot request/response with no ongoing state: creating a room is cacheable, linkable and `curl`-able. A socket would mean opening a connection before you even know the room exists.

WebSocket suits everything time-sensitive and bidirectional. The server must **push** — "someone joined", "here is an offer for you" — and polling for that would be both slow and wasteful.

Sharing one port is not merely convenient: most hosting platforms give a service exactly one, so it is frequently the only option.

## The package

```json
{
  "name": "@meetlab/backend",
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsc --build tsconfig.build.json",
    "start": "node dist/index.js"
  }
}
```

`tsx watch` runs TypeScript directly with fast restarts in development; production runs plain compiled JavaScript on Node. No transpiler in the production runtime.

Note the tsconfig deliberately omits `lib.dom`. If a `window` reference ever compiles in this package, something has gone badly wrong.

## Challenge

Before writing any code, sketch the messages needed for two people to connect. You need at least: "I have arrived", "here is who is already here", "here is an offer for a specific person", "here is an answer", "here is a network candidate", and "someone left". Compare your list against `packages/shared/src/protocol.ts` afterwards.

## AI prompt

> Explain the role of a WebRTC signaling server. Cover why the spec deliberately leaves signaling undefined, what information must be exchanged before a peer connection can establish, and what the server can and cannot observe about a call.
>
> Then compare four transports for signaling — WebSocket, HTTP long-polling, Server-Sent Events plus POST, and WebTransport — on latency, bidirectionality, reconnection behaviour, proxy and corporate-firewall traversal, and server resource cost per idle connection. Recommend one for a product where 30% of users are on corporate networks, and say what you would do about the rest.

## Summary

- The server introduces peers and then gets out of the way
- Media is peer-to-peer and encrypted; the server never sees it
- HTTP for one-shot operations, WebSocket for the live session, one port for both
- State is small, ephemeral, and fits in memory — until lesson 20

**Next:** Express 5, and what changed.
