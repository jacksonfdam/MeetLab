---
id: frontend-03
track: frontend
order: 3
title: Tailwind CSS 4 and a two-layer theme
duration: 25
difficulty: beginner
summary: CSS-first configuration, oklch colour, and a dark mode the user can actually control.
objectives:
  - Configure Tailwind 4 entirely in CSS, with no config file
  - Build a theme that switches with one class and no React re-render
  - Understand why oklch produces better palettes than hex or hsl
---

## Why this matters

Tailwind 4 moved configuration out of JavaScript and into CSS. There is no `tailwind.config.js` in this project at all — design tokens are declared with `@theme` and Tailwind generates the utilities.

```css
@import 'tailwindcss';

@theme {
  --color-surface: oklch(0.24 0.005 260);
}
```

That single custom property generates `bg-surface`, `text-surface`, `border-surface` and the rest.

## Dark mode the user controls

The built-in `dark:` variant follows the operating system, which means the user cannot override it inside your app. Meetings get taken in bright rooms on machines set to dark. Rewire it:

```css
@custom-variant dark (&:where(.dark, .dark *));
```

Now `dark:` looks for a `.dark` ancestor, and toggling the theme is one `classList.toggle` on `<html>`.

## Two layers, and why

```css
:root {
  --surface: oklch(1 0 0);
}
.dark {
  --surface: oklch(0.24 0.005 260);
}

@theme inline {
  --color-surface: var(--surface);
}
```

The raw values live on `:root` and `.dark`. `@theme inline` maps them into Tailwind's token namespace _by reference_, so `bg-surface` resolves through the same variable.

The payoff: **switching theme is a class change on one element and zero React re-renders**. No context provider, no state propagation, no flash of restyled components. The browser recalculates styles, which is what it is good at.

## Why oklch

In hsl, `hsl(60 100% 50%)` (yellow) is dramatically lighter to the eye than `hsl(240 100% 50%)` (blue), despite identical lightness values. Build a palette on hsl and your "same weight" colours are not.

oklch is perceptually uniform: equal lightness numbers look equally light regardless of hue. That is what lets the avatar component pick any of 360 hues and keep white text legible on all of them:

```ts
backgroundColor: `oklch(0.55 0.15 ${hue})`;
```

## Avoiding the flash

React mounts _after_ first paint, so a dark-mode user sees a white flash on every load if the theme is applied in a component. This is the one legitimate case for a blocking inline script in `index.html`:

```html
<script>
  (function () {
    try {
      var stored = localStorage.getItem('meetlab.theme');
      var theme =
        stored ?? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
      document.documentElement.classList.toggle('dark', theme === 'dark');
    } catch (_) {}
  })();
</script>
```

A few hundred bytes, and it runs before anything is drawn.

## Accessibility, not as an afterthought

```css
:focus-visible {
  @apply outline-accent outline-2 outline-offset-2;
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
```

`:focus-visible` rather than `:focus` means a mouse click leaves no ring while the app stays fully keyboard navigable. The reduced-motion query matters here specifically: this app has floating emoji and sliding panels, which is exactly the content that triggers vestibular symptoms.

## Common mistakes

- Hardcoding `bg-white dark:bg-gray-900` on every component instead of `bg-surface`. Both work; only one lets you change the palette in one place.
- Forgetting `color-scheme` on `<html>`, which leaves form controls and scrollbars in the wrong theme
- Using `@apply` everywhere, which reintroduces the indirection Tailwind exists to remove. Reserve it for base styles.

## Challenge

Add a third theme — a high-contrast mode — as `.contrast` on `<html>`, with a `@custom-variant`. Verify every text/background pair reaches WCAG AAA (7:1). You will find at least one pair in the existing palette that fails; identify it.

## AI prompt

> I am building a two-theme design system in Tailwind CSS 4 using CSS custom properties and `@theme inline`. Explain the difference between `@theme` and `@theme inline` and when each is correct.
>
> Then: I want to add a high-contrast theme without tripling the number of custom properties. Compare (a) a third class-scoped block, (b) `light-dark()`, and (c) relative colour syntax (`oklch(from var(--x) ...)`). Cover browser support as of 2026, how each interacts with `prefers-contrast`, and which degrades most gracefully. Show the CSS for your recommendation.

## Summary

- Tailwind 4 is configured in CSS; there is no config file here
- Two layers — raw variables plus `@theme inline` — make theme switching a single class change
- oklch keeps a generated palette perceptually even
- A blocking inline script is the correct tool for pre-paint theme application

**Next:** the component primitives — cva, Slot, and why `asChild` exists.
