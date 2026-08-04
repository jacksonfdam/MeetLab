---
id: frontend-19
track: frontend
order: 19
title: Responsive layout, motion and theming
duration: 20
difficulty: intermediate
summary: Grid maths for video tiles, animation that respects preferences, and a control bar that clears the iPhone home indicator.
objectives:
  - Lay out a variable number of video tiles at a sensible aspect ratio
  - Add motion with Framer Motion that degrades for reduced-motion users
  - Handle mobile viewport quirks that break full-height layouts
---

## Explicit column counts beat auto-fit

```ts
function gridClassFor(count: number): string {
  if (count <= 1) return 'grid-cols-1';
  if (count === 2) return 'grid-cols-1 sm:grid-cols-2';
  if (count <= 4) return 'grid-cols-1 sm:grid-cols-2';
  if (count <= 6) return 'grid-cols-2 lg:grid-cols-3';
  return 'grid-cols-2 lg:grid-cols-4';
}
```

A pure CSS `auto-fit`/`minmax` solution gets the column count right and the **aspect ratio** wrong. With three participants it produces three short wide tiles in one row, when what reads best is a 2×2 with one tile spanning. Video is the content here; the layout is worth being deliberate about.

`auto-rows-fr` keeps rows equal height so tiles do not jump as people join.

## `dvh`, not `vh`

```tsx
<main className="flex h-dvh flex-col overflow-hidden">
```

On mobile, `100vh` is the viewport height _with the browser chrome hidden_, so a `h-screen` layout is taller than the visible area and the control bar sits below the fold — exactly where the hangup button must never be. `dvh` (dynamic viewport height) tracks the actual visible area.

```css
body {
  padding-bottom: env(safe-area-inset-bottom);
}
```

And that keeps the control bar clear of the iPhone home indicator.

## Motion that respects the user

```tsx
<motion.div
  initial={{ opacity: 0, y: 8, scale: 0.95 }}
  animate={{ opacity: 1, y: 0, scale: 1 }}
  exit={{ opacity: 0, y: 8, scale: 0.95 }}
  transition={{ duration: 0.15 }}
/>
```

`AnimatePresence` exists to animate elements _leaving_ — React removes them from the tree immediately, so without it there is no exit animation to run.

Durations stay at or below 150ms for UI affordances. Anything longer registers as lag rather than polish.

The global reduced-motion override in `index.css` covers all of it. This is not a box-ticking exercise: vestibular disorders are real, and floating emoji plus sliding panels is precisely the content that triggers them.

## Theming with no re-render

Covered in lesson 03: two layers of CSS variables mean switching theme is one `classList.toggle` on `<html>`. No context, no state propagation through the tree, no re-render of a single video tile.

## Common mistakes

- `h-screen` on mobile, putting the hangup button below the fold
- Long, "smooth" transitions on interactive controls
- Animating without `AnimatePresence` and wondering why exits never play
- Theming through React context, re-rendering everything on toggle

## Challenge

Add a `ResizeObserver`-driven layout that picks the tile arrangement maximising total video area for the current container aspect ratio — the calculation Meet and Zoom actually do. Compare it against the breakpoint table above and decide whether the extra complexity earns its place.

## AI prompt

> Derive the optimal grid layout algorithm for N video tiles of fixed aspect ratio (16:9) inside a container of arbitrary aspect ratio, maximising total displayed video area without cropping.
>
> Give me the maths, then a TypeScript implementation returning rows, columns and tile dimensions. Then explain how to apply it efficiently in React with `ResizeObserver` without causing layout thrash, and how to avoid re-mounting `<video>` elements when the arrangement changes — a remount tears down the decoder and flashes black.

## Summary

- Choose column counts explicitly; `auto-fit` gets aspect ratio wrong
- `dvh` and `env(safe-area-inset-bottom)` keep controls reachable on mobile
- Keep UI transitions at or under ~150ms, and honour reduced-motion
- Theme via CSS variables so a toggle costs no re-render

**Next:** accessibility, error boundaries and performance.
