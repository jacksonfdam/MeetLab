---
id: frontend-10
track: frontend
order: 10
title: The lobby — a green room before the meeting
duration: 20
difficulty: beginner
summary: Moving every avoidable failure to a screen where nobody is watching.
objectives:
  - Build a pre-join screen with a live preview and device selection
  - Verify the room exists before offering to join it
  - Handle "room full" and "room not found" as distinct, actionable states
---

## The idea

Broadcast calls it a green room: the place you check yourself before going live. Everything that can go wrong with a video call — blocked camera, wrong microphone, unplugged headset, an empty name field — should surface here, alone.

## Check the room before the camera

```tsx
useEffect(() => {
  const controller = new AbortController();
  api
    .lookupRoom(roomId, controller.signal)
    .then((r) => setRoomState(r.joinable ? 'ok' : 'full'))
    .catch((cause) => {
      if (cause instanceof DOMException && cause.name === 'AbortError') return;
      setRoomState(cause instanceof ApiRequestError && cause.status === 404 ? 'missing' : 'ok');
    });
  return () => {
    controller.abort();
  };
}, [roomId]);
```

Three outcomes, three different screens:

- **missing** — a full-page explanation. The code may have been mistyped, or the meeting ended; rooms are reaped shortly after everyone leaves.
- **full** — the join button is disabled with a real reason: a peer-to-peer mesh is capped at eight participants.
- **ok** — proceed.

Note the unknown-error branch falls through to `ok`. If the lookup fails for a reason we cannot classify, letting the user _try_ to join is better than a dead end — the join attempt will produce a clearer error.

## Reuse the tile

The preview uses the same `VideoTile` as the meeting. Same mirroring, same avatar fallback when the camera is off, same name plate. If the preview looks right, the meeting will.

## Normalise the room code

Codes get read aloud, typed by hand, and pasted from chat apps that mangle them.

```ts
normalizeRoomId('  ABC DEFG HIJ '); // 'abc-defg-hij'
normalizeRoomId('abcdefghij'); // 'abc-defg-hij'
```

Being liberal about input costs one function call and removes an entire category of "it says the meeting doesn't exist".

## Persist what the user chose

Name, camera and microphone go into the persisted settings store. Nobody should type their name twice.

## Common mistakes

- Requesting the camera before confirming the room exists — the user grants permission for nothing
- One generic error for "not found" and "full"; the first is terminal, the second is worth waiting on
- Not aborting the lookup on unmount

## Challenge

Add a "Join without camera" option that skips `getUserMedia` for video entirely. This is a genuine accessibility and bandwidth feature. It also exercises the receive-only transceiver path in the mesh — make sure such a participant can still _see_ everyone else.

## AI prompt

> I am designing a pre-join lobby for a video meeting app. List the failure modes a user can hit between clicking an invite link and successfully joining — network, permission, hardware, capacity, authorisation and browser support.
>
> For each: what the user sees, what the single most useful recovery action is, and whether the app should retry automatically. Then design the state machine for this screen with explicit states and transitions, and tell me which states are terminal and which are recoverable. Give it to me as a Mermaid diagram plus a TypeScript discriminated union.

## Summary

- The lobby exists to move failures to a screen with no audience
- Look the room up first; distinguish missing from full
- Reuse the meeting's video tile so the preview is honest
- Normalise pasted and spoken room codes

**Next:** rendering video, and the prop that silently does nothing.
