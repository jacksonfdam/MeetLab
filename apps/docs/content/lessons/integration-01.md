---
id: integration-01
track: integration
order: 1
title: The complete signal flow
duration: 20
difficulty: intermediate
summary: Every message from clicking a link to seeing a face, in order.
objectives:
  - Trace the full sequence across HTTP, WebSocket and WebRTC
  - Know which messages are relayed and which are broadcast
  - Understand where the server stops being involved
---

## Two people joining, end to end

```mermaid
sequenceDiagram
    autonumber
    participant A as Ada (browser)
    participant S as Server
    participant B as Grace (browser)

    Note over A,S: HTTP
    A->>S: POST /api/rooms { displayName }
    S-->>A: 201 { room, participant, accessToken, socketUrl }

    Note over A,S: WebSocket
    A->>S: upgrade /ws?token=...
    S-->>A: welcome { self, peers: [], iceServers }

    Note over B,S: Grace follows the link
    B->>S: GET /api/rooms/abc-defg-hij
    S-->>B: 200 { joinable: true }
    B->>S: POST /api/rooms/abc-defg-hij/join
    S-->>B: 200 { accessToken, socketUrl }
    B->>S: upgrade /ws?token=...
    S-->>B: welcome { peers: [Ada], iceServers }
    S-->>A: peer-joined { peer: Grace }

    Note over A,B: WebRTC — the newcomer offers
    B->>B: new RTCPeerConnection + addTrack
    B->>S: offer { to: Ada }
    S->>A: offer { from: Grace }
    A->>S: answer { to: Grace }
    S->>B: answer { from: Ada }
    B-->>S: ice-candidate { to: Ada } (×N, trickled)
    S-->>A: ice-candidate { from: Grace }
    A-->>S: ice-candidate { to: Grace } (×N)
    S-->>B: ice-candidate { from: Ada }

    Note over A,B: media flows directly — the server is now idle
    A<<->>B: encrypted RTP
```

## The asymmetry that avoids glare

Step 8 is the rule the whole design rests on:

- `welcome` carries the peer list → **the newcomer sends the offers**
- `peer-joined` carries one peer → **incumbents wait**

Without it both sides offer simultaneously and you get glare (frontend-16). The perfect negotiation pattern is the safety net for the cases this asymmetry cannot cover — such as two people starting screen share at once.

## Relayed versus broadcast

| Message                            | Direction                           | Shape                  |
| ---------------------------------- | ----------------------------------- | ---------------------- |
| `offer`, `answer`, `ice-candidate` | client → **one** peer               | relayed, `to` required |
| `chat`, `reaction`                 | client → **everyone incl. sender**  | broadcast              |
| `typing`, `media-state`            | client → **everyone except sender** | broadcast              |
| `welcome`                          | server → one client                 | on connect             |
| `peer-joined`, `peer-left`         | server → everyone else              | on membership change   |

Relayed messages carry `to` and are checked against room membership. Broadcast messages have no `to` — the server decides the recipients, which is what stops a client addressing someone in another room.

## Where the server stops

After the last ICE candidate is exchanged, **the server does nothing for the rest of the call** except relay chat, reactions and presence — a handful of tiny frames per minute.

If you take one thing from this codelab, take that: the expensive part of a video call never touches your infrastructure. That is what makes a peer-to-peer design so cheap to run, and it is exactly what you give up when you move to an SFU.

## Challenge

Add a debug overlay listing every signaling message with its type, direction and timestamp. Join with three tabs and watch the message count grow — you should see it scale roughly with N², which is the mesh cost made visible.

## AI prompt

> Produce a complete sequence diagram for three participants joining a WebRTC mesh one at a time, showing every signaling message and every peer connection created. Include the ICE trickle for each connection.
>
> Then calculate: total signaling messages exchanged, total peer connections, and peak concurrent connections per client, for N = 2, 3, 5 and 8. Show the formulas. Finally, identify which messages could be batched or eliminated without breaking correctness.

## Summary

- HTTP creates and authorises; WebSocket carries the live session; WebRTC carries media
- The newcomer offers; incumbents wait
- Relayed messages carry `to`; broadcast messages do not
- Once negotiation completes, the server is essentially idle

**Next:** what to do when none of that happens.
