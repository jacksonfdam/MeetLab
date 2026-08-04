---
id: frontend-00
track: frontend
order: 0
title: Setting up the workspace
duration: 20
difficulty: beginner
summary: A pnpm monorepo, a shared protocol package, and the reason both tracks can be built independently.
objectives:
  - Understand why this project is a monorepo rather than two repositories
  - Set up pnpm workspaces with a version catalog
  - Know what lives in packages/shared and why nothing may import upwards into it
---

## Why this matters

A video calling app is two programs that must agree precisely about a third thing: the messages they send each other. Get that agreement wrong and you get the worst class of bug in distributed systems — one where each side is individually correct and the pair is broken.

There are three ways to manage that agreement.

| Approach                            | What it costs                                                       |
| ----------------------------------- | ------------------------------------------------------------------- |
| Two repositories, copy the types    | They drift. Always. Usually silently, usually on a Friday.          |
| Two repositories, publish a package | Correct, but every protocol change becomes a publish-and-bump cycle |
| One repository, one shared package  | Change the protocol and both sides fail to compile immediately      |

We take the third. The important consequence is not convenience — it is that **a protocol mistake becomes a compile error instead of a runtime mystery**.

## The structure

```mermaid
graph TD
    S["packages/shared<br/>protocol + zod schemas"]
    F["apps/frontend<br/>React + WebRTC"]
    B["apps/backend<br/>Express + ws"]
    D["apps/docs<br/>this codelab"]

    F --> S
    B --> S
    D -.->|no dependency| S

    style S fill:#4c8dff,color:#fff
```

The arrows only point one way. `packages/shared` imports nothing from `apps/`, and that rule is what keeps it shared rather than becoming a junk drawer. If you ever find yourself wanting to import a React hook into the shared package, the thing you actually want belongs in the frontend.

## Implementation

Create the workspace definition:

```yaml
# pnpm-workspace.yaml
packages:
  - 'apps/*'
  - 'packages/*'
```

Then the piece most projects skip — a **catalog**:

```yaml
catalog:
  react: ^19.2.8
  zod: ^4.4.3
  typescript: ^6.0.3
```

Packages reference it with `"react": "catalog:"` instead of a version. This matters more than it looks. Without a catalog, `apps/frontend` and `apps/docs` can independently drift onto different React minors, and you get two copies of React in one dependency tree — which produces the famously baffling `Invalid hook call` error at runtime.

## A note on versions

This codelab pins TypeScript to **6.0.x** rather than the newer 7.0. TypeScript 7 is the Go-based rewrite and it is genuinely faster, but `typescript-eslint` does not support it yet — its peer range stops at `<6.1.0`. Given a choice between the newest compiler and working type-aware linting, working lint rules win. This is worth internalising as a general habit: "latest" is a property of the _ecosystem_, not of a single package.

## Common mistakes

- **Installing dependencies at the repo root.** In a workspace, `pnpm add react` at the root adds it to the root manifest, where no app can import it. Use `pnpm --filter @meetlab/frontend add react`.
- **Letting the shared package import from an app.** It compiles, once. Then it creates a cycle and nothing builds.
- **Skipping the catalog** because there are only two packages today. There will be four by lesson 20.

## Troubleshooting

> **`Cannot find module '@meetlab/shared'`** — the shared package emits to `dist/`, and it has to be built before anything can import it. Run `pnpm --filter @meetlab/shared build`, or `pnpm build` at the root, which builds in dependency order.

> **`ERR_PNPM_NO_MATURE_MATCHING_VERSION`** — pnpm 11 refuses packages published in the last 24 hours as a supply-chain precaution. Lower the version floor in the catalog, or wait a day.

## Challenge

Add a fourth workspace package, `packages/config`, exporting a shared ESLint rule set. Make `apps/frontend` consume it. Then deliberately break the rule set and confirm the frontend build fails — that failure is the whole point of the exercise.

## AI prompt

> I am building a pnpm monorepo with two deployable apps and one shared library. Explain the tradeoffs between three strategies for sharing TypeScript types across the boundary: (1) publishing the shared package to a registry, (2) consuming its compiled `dist` output through workspace linking, and (3) importing its TypeScript source directly with `paths` mapping.
>
> For each, address: build ordering, IDE go-to-definition behaviour, whether the consuming app's bundler can tree-shake it, and what happens in CI when only one package changed. Then recommend one for a project where the two apps deploy to _different_ hosts on _different_ schedules, and explain what would change your recommendation.

## Summary

- One repository, because the protocol is shared and drift is the enemy
- A catalog keeps versions identical across packages, avoiding duplicate-React class bugs
- `packages/shared` depends on nothing in `apps/` — the arrow points one way
- "Latest stable" means latest that works with your whole toolchain

**Next:** wire up the type checker, linter and formatter so mistakes are caught before they run.
