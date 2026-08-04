---
id: frontend-02
track: frontend
order: 2
title: Vite, and what a dev server actually does
duration: 15
difficulty: beginner
summary: Native ES modules in development, a bundler in production, and why the two behave differently.
objectives:
  - Understand why Vite is fast in dev and what it does differently in a build
  - Configure path aliases so they work for both the bundler and the type checker
  - Recognise the dependency pre-bundling failure mode before it wastes an hour
---

## Why this matters

Vite runs two different systems and it is easy to forget:

- **In development** it serves your source files as native ES modules. The browser requests `/src/App.tsx`, Vite transforms that one file, and sends it. Nothing is bundled, which is why start-up does not get slower as the app grows.
- **In production** it bundles everything with Rolldown, because a real network cannot serve two thousand module requests at acceptable latency.

Most confusing Vite behaviour comes from that split.

## Configuration

```ts
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: { port: 5173, strictPort: true },
  build: { sourcemap: true },
});
```

Two choices worth explaining.

**`strictPort: true`.** By default Vite silently moves to 5174 when 5173 is taken. That sounds helpful and is not: your backend's CORS allow-list names `http://localhost:5173`, so the app now loads and every API call fails with an opaque CORS error. Failing loudly on a busy port is faster to diagnose.

**`sourcemap: true` in production.** Source maps are only fetched when devtools is open, so users never download them, and without them a production error report is an unreadable stack of minified single letters.

### The alias must be declared twice

```json
// tsconfig.json
{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }
```

Vite resolves the _runtime_ import; TypeScript resolves the _type_. Neither reads the other's configuration. Set one and not the other and you get either a red squiggle over working code, or clean types over a module that does not exist at runtime.

> Note for TypeScript 6: `baseUrl` is deprecated and removed in 7. Since 5.9, `paths` resolves relative to the tsconfig that declares it, so just delete `baseUrl`.

## Dependency pre-bundling — the one that wastes an hour

Vite pre-bundles `node_modules` into optimised chunks on first start. When you add an import of a dependency Vite has not seen, it re-runs that optimisation and reloads.

Occasionally the page ends up holding modules from _two different_ optimisation runs. The tell is the query string:

```text
react.js?v=bdb45328          ← one generation
zustand_react_shallow.js?v=9ae02391   ← another
```

Two generations means two copies of React, and the symptom is:

```text
TypeError: Cannot read properties of null (reading 'useRef')
```

which looks exactly like "you called a hook outside a component" and is not. The fix is `vite --force` (or delete `node_modules/.vite`) and a hard reload. Recognising this from the mismatched `?v=` hashes saves a great deal of time.

## Common mistakes

- Setting the alias in Vite but not tsconfig, or the reverse
- Assuming dev and production module resolution are identical — they are close, not identical
- Chasing an `Invalid hook call` that is really a stale optimiser cache

## Challenge

Run `pnpm build` and look at the output chunk list. Now add `import mermaid from 'mermaid'` at the top of a route component and build again. Compare the numbers, then move that import inside a `lazy()` boundary and build a third time. You should be able to explain each of the three results.

## AI prompt

> Explain Vite's dependency pre-bundling: what problem it solves, when it triggers a re-optimisation, and why a re-optimisation mid-session can leave a page holding two copies of React.
>
> Then compare `optimizeDeps.include`, `optimizeDeps.exclude` and `resolve.dedupe` — for each, describe a concrete scenario where it is the correct fix and a scenario where reaching for it hides a real problem. Finally, explain how a monorepo with linked workspace packages changes the picture.

## Summary

- Dev serves native ES modules; production bundles. Differences between them come from there
- `strictPort` turns a silent misconfiguration into an immediate error
- Path aliases must be configured for Vite _and_ TypeScript separately
- Mismatched `?v=` hashes mean a stale optimiser cache, not a hook bug

**Next:** styling, with Tailwind CSS 4's CSS-first configuration.
