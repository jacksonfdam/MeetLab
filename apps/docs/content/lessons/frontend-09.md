---
id: frontend-09
track: frontend
order: 9
title: getUserMedia — permissions, constraints and failure
duration: 30
difficulty: intermediate
summary: The difference between muting and stopping a track, the five failure modes worth distinguishing, and the cleanup that keeps the camera light off.
objectives:
  - Request media with constraints that degrade instead of failing
  - Understand why mute sets track.enabled rather than calling stop()
  - Translate DOMException names into advice a user can act on
  - Write cleanup that reliably releases the camera
---

## Mute is not "stop the track"

There are two ways to silence a microphone and they are **not** interchangeable.

|                   | `track.enabled = false` | `track.stop()`                    |
| ----------------- | ----------------------- | --------------------------------- |
| Track stays alive | yes                     | no, permanently dead              |
| Camera light      | stays on                | goes off                          |
| Cost to undo      | instant                 | new `getUserMedia`, may re-prompt |
| Right for         | mute button             | leaving the meeting               |

Meet, Zoom and this app all use `enabled` for mute, because a mute button that takes half a second and might show a permission dialog is not a mute button.

The honest cost: **the camera light stays on while "muted"**. That is precisely why we also send an explicit `media-state` message over the signaling channel — so other participants see a real mute indicator rather than inferring it from a frozen frame. A muted track still transmits; it just transmits black or silence.

## Constraints: `ideal`, almost never `exact`

```ts
{
  audio: {
    deviceId: { ideal: audioDeviceId },
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  },
  video: {
    deviceId: { ideal: videoDeviceId },
    width: { ideal: 1280 },
    height: { ideal: 720 },
  },
}
```

`{ ideal }` is a preference; `{ exact }` is a requirement that throws `OverconstrainedError` when unmet.

Use `ideal` for a remembered `deviceId`. With `exact`, unplugging yesterday's headset means `getUserMedia` throws and the user gets a black screen with no camera at all. With `ideal`, the browser silently falls back to the default — which is what they wanted.

The three audio flags are browser-native DSP, free, and enormous. Echo cancellation alone is the difference between a usable call and a feedback loop whenever someone is not wearing headphones.

## Five failures, five different pieces of advice

```ts
switch (name) {
  case 'NotAllowedError':
  case 'SecurityError':
    return {
      title: 'Camera and microphone are blocked',
      detail: 'Click the camera icon in the address bar to allow access.',
    };
  case 'NotFoundError':
  case 'OverconstrainedError':
    return { title: 'No camera or microphone found', detail: 'Connect a device and try again.' };
  case 'NotReadableError':
    return {
      title: 'Your camera is in use',
      detail: 'Another application has the camera. Close it and try again.',
    };
  default:
    return { title: 'Could not start your camera', detail: 'Something went wrong. Try again.' };
}
```

`NotReadableError` is worth calling out: on Windows a camera is frequently exclusive to one application, so "close your other video call app" is the actual fix. Showing "permission denied" there sends the user to the wrong settings page.

## Cleanup, and the bug you must never ship

Every acquired track must be stopped on unmount. Miss it and **the camera light stays on after the user leaves the meeting** — the most alarming bug a video app can have.

```ts
useEffect(() => {
  let cancelled = false;

  navigator.mediaDevices.getUserMedia(constraints).then((acquired) => {
    if (cancelled) {
      // Still stop it! Nothing else holds a reference.
      acquired.getTracks().forEach((t) => t.stop());
      return;
    }
    streamRef.current = acquired;
    setStream(acquired);
  });

  return () => {
    cancelled = true;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };
}, [deps]);
```

Two details:

**The `cancelled` guard must still stop the stream.** A request that resolves after unmount produces a live camera with no reference to it — unstoppable until the tab closes.

**The ref, not the state variable.** The cleanup closure captures values from the render that created it. A ref reads the latest.

## StrictMode is your friend here

React StrictMode mounts every component twice in development and runs every effect twice. That is not an obstacle to work around — it is a detector for exactly this class of bug. In this project it caught two: a socket opened twice, and an orphaned camera track (the tell being a camera light that stayed on). Both were fixed by writing honest cleanup.

If your code breaks under StrictMode, it is broken; StrictMode just tells you sooner.

## Secure context

`getUserMedia` exists only over HTTPS. `localhost` counts as secure; a bare LAN IP over `http://` does not. This is the usual reason "it works on my machine but not on my phone".

## Common mistakes

- Calling `stop()` for mute, then wondering why unmuting is slow and re-prompts
- Using `{ exact: deviceId }` and failing hard when a device is unplugged
- Forgetting to stop tracks acquired after unmount
- Showing one generic error for all five failure modes

## Challenge

Add an audio level meter to the lobby, so a user can confirm their microphone is actually picking them up before joining. Use `AudioContext` and an `AnalyserNode`. Remember to close the `AudioContext` on unmount — browsers limit how many a page may have, and leaking them eventually breaks audio entirely.

## AI prompt

> Explain the full lifecycle of a `MediaStreamTrack`: the `readyState` values, what `enabled` does versus `stop()`, when `mute`/`unmute` events fire (and why those are _not_ the same as the user muting), and what happens to a track when the underlying device disappears.
>
> Then: I need to switch camera mid-call without renegotiating the peer connection. Show the correct sequence using `getUserMedia` and `RTCRtpSender.replaceTrack`, including what to do with the old track, how to keep the local preview in sync, and how to handle the new `getUserMedia` failing so the user is not left with no video at all.

## Summary

- `enabled = false` for mute; `stop()` only when releasing the device
- `ideal` constraints degrade; `exact` constraints fail
- Distinguish the five `DOMException` names — they need different advice
- Cleanup must stop tracks, including ones that arrive after unmount
- StrictMode surfaces these bugs in development instead of production

**Next:** the lobby screen.
