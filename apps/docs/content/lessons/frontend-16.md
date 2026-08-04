---
id: frontend-16
track: frontend
order: 16
title: Perfect negotiation and glare
duration: 30
difficulty: advanced
summary: The deadlock that happens when two peers renegotiate simultaneously, and the W3C pattern that resolves it.
objectives:
  - Understand glare and why it wedges a connection permanently
  - Implement the polite/impolite peer pattern
  - Handle rollback correctly and know which errors to ignore
---

## The failure

The first connection is not the hard part. The hard part is **renegotiation** — which happens whenever tracks change, and therefore whenever someone starts screen sharing.

If two peers renegotiate at the same instant:

1. A calls `setLocalDescription()` → signaling state `have-local-offer`
2. B does the same → also `have-local-offer`
3. A receives B's offer while holding its own
4. B receives A's offer while holding its own
5. Both are stuck. Neither can apply an offer from `have-local-offer`.

Nothing recovers. The connection is wedged for the rest of the call. This is **glare**.

## The pattern

The W3C's _perfect negotiation_ makes the two roles asymmetric. One peer is **polite**, one is **impolite**, decided identically on both sides:

```ts
const polite = (selfId ?? '') < peerId;
```

Two uuids, one string comparison — exactly one side sees its own id as smaller. No extra negotiation required to agree on roles.

On a collision:

- the **polite** peer rolls back its own offer and accepts the other's
- the **impolite** peer ignores the incoming offer and carries on

Exactly one side yields, so the deadlock cannot form.

```mermaid
sequenceDiagram
    participant P as Polite peer
    participant I as Impolite peer
    P->>I: offer (P)
    I->>P: offer (I) — sent simultaneously
    Note over I: collision detected → ignoreOffer = true<br/>discards P's offer
    Note over P: collision detected → polite → rolls back<br/>accepts I's offer
    P->>I: answer
    Note over P,I: one negotiation completes
```

## The implementation

```ts
const readyForOffer =
  !entry.makingOffer && (pc.signalingState === 'stable' || entry.isSettingRemoteAnswerPending);

const offerCollision = !readyForOffer;
entry.ignoreOffer = !entry.polite && offerCollision;
if (entry.ignoreOffer) return;

await pc.setRemoteDescription(description); // implicit rollback if polite + colliding
await pc.setLocalDescription();
send({ type: 'answer', to: peerId, description: pc.localDescription });
```

Three pieces of state per peer make this work:

- **`makingOffer`** — set around `setLocalDescription()`, because the signaling state is not yet `have-local-offer` while the call is in flight
- **`ignoreOffer`** — remembers that we discarded an offer, so the ICE candidates that follow it can be discarded quietly too
- **`isSettingRemoteAnswerPending`** — covers the window during `setRemoteDescription(answer)`, where the state is briefly not `stable` but we are not colliding

Note that `setRemoteDescription` with an offer while holding a local offer performs an **implicit rollback** in modern browsers. You do not call `setLocalDescription({type: 'rollback'})` yourself.

## Ignore the right errors

```ts
try {
  await pc.addIceCandidate(candidate);
} catch (error) {
  if (!entry.ignoreOffer) console.error('Failed to add ICE candidate', error);
}
```

After ignoring an offer, its candidates keep arriving and will fail to apply. That is expected, not an error worth logging — but only when `ignoreOffer` is set. Swallowing candidate errors unconditionally hides real bugs.

## Common mistakes

- Deciding politeness with something that is not symmetric (a timestamp, a random number)
- Forgetting `makingOffer` and misclassifying every collision
- Explicitly rolling back instead of letting `setRemoteDescription` do it
- Logging every `addIceCandidate` failure and drowning in noise

## Challenge

Force a glare condition deliberately: make both peers call `pc.restartIce()` inside a `setTimeout(0)` at the same moment. Confirm the connection survives. Then flip the politeness comparison so _both_ peers are impolite and watch it wedge — seeing the deadlock happen is what makes the pattern stick.

## AI prompt

> Explain the W3C perfect negotiation pattern precisely. Walk through the `RTCPeerConnection` signaling state machine (`stable`, `have-local-offer`, `have-remote-offer`, `have-local-pranswer`, `have-remote-pranswer`) and show which transitions are legal from each state.
>
> Then explain exactly what implicit rollback does to a pending local offer and to any ICE candidates already gathered for it. Finally: what breaks if the politeness assignment is _not_ deterministic and symmetric — give me a concrete interleaving where both peers pick the same role and describe the resulting state.

## Summary

- Glare wedges a connection permanently, and renegotiation makes it likely
- Perfect negotiation makes the roles asymmetric so exactly one side yields
- Politeness must be deterministic and symmetric — compare the ids
- Track `makingOffer`, `ignoreOffer` and `isSettingRemoteAnswerPending` per peer

**Next:** screen sharing, without renegotiating anything.
