---
id: frontend-14
track: frontend
order: 14
title: ICE candidates, trickle and NAT traversal
duration: 30
difficulty: advanced
summary: How two machines behind home routers find a path, what STUN and TURN each do, and why candidates must be buffered.
objectives:
  - Explain STUN, TURN and the three candidate types
  - Trickle candidates instead of waiting for gathering to finish
  - Buffer candidates that arrive before the remote description
  - Understand which calls fail without TURN, and why
---

## The problem

Your laptop's address is `192.168.1.42`. So is the other participant's, probably. Neither is reachable from the internet — both sit behind a router doing NAT.

**ICE** (Interactive Connectivity Establishment) is the protocol for discovering a working path anyway.

## Three kinds of candidate

| Type                       | What it is                                   | Works when        |
| -------------------------- | -------------------------------------------- | ----------------- |
| `host`                     | Your LAN address                             | Same network      |
| `srflx` (server reflexive) | Your public address, discovered via STUN     | Most home routers |
| `relay`                    | A TURN server's address, relaying your media | Everything else   |

```mermaid
graph LR
    A[Peer A] -->|1. host: same LAN?| B[Peer B]
    A -->|2. srflx: STUN-discovered public address| B
    A -->|3. relay: via TURN server| T[TURN]
    T --> B

    style T fill:#f59e0b,color:#000
```

ICE tries them roughly in that order and picks the first pair that works.

## STUN is cheap; TURN is not

A **STUN** server answers one question — "what does my address look like from outside?" — in a single round trip. It is so cheap that Google runs a free public one, which is what this project uses by default.

A **TURN** server _relays all your media_. It costs real bandwidth, and it is the only thing that works when both peers sit behind symmetric NAT.

**Roughly 10–15% of real-world connections need TURN.** Without one, those calls simply fail: both sides show a black tile, `connectionState` goes to `failed`, and nothing in the console says "you needed TURN". That is the single most common reason a WebRTC app "works on my machine" and fails for a fraction of users. Budget for it before launch.

## Trickle ICE

Gathering all candidates can take several seconds. Waiting for it before sending the offer adds that delay to every call.

Instead, send the offer immediately and **trickle** candidates as they are discovered:

```ts
pc.addEventListener('icecandidate', (event) => {
  send({
    type: 'ice-candidate',
    to: peerId,
    candidate: event.candidate
      ? {
          candidate: event.candidate.candidate,
          sdpMid: event.candidate.sdpMid,
          sdpMLineIndex: event.candidate.sdpMLineIndex,
        }
      : { candidate: '', sdpMid: null, sdpMLineIndex: null }, // end-of-candidates
  });
});
```

A `null` candidate means gathering finished. Forward it as an empty candidate string rather than swallowing it — some implementations expect the end-of-candidates signal.

This is also why the protocol schema marks `sdpMid` and `sdpMLineIndex` as **nullable and optional**. That looks like belt and braces; it is not. Different browsers have historically represented those fields as `null` or as absent, and accepting both is what makes cross-browser calls work.

## Buffer early candidates

Trickle creates a race: a candidate can arrive before `setRemoteDescription` has been called. `addIceCandidate` throws in that window.

```ts
if (!entry.pc.remoteDescription) {
  entry.pendingCandidates.push(candidate);
  return;
}
await entry.pc.addIceCandidate(candidate.candidate === '' ? undefined : candidate);
```

Then flush after setting the remote description. Skipping the buffer produces connections that work on localhost — where everything is fast enough to arrive in order — and fail intermittently in production.

## Recovering a failed connection

```ts
pc.addEventListener('connectionstatechange', () => {
  if (pc.connectionState === 'failed') pc.restartIce();
});
```

`restartIce()` re-gathers candidates and looks for a new path. This is what rescues a call when someone walks from wifi onto cellular. Without it the tile goes black and stays black.

## Common mistakes

- Shipping with STUN only, then discovering the 10–15% failure rate from users
- Waiting for gathering to complete before sending the offer
- Not buffering candidates, and getting intermittent failures only in production
- Dropping the end-of-candidates signal

## Challenge

Use `pc.getStats()` to find the **selected candidate pair** and display its type in the UI. Then force a relay-only connection with `iceTransportPolicy: 'relay'` and confirm it fails without a TURN server configured — this is exactly how a symmetric-NAT user experiences your app.

## AI prompt

> Explain ICE end to end: gathering, connectivity checks, nomination, and the difference between ICE-lite and full ICE. Cover the four NAT types and explain precisely why symmetric-to-symmetric requires TURN.
>
> Then help me plan TURN for production: compare self-hosting coturn against managed providers on cost and operational burden; explain time-limited TURN credentials (the HMAC scheme) and why long-lived static credentials are a serious vulnerability; and estimate monthly bandwidth cost for 1,000 daily one-hour two-party calls where 12% require relay.

## Summary

- ICE finds a path through NAT using host, srflx and relay candidates
- STUN is cheap and answers one question; TURN relays media and costs money
- 10–15% of real connections need TURN — plan for it
- Trickle candidates, and buffer any that arrive before the remote description

**Next:** more than two people.
