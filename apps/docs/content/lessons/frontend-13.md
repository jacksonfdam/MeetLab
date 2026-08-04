---
id: frontend-13
track: frontend
order: 13
title: RTCPeerConnection — your first offer and answer
duration: 35
difficulty: advanced
summary: What SDP actually is, why the modern setLocalDescription takes no argument, and the ordering rule that makes or breaks the connection.
objectives:
  - Create a peer connection and exchange an offer and answer
  - Understand what an SDP blob contains and what it is negotiating
  - Attach local tracks and receive remote ones correctly
  - Know why negotiationneeded fires and when it does not
---

## What WebRTC does and does not give you

WebRTC specifies how two browsers exchange **media**. It says nothing whatsoever about how they find each other or exchange the metadata needed to start. That introduction is your job — it is the signaling server from the backend track.

The metadata is an **SDP** (Session Description Protocol) blob: a plain-text description of what codecs you support, what tracks you intend to send, your ICE credentials, and your DTLS fingerprint.

```text
v=0
o=- 4611731400430051336 2 IN IP4 127.0.0.1
m=audio 9 UDP/TLS/RTP/SAVPF 111 103 104
a=rtpmap:111 opus/48000/2
m=video 9 UDP/TLS/RTP/SAVPF 96 97 98
a=rtpmap:96 VP8/90000
```

You will almost never write or parse SDP by hand. What matters is knowing it is an **offer/answer negotiation**: "here is everything I can do" → "here is the subset I agree to".

## The handshake

```mermaid
sequenceDiagram
    participant A as Peer A
    participant S as Signaling server
    participant B as Peer B

    A->>A: new RTCPeerConnection(iceServers)
    A->>A: addTrack(camera, mic)
    Note over A: fires negotiationneeded
    A->>A: setLocalDescription()  ← creates the offer
    A->>S: { type: "offer", to: B, description }
    S->>B: { type: "offer", from: A, description }
    B->>B: setRemoteDescription(offer)
    B->>B: setLocalDescription()  ← creates the answer
    B->>S: { type: "answer", to: A, description }
    S->>A: { type: "answer", from: B, description }
    A->>A: setRemoteDescription(answer)
    Note over A,B: media flows directly, server is now idle
```

The last line is the point of the whole exercise. Once negotiation completes, **the server sees no media at all**.

## Creating the connection

```ts
const pc = new RTCPeerConnection({
  iceServers,
  iceCandidatePoolSize: 4,
  bundlePolicy: 'max-bundle',
});
```

`iceCandidatePoolSize` pre-gathers a few candidates before they are needed, shaving a noticeable slice off time-to-first-frame. `bundlePolicy: 'max-bundle'` puts audio and video on one transport, which means one ICE negotiation instead of two.

## `setLocalDescription()` with no argument

The old way:

```ts
const offer = await pc.createOffer();
await pc.setLocalDescription(offer); // two steps, state can change between them
```

The modern way:

```ts
await pc.setLocalDescription(); // creates the right description and applies it atomically
```

The browser inspects the current signaling state and produces an offer or an answer as appropriate. It removes a real race and it is what makes perfect negotiation (next lesson) tractable.

## Tracks in, tracks out

```ts
for (const track of localStream.getTracks()) {
  const sender = pc.addTrack(track, localStream);
  if (track.kind === 'video') entry.videoSender = sender;
}
```

Keep the returned `RTCRtpSender` — you need it for `replaceTrack` when screen sharing starts.

Receiving:

```ts
pc.addEventListener('track', (event) => {
  const [stream] = event.streams;
  if (stream) onRemoteStream(peerId, stream);
});
```

Use `event.streams[0]`, **not** a stream you build from `event.track`. The browser groups tracks that belong together — the remote peer's audio and video arrive as one `MediaStream` — so a single `srcObject` assignment gets both and keeps them synchronised. Assembling your own stream per track is a classic route to audio that drifts out of sync with video.

## `negotiationneeded` — and the trap

Adding a track fires `negotiationneeded`, which is where the offer is created. There is no separate "make an offer" step.

**The trap:** a peer connection with _no_ tracks and _no_ transceivers has nothing to describe, so `negotiationneeded` never fires, no offer is ever sent, and the participant silently fails to connect to anyone. No error appears anywhere.

This bites in two situations: a user who denied camera access, and — much more commonly — **the socket connecting before `getUserMedia` resolves**. The second is a real bug this project hit: `welcome` arrived carrying the peer list while `localStream` was still `null`, so every connection was built empty.

Two fixes, both needed:

```ts
// 1. Do not open the socket until media has settled.
const mediaSettled = status === 'ready' || status === 'denied' || status === 'unavailable';

// 2. If there is genuinely no camera, declare what you want to receive.
pc.addTransceiver('audio', { direction: 'recvonly' });
pc.addTransceiver('video', { direction: 'recvonly' });
```

## Common mistakes

- Building a stream from `event.track` instead of using `event.streams[0]`
- Calling `createOffer` + `setLocalDescription` separately
- Creating peer connections before the local stream exists
- Discarding the `RTCRtpSender` returned by `addTrack`

## Challenge

Log the SDP offer to the console and read it. Find the `m=` lines, the codec list, and the `a=fingerprint` line. Then set `bundlePolicy: 'balanced'` instead of `'max-bundle'` and diff the two offers — you should be able to explain every line that changed.

## AI prompt

> Walk me through an SDP offer from `RTCPeerConnection.createOffer()` line by line for a connection with one audio and one video track. Explain `v=`, `o=`, `m=`, `a=rtpmap`, `a=fmtp`, `a=ice-ufrag`, `a=fingerprint`, `a=setup`, `a=mid`, `a=msid` and `a=rtcp-mux`.
>
> Then explain what changes in the _answer_, how codec negotiation actually resolves, and what `a=setup:actpass` versus `a=setup:active` determines about who initiates DTLS. Finally: which lines would differ between `bundlePolicy: 'max-bundle'` and `'balanced'`, and what is the practical consequence?

## Summary

- WebRTC handles media; you handle the introduction
- SDP is an offer/answer negotiation of capabilities
- `setLocalDescription()` with no argument is atomic and race-free
- `event.streams[0]` keeps audio and video synchronised
- No tracks and no transceivers means no `negotiationneeded`, and silent failure

**Next:** ICE, and how two machines behind routers find each other.
