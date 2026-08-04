---
id: frontend-17
track: frontend
order: 17
title: Screen sharing with replaceTrack
duration: 20
difficulty: intermediate
summary: Swapping the outbound video track with no renegotiation, and the browser UI you do not control.
objectives:
  - Capture a screen with getDisplayMedia
  - Swap tracks with replaceTrack instead of removing and re-adding
  - Handle the browser's own "Stop sharing" button
---

## Capture

```ts
const display = await navigator.mediaDevices.getDisplayMedia({
  video: { frameRate: { ideal: 15 } },
  audio: false,
});
```

15fps, deliberately. A shared screen is mostly static text; 30fps doubles the bitrate to make a scrolling document marginally smoother. Spend that bandwidth on the camera instead.

`audio: false` because support is inconsistent — Chrome offers tab audio, Firefox and Safari largely do not.

## `replaceTrack`, not remove-and-add

```ts
for (const entry of peersRef.current.values()) {
  if (entry.videoSender) void entry.videoSender.replaceTrack(track);
}
```

This is the important API in this lesson. `replaceTrack` substitutes the track on an existing sender **without triggering renegotiation**. No SDP is exchanged, and the switch is instantaneous.

Removing and re-adding would renegotiate with _every peer at once_ — producing a visible stall for everyone in the call, and a much higher chance of the glare from the previous lesson.

Same applies to switching camera mid-call.

## The button you do not control

The browser draws its own "Stop sharing" affordance outside the page. Clicking it ends the track without telling your app:

```ts
const [videoTrack] = display.getVideoTracks();
videoTrack?.addEventListener('ended', () => stopScreenShare());
```

Without this listener the UI keeps claiming "you are presenting" indefinitely.

## Dismissal is not an error

```ts
if (error instanceof DOMException && error.name === 'NotAllowedError') return;
```

The user closing the picker rejects with `NotAllowedError`. That is a normal outcome — showing an error toast for "changed my mind" is wrong.

## Promote the presenter

When someone shares, they get the stage and everyone else becomes a filmstrip:

```tsx
const presenter = peers.find((p) => p.media.screen) ?? (isScreenSharing ? self : null);
```

A shared screen is almost always the reason the meeting exists at that moment. Showing it at the same size as eight faces makes it unreadable. Note the tile also switches to `object-contain` so nothing is cropped.

## A new peer joining mid-share

```ts
const screenTrack = latest.current.screenStream?.getVideoTracks()[0];
if (screenTrack && entry.videoSender) void entry.videoSender.replaceTrack(screenTrack);
```

Without this, someone who joins while you are presenting sees your camera instead of your screen.

## Common mistakes

- Remove-and-add instead of `replaceTrack`, causing a stall for everyone
- Not listening for `ended` on the display track
- Treating picker dismissal as an error
- Forgetting new joiners during an active share

## Challenge

Add a picture-in-picture presenter camera: when someone shares, show their camera as a small overlay on the shared screen. This requires sending _two_ video tracks, which means a second transceiver and real renegotiation — a good exercise in everything from lessons 13 through 16.

## AI prompt

> Explain `getDisplayMedia` in depth: the `displaySurface` constraint values, what `preferCurrentTab` and `selfBrowserSurface` do, how system audio capture differs across Chrome, Firefox and Safari, and what `surfaceSwitching` enables.
>
> Then compare `RTCRtpSender.replaceTrack()` against removing and re-adding a track: what renegotiation each triggers, what happens to the receiver's `MediaStreamTrack` identity and to `ontrack` on the far side, and whether the receiver can detect the swap at all. When would remove-and-add actually be the correct choice?

## Summary

- `replaceTrack` swaps the outbound track with no renegotiation — this is the key API
- Listen for `ended` to catch the browser's own stop button
- Picker dismissal is a normal outcome, not an error
- Promote the presenter, and use `object-contain` so nothing is cropped

**Next:** chat, reactions and typing indicators.
