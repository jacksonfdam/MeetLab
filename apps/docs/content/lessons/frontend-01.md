---
id: frontend-01
track: frontend
order: 1
title: TypeScript, ESLint and Prettier that actually help
duration: 25
difficulty: beginner
summary: Strict compiler settings, type-aware linting, and why the split between a build tsconfig and an editor tsconfig is not bureaucracy.
objectives:
  - Configure TypeScript strictly without making the codebase unpleasant
  - Set up ESLint 10 flat config with type-aware rules
  - Understand why test files need a separate tsconfig from build files
---

## Why this matters

Every setting below exists to move a category of bug from _runtime_ to _your editor_. That is the only justification a lint rule ever needs, and rules that cannot make that claim should be deleted.

## The compiler options that earn their place

```json
{
  "strict": true,
  "noUncheckedIndexedAccess": true,
  "verbatimModuleSyntax": true,
  "erasableSyntaxOnly": true,
  "noUnusedLocals": true,
  "noFallthroughCasesInSwitch": true
}
```

Three of those are worth dwelling on.

**`noUncheckedIndexedAccess`** makes `array[0]` have type `T | undefined` instead of `T`. This is initially irritating and then quietly saves you repeatedly. `participants[0].displayName` is a crash waiting for an empty room; the compiler now insists you say what happens when the room is empty.

**`verbatimModuleSyntax`** forces `import type { Foo }` when you only need a type. Not stylistic: it lets bundlers erase the import without resolving the module graph, and it prevents a type-only import from accidentally pulling a module's side effects into the bundle.

**`erasableSyntaxOnly`** bans TypeScript-only runtime constructs — `enum`, parameter properties, `namespace`. The payoff is that every file can be run directly by Node's native type stripping. The cost is writing this:

```ts
export const CloseCode = {
  Unauthorized: 4001,
  RoomFull: 4002,
} as const;

export type CloseCode = (typeof CloseCode)[keyof typeof CloseCode];
```

instead of an `enum`. That is four extra lines and it produces a plain object that tree-shakes, unlike an enum, which compiles to an IIFE that bundlers cannot remove.

### The one we deliberately left off

`exactOptionalPropertyTypes` distinguishes "property absent" from "property present and `undefined`". It is correct, and it fights React props constantly (`{...(x ? { prop: x } : {})}` everywhere). We left it off and wrote this paragraph instead — a deliberate, documented tradeoff beats an undocumented default.

## Two tsconfigs, not one

This trips people up, so here is the actual constraint:

- Test files **must** be claimed by some tsconfig, or `typescript-eslint` reports `was not found by the project service` and refuses to lint them.
- Test files **must not** be emitted into `dist`, or you ship your tests.

One config cannot do both. So:

```mermaid
graph LR
    A["tsconfig.json<br/>noEmit · includes tests<br/>used by editor + eslint"]
    B["tsconfig.build.json<br/>emits dist · excludes tests<br/>used by tsc --build"]
    A -->|references| B
```

## ESLint 10 flat config

`.eslintrc` is gone. Configuration is now an array of objects, applied in order, where later objects override earlier ones.

```ts
export default tseslint.config(
  { ignores: ['**/dist/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  prettier, // must be last
);
```

`projectService: true` replaces the old list of tsconfig globs — it asks the TypeScript language service which config owns each file, so new packages need no config change.

We use `recommendedTypeChecked` rather than `strictTypeChecked`. Strict adds rules like `no-unnecessary-condition`, which fires on exactly the defensive checks this codelab teaches you to write around browser APIs. A linter that flags correct code trains people to ignore linters.

`prettier` goes last because it _disables_ rules — anything after it would re-enable them.

## Common mistakes

- **Putting `ignores` in an object with other keys.** It only applies globally when it is alone in its own object.
- **Forgetting `eslint-config-prettier` last.** You get formatting rules fighting the formatter, and a save loop that never settles.
- **Turning off a rule instead of fixing the design.** If `no-floating-promises` fires a lot, the problem is unawaited async work, not the rule.

## Troubleshooting

> **`Parsing error: <file> was not found by the project service`** — no tsconfig's `include` matches that file. Add it, or list the file under `allowDefaultProject`.

> **`Unsafe assignment of an error typed value`** on `import.meta.dirname` — the file is being parsed under an inferred project with no module settings. Give it a real tsconfig.

## Challenge

Add `@typescript-eslint/no-floating-promises` as an error, then find every place in your code that violates it. For each one, decide whether the right fix is `await`, `void`, or `.catch()` — and be able to say why. They are not interchangeable: `void` says "fire and forget", `.catch()` says "I handle failure here".

## AI prompt

> Review this ESLint flat config for a TypeScript monorepo with a browser app and a Node server. I want rules that catch real defects, not stylistic noise.
>
> Specifically: which of `typescript-eslint`'s `strictTypeChecked` rules are worth enabling on top of `recommendedTypeChecked` for a codebase that talks to browser APIs (`getUserMedia`, `RTCPeerConnection`, `WebSocket`) where defensive null checks are frequently correct? For each rule you suggest, give me a concrete example of a bug it catches and a concrete example of a false positive it produces. Then tell me which ones you would _not_ enable, and why.

## Summary

- Strict compiler settings move bugs from runtime to the editor — that is the only test a setting needs to pass
- `erasableSyntaxOnly` costs a few lines and buys native Node execution plus better tree-shaking
- Tests need a tsconfig that claims them and a build config that excludes them
- Type-aware lint rules are the ones worth the setup cost

**Next:** Vite, and what a dev server is actually doing.
