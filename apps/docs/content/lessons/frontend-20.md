---
id: frontend-20
track: frontend
order: 20
title: Accessibility, error boundaries and performance
duration: 25
difficulty: advanced
summary: Toggle buttons a screen reader can understand, the errors a boundary cannot catch, and where re-renders actually cost you.
objectives:
  - Make toggle controls and live regions announce correctly
  - Know precisely what an error boundary does and does not catch
  - Find and fix the re-renders that matter in a video app
---

## Toggle buttons need state, not just a label

```tsx
<Button
  aria-pressed={!audioEnabled}
  aria-label={audioEnabled ? 'Mute microphone' : 'Unmute microphone'}
  onClick={onToggleAudio}
>
  {audioEnabled ? <Mic /> : <MicOff />}
</Button>
```

An icon-only button is invisible to a screen reader without `aria-label`. And a toggle needs `aria-pressed` — otherwise the user hears "Mute microphone, button" with no way to know the current state.

Convention: the label states the **action**, `aria-pressed` carries the **state**.

## Announce what changes silently

```tsx
<span className="sr-only" aria-live="polite">
  {`${name} is ${isMuted ? 'muted' : 'unmuted'}`}
</span>
```

A sighted user sees a mute icon appear. Without a live region, a screen reader user gets nothing at all.

`polite` waits for a pause; `assertive` interrupts. Almost everything should be polite — `assertive` on a busy screen is unusable.

## Keyboard shortcuts must not hijack typing

```ts
const target = event.target as HTMLElement | null;
if (
  target &&
  (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
) {
  return;
}
if (event.metaKey || event.ctrlKey || event.altKey) return;
```

Without the first check, typing "may" in chat mutes you and toggles your camera. Without the second, `Cmd+M` (minimise) also mutes.

## What an error boundary catches — and does not

Catches: errors thrown while **rendering**, in lifecycle methods, and in constructors below it.

Does **not** catch:

- errors inside event handlers
- errors in async code, including `setTimeout` and promise rejections
- errors thrown in the boundary itself

That third list is why every WebRTC failure in this app is modelled as **state to render**, not an exception to throw. Socket errors, `getUserMedia` rejections and ICE failures all happen in callbacks, where no boundary would ever see them.

A boundary is also the one place a class component is still mandatory in React 19 — there is no hook equivalent of `componentDidCatch`.

```tsx
private readonly handleReload = () => { window.location.reload(); };
```

A full reload rather than clearing the error state: after a render crash the store may hold a half-updated meeting, and recovering into that produces a second, stranger crash.

## Performance: measure the right thing

In a video app, the cost of an unnecessary re-render is not a slow paint — it is a **dropped video frame**.

Three things did the work here:

1. **`memo` on `VideoTile`.** The grid re-renders on every chat message; without memo each one re-renders every tile.
2. **Narrow store selectors.** `useMeetingStore((s) => s.remoteStreams)` instead of destructuring the whole store.
3. **Refs for connection objects.** Peer connections change constantly and must never trigger a render.

Verify with the React DevTools profiler: send a chat message and confirm no `VideoTile` re-renders. If they do, something above is wrong.

## Bundle size

Route-level splitting took the initial load from ~560 kB to ~333 kB. The meeting chunk (~150 kB) loads only when someone actually joins.

## Common mistakes

- Icon buttons with no `aria-label`
- Toggles without `aria-pressed`
- Expecting a boundary to catch an async failure
- Optimising renders without profiling first

## Challenge

Run an accessibility audit with axe DevTools and fix everything it reports. Then navigate the entire app — home, lobby, meeting, chat, leave — using only the keyboard, with the screen off. Anything you cannot do is a bug, and you will find at least one.

## AI prompt

> Audit a video conferencing UI for WCAG 2.2 AA. Cover: the mute/camera toggles, a dynamic grid of participant tiles, a chat panel with incoming messages, ephemeral emoji reactions, and a connection-status indicator.
>
> For each, specify the required roles, states and live-region politeness, and describe the actual screen reader experience for NVDA and VoiceOver. Then identify which parts are likely to _fail_ an automated audit while still being usable, and which will _pass_ automated checks while being unusable in practice — that second category is the one I care about.

## Summary

- `aria-label` for the action, `aria-pressed` for the state, live regions for silent changes
- Boundaries catch render errors only — async and event-handler failures need state
- In a video app, an unnecessary re-render can cost a frame
- Profile before optimising, then verify the fix

**Next:** the backend track — or the integration track, if you have already done it.
