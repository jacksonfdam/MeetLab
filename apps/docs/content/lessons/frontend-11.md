---
id: frontend-11
track: frontend
order: 11
title: Rendering video — srcObject, autoplay and mirroring
duration: 20
difficulty: intermediate
summary: The prop that silently does nothing, the attribute that saves iPhone users, and why you mirror yourself but not others.
objectives:
  - Attach a MediaStream to a video element correctly
  - Handle autoplay rejection without an unhandled promise
  - Know why playsInline and muted are not optional
---

## `srcObject` cannot be a JSX prop

```tsx
<video srcObject={stream} />   {/* does nothing */}
```

`<video src>` takes a URL string. A `MediaStream` is an object and must be assigned to the DOM _property_ `video.srcObject`. React has no special handling for it, so it sets an **attribute**, which stringifies the stream to `"[object MediaStream]"`.

You get a black tile and no error. A ref plus an effect is the only correct way:

```tsx
useEffect(() => {
  const el = videoRef.current;
  if (!el) return;
  if (el.srcObject !== stream) el.srcObject = stream; // guard: reassigning restarts playback
  return () => {
    if (el.srcObject) el.srcObject = null;
  };
}, [stream]);
```

The equality guard matters — assigning the same stream again restarts playback and causes a visible flicker.

## Three attributes that are not optional

```tsx
<video ref={videoRef} autoPlay playsInline muted={isLocal} />
```

**`muted` on your own tile.** Without it, your microphone feeds your speakers and the room howls. This is the difference between a working app and one nobody can use without headphones.

**`playsInline`.** Without it, iOS Safari takes any playing `<video>` fullscreen. In a grid of eight participants that is catastrophic — and completely invisible until someone opens the app on a phone.

**`autoPlay`.** Combined with the play() handling below.

## Autoplay can be refused

Browsers block autoplay of media _with sound_ until the user has interacted with the page. Remote tiles are unmuted, so `play()` can reject — most often when a call is joined from a link in another app.

```ts
void element.play().catch(() => {
  // The user gesture that joins the meeting normally satisfies the policy
  // on the next attempt.
});
```

The rejection is a promise. An unhandled one shows up as a confusing console error rather than as a black tile with an explanation.

## Mirror yourself, never anyone else

```tsx
className={cn(mirror && !isScreenSharing && 'scale-x-[-1]')}
```

People expect their own image to behave like a mirror; an unmirrored self-view feels wrong, because you have never seen yourself un-flipped.

Mirroring a _remote_ participant would flip any text they hold up. And a shared screen must never be mirrored, for obvious reasons.

## `object-cover` versus `object-contain`

```tsx
isScreenSharing ? 'object-contain' : 'object-cover';
```

A camera should fill the tile — cropping a face slightly is better than letterboxing. A shared screen must never be cropped, because the cropped part is invariably the thing being pointed at.

## `memo` matters more here than elsewhere

The grid re-renders on every chat message, typing indicator and reaction. Without memoisation each of those re-renders every tile, and a re-rendered `<video>` risks dropping frames.

```tsx
export const VideoTile = memo(VideoTileComponent);
```

The props are primitives plus a stream reference that changes only when the stream does, so the default shallow comparison is exactly right.

## Common mistakes

- `<video srcObject={...}>` and a black tile with no error
- Forgetting `muted` on the local tile — instant feedback loop
- Forgetting `playsInline` and only finding out on a phone
- Not memoising tiles, so chat drops video frames

## Challenge

Add a "pin participant" feature: clicking a tile promotes it to a large stage view with the others as a filmstrip. Do it without remounting any `<video>` element — a remount tears down the decoder and produces a visible black flash. Hint: this is a CSS and layout problem, not a component-tree problem.

## AI prompt

> Explain the HTML `<video>` autoplay policies in Chrome, Safari and Firefox as of 2026: exactly what counts as a user gesture, how the muted-autoplay exemption works, how Media Engagement Index affects Chrome, and how these differ inside a cross-origin iframe.
>
> Then: for a video conferencing grid where remote tiles must be unmuted, describe a robust strategy for handling `play()` rejection — including how to detect it, what UI to show, and how to retry on the next user interaction without attaching a listener that leaks. Show the code.

## Summary

- `srcObject` must be set imperatively via a ref; the JSX prop silently fails
- `muted` on self prevents feedback; `playsInline` prevents iOS fullscreen
- Handle the `play()` rejection so it does not become an unhandled promise
- Mirror the local camera only — never a remote peer, never a screen

**Next:** the WebSocket, and surviving a network that flaps.
