---
id: integration-02
track: integration
order: 2
title: Debugging WebRTC when nothing appears
duration: 30
difficulty: advanced
summary: A decision tree for the black tile, and the tools that actually tell you something.
objectives:
  - Diagnose a failed connection systematically rather than by guessing
  - Use chrome://webrtc-internals and getStats effectively
  - Recognise the handful of causes that produce no error at all
---

## Why this is hard

Most WebRTC failures produce **no error**. The tile is black, `connectionState` is `connecting` or `failed`, and the console is empty. Work simply never started, or started and found no path.

So debug by elimination, in this order.

## The decision tree

```mermaid
graph TD
    A[Black tile] --> B{Local preview works?}
    B -->|No| C[getUserMedia problem<br/>→ frontend-09]
    B -->|Yes| D{Socket open?}
    D -->|No| E[Check token, CORS,<br/>PUBLIC_WS_URL → integration-00]
    D -->|Yes| F{welcome received?}
    F -->|No| G[Auth or room problem<br/>→ backend-13]
    F -->|Yes| H{Any offer sent?}
    H -->|No| I[No tracks on the connection<br/>→ integration-00 ordering bug]
    H -->|Yes| J{Answer received?}
    J -->|No| K[Relay problem: wrong 'to',<br/>or peer in another room]
    J -->|Yes| L{ICE candidates flowing?}
    L -->|No| M[Trickle broken, or<br/>candidates not buffered]
    L -->|Yes| N{connectionState?}
    N -->|failed| O[NAT traversal — you need TURN]
    N -->|connected| P[Media problem:<br/>srcObject, autoplay, track.enabled]

    style I fill:#f59e0b,color:#000
    style O fill:#ef4444,color:#fff
```

Two boxes are highlighted because they account for most real failures.

## The two most common causes

### No offer was ever sent

If `negotiationneeded` never fired, the peer connection has no tracks and no transceivers. Almost always the media-before-socket ordering bug from integration-00.

Confirm in one line:

```ts
pc.addEventListener('negotiationneeded', () => console.log('negotiation needed', peerId));
```

Silence is your answer.

### You need TURN

`connectionState` goes `connecting` → `failed` after ~15–30 seconds of ICE checks. Both peers are behind symmetric NAT and no direct path exists.

**Roughly 10–15% of real-world connections need TURN.** If it works on your laptop and fails for a colleague at a different office, this is why. Nothing in the console will tell you.

Prove it deliberately:

```ts
new RTCPeerConnection({ iceServers, iceTransportPolicy: 'relay' });
```

That forces relay only. If it fails with no TURN configured, you have reproduced exactly what those users experience.

## `chrome://webrtc-internals`

The most useful WebRTC tool that exists, and largely unknown. Open it in a second tab _before_ starting the call.

Look for:

- **`ICE connection state`** — the transition sequence. `checking → failed` means no path was found.
- **The candidate pair table** — which pair was nominated, and its type. `relay` means TURN is doing the work.
- **`inbound-rtp` / `outbound-rtp` graphs** — bytes actually moving. Flat lines with a connected state means media is being sent but not rendered, which points at `srcObject` or `track.enabled`, not at the network.

## `getStats()` in code

```ts
const stats = await pc.getStats();
stats.forEach((report) => {
  if (report.type === 'candidate-pair' && report.state === 'succeeded') {
    console.log('selected pair', report.localCandidateId, report.remoteCandidateId);
  }
  if (report.type === 'inbound-rtp' && report.kind === 'video') {
    console.log('frames decoded', report.framesDecoded, 'packets lost', report.packetsLost);
  }
});
```

`framesDecoded` climbing with a black tile means the problem is rendering, not networking. That single check separates two entirely different investigations.

## Symptom table

| Symptom                                    | Likely cause                                                  |
| ------------------------------------------ | ------------------------------------------------------------- |
| Local preview black                        | Permission denied, or `srcObject` set as a JSX prop           |
| Local preview fine, remote black, no offer | No tracks — the ordering bug                                  |
| Offer sent, no answer                      | Relay refused: wrong `to`, or peer in another room            |
| Both descriptions set, `failed`            | NAT traversal — needs TURN                                    |
| `connected`, frames decoding, still black  | `srcObject` not attached, or `autoPlay`/`playsInline` missing |
| Works locally, fails between networks      | TURN, again                                                   |
| Audio but no video                         | Camera track disabled, or the video transceiver is `recvonly` |
| Works with 2, breaks with 4                | Upload saturation — check `getStats` bitrate                  |

## Challenge

Deliberately reproduce four failures and note the exact symptom of each: block camera permission; point `VITE_API_URL` at a dead port; force `iceTransportPolicy: 'relay'` with no TURN; comment out the `srcObject` assignment. Recognising them by sight is the skill.

## AI prompt

> I have a WebRTC connection where `connectionState` reaches `connected` but no video renders. Give me a systematic diagnostic procedure using `getStats()`.
>
> Specify which report types and fields to inspect (`inbound-rtp`, `track`, `candidate-pair`, `transport`), what values indicate media arriving but not rendering versus not arriving at all, and how to distinguish a decoder problem from a rendering problem. Then give me a `getStats()`-based health check I could ship to production to detect this class of failure automatically.

## Summary

- Debug by elimination; most failures are silent
- No offer sent means no tracks — usually the ordering bug
- `failed` after ICE checks means you need TURN, and 10–15% of users do
- `chrome://webrtc-internals` and `framesDecoded` separate network from rendering

**Next:** deploying the backend.
