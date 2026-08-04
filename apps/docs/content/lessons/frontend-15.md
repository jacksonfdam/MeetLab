---
id: frontend-15
track: frontend
order: 15
title: The mesh — more than two people
duration: 25
difficulty: advanced
summary: N-1 connections each, the upload maths that caps the room at eight, and who calls whom.
objectives:
  - Manage a map of peer connections and tear each one down correctly
  - Calculate the bandwidth cost of a mesh and derive the participant cap
  - Understand the join asymmetry that prevents simultaneous offers
---

## The topology

In a full mesh every participant holds a direct connection to every other:

```mermaid
graph TD
    A((Ada)) --- B((Grace))
    A --- C((Alan))
    A --- D((Edsger))
    B --- C
    B --- D
    C --- D
```

Four people, six connections. In general N(N−1)/2 for the room, and **N−1 for each participant**.

## The maths that sets the cap

Each connection carries a **separately encoded copy** of your video upstream. Upload is the binding constraint, and home connections are asymmetric — far less upload than download.

At roughly 1.5 Mbps per stream:

| Participants | Upload required per person |
| ------------ | -------------------------- |
| 2            | 1.5 Mbps                   |
| 4            | 4.5 Mbps                   |
| 6            | 7.5 Mbps                   |
| 8            | 10.5 Mbps                  |
| 12           | 16.5 Mbps                  |

A typical home connection manages the first few rows and not the last. CPU matters too: encoding N−1 streams in parallel will heat a laptop noticeably by six participants.

That is the entire justification for:

```ts
export const MAX_PARTICIPANTS_PER_ROOM = 8;
```

A number with a reason behind it, not a guess. Beyond that you need an **SFU** — a server that receives one stream per person and forwards it, turning N−1 uploads into 1. See backend-20.

## Who calls whom

The rule comes from the server's messages:

- **`welcome`** carries the list of peers already present → the newcomer sends the offers.
- **`peer-joined`** tells incumbents someone arrived → they _wait_.

```ts
case 'welcome':
  for (const peer of message.peers) mesh.connect(peer.id);
  return;

case 'peer-joined':
  state.addPeer(message.peer);   // deliberately no mesh.connect
  return;
```

Without that asymmetry both sides offer simultaneously and you get **glare** — the subject of the next lesson.

## Tear down properly

```ts
function disconnect(peerId: string) {
  const entry = peersRef.current.get(peerId);
  if (!entry) return;

  entry.pc.onconnectionstatechange = null;
  entry.pc.ontrack = null;
  entry.pc.onicecandidate = null;
  entry.pc.onnegotiationneeded = null;
  entry.pc.close();

  peersRef.current.delete(peerId);
}
```

Detaching handlers **before** closing matters: a `connectionstatechange` firing during teardown would push a `failed` quality indicator for a peer that simply left, so the UI shows a connection error for a normal departure.

## Common mistakes

- Keeping connections in React state instead of a ref
- Not closing connections on unmount, leaking encoders for the tab's lifetime
- Both sides calling `connect()` on join
- Assuming a mesh scales — it does not, and the cap is the honest answer

## Challenge

Add a per-peer stats panel using `pc.getStats()`: show round-trip time, packets lost and bitrate for each connection. Then join with four browser tabs and watch your upload bandwidth climb. Seeing the numbers move is what makes the SFU argument concrete.

## AI prompt

> Compare three WebRTC topologies — full mesh, SFU and MCU — across: upstream bandwidth per participant, downstream bandwidth, client CPU, server CPU, server bandwidth cost, end-to-end encryption support, and the maximum realistic participant count.
>
> Then: at what participant count does an SFU become cheaper _in total_ than a mesh, once you include server hosting? Show the arithmetic with concrete assumptions, and name the open-source SFUs worth evaluating in 2026 with a sentence on where each fits.

## Summary

- A mesh is N−1 connections per participant, each with its own encoded upload
- The upload maths caps the room at about eight
- The newcomer offers; incumbents wait — that asymmetry avoids glare
- Detach handlers before closing, or departures look like failures

**Next:** what happens when both sides negotiate at once anyway.
