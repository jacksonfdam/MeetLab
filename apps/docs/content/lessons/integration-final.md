---
id: integration-final
track: integration
order: 5
title: Production concerns and where to go next
duration: 25
difficulty: advanced
summary: What is genuinely missing before this is a product, and the extensions worth building next.
objectives:
  - Assess honestly what this codebase does and does not handle
  - Understand the security properties you get for free and the ones you do not
  - Choose a next feature with a clear idea of its difficulty
---

## What you have built

A working peer-to-peer video meeting application: rooms, camera and microphone control, screen sharing, chat, reactions, typing indicators, a participant list, connection status, reconnection, dark mode, and a responsive interface — with no video SDK anywhere.

More importantly, you can explain **why** each piece is the way it is.

## What is genuinely missing

Being honest about this is more useful than a feature list.

**Persistence.** Everything is in memory. A restart ends every meeting. Fine for a demo; unacceptable if a meeting must survive a deploy.

**Horizontal scale.** One instance. Two participants on different instances cannot reach each other (backend-07, backend-20).

**Recording.** Requires either client-side `MediaRecorder` — which only records what that client receives — or a server-side participant, which means an SFU.

**Moderation.** No mute-others, no remove-participant, no lock-room. The host flag exists and grants nothing.

**Abuse handling.** Room codes are unguessable but anyone with a link can join. No waiting room, no knock-to-enter.

**Observability.** Structured logs and a health endpoint. No metrics, no tracing, no alerting.

**Compliance.** No data retention policy, no audit log, no region pinning. If you need any of that, decide before you have users.

## Security you get for free, and what you do not

**Free, from the architecture:**

- Media is encrypted end to end with DTLS-SRTP. Not a feature we implemented — a property of WebRTC.
- The server cannot see call content, because media never routes through it.
- Room codes have ~1.7 × 10¹³ possibilities and are generated with a CSPRNG.

**Not free — you must have handled these, and we did:**

- Origin checking on the WebSocket upgrade (browsers do not apply same-origin policy to WebSockets)
- Pinned JWT algorithm (`alg: none` and algorithm confusion)
- Room-scoped tokens and a membership check on every relay
- Bounded payloads everywhere, and a fixed reaction palette
- Rate limiting on the unauthenticated endpoint

**Still open:**

- No revocation before token expiry (backend-12)
- In-process rate limiting does not survive multiple instances
- No protection against a participant who is _legitimately_ in the room behaving badly

## Where to go next

Ordered by difficulty.

| Feature              | Difficulty | The interesting part                                         |
| -------------------- | ---------- | ------------------------------------------------------------ |
| Raise hand           | Easy       | One protocol message end to end — a good first change        |
| Waiting room / knock | Medium     | Host approval flow, and a new socket state                   |
| Background blur      | Medium     | `MediaStreamTrackProcessor` + WebGL, or MediaPipe            |
| Noise suppression    | Medium     | Beyond the browser's built-in: RNNoise via WASM              |
| Recording            | Medium     | `MediaRecorder` on a canvas composite, then upload           |
| File sharing         | Medium     | `RTCDataChannel` — the same peer connection, no media        |
| Live captions        | Hard       | Web Speech API, or Whisper in a worker                       |
| Persistence + scale  | Hard       | Redis, and everything in backend-07                          |
| SFU migration        | Hard       | LiveKit or mediasoup — see backend-20                        |
| AI meeting summaries | Hard       | Captions plus an LLM; consent is the hard part, not the code |

The most instructive next step is **raise hand**, precisely because it is small: it touches the shared protocol, the server switch, the store, the UI and the tests, and the compiler walks you to each one. It is the whole architecture in miniature.

## A closing thought on the mesh

It is tempting to see the eight-participant cap as a limitation to fix. It is better understood as a **deliberate position on a tradeoff**: zero server cost, end-to-end encryption by default, and no media infrastructure to operate — in exchange for a small room.

Plenty of real products want exactly that. Knowing precisely where it stops, and why, is worth more than reflexively reaching for an SFU.

## Challenge

Implement raise-hand end to end: add the message to `packages/shared`, handle it in the server's switch, add it to the meeting store, render it on the tile and in the participant list, and write a test. Follow the compile errors — they will take you to every place that needs work. That experience is the point of the shared-protocol design.

## AI prompt

> Review this WebRTC meeting application for production readiness. It is a peer-to-peer mesh capped at 8, with a Node signaling server holding in-memory room state, JWT room-scoped tokens, and no persistence.
>
> Produce a prioritised list of gaps across: security, reliability, observability, data protection and abuse prevention. For each, give the risk, the likelihood it bites before 1,000 users, and the rough effort to close it. Then tell me which three I should fix first if I intend to launch publicly in a month, and which are safe to defer.

## Summary

- You built a complete video app and can explain every decision in it
- End-to-end encryption and a blind server come from the topology, not from code you wrote
- The real gaps are persistence, scale, moderation and observability
- The mesh cap is a position on a tradeoff, not a defect

**You have finished the codelab.** Go build something.
