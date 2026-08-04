# Branch strategy

There are 48 lesson branches — one per lesson — plus `main`.

```bash
git switch backend-15      # the signaling relay
git switch frontend-13     # your first offer and answer
git switch integration-02  # debugging WebRTC
```

Each lesson page in the codelab shows the `git switch` command for its branch.

## What a lesson branch is

**A lesson branch points at the commit that introduces the code that lesson teaches.** Checking out `backend-15` gives you a tree containing `realtime/signaling-server.ts`; checking out `frontend-09` gives you `hooks/use-local-media.ts`.

Every branch points at a commit that has been verified to typecheck cleanly across the whole workspace (`pnpm -r typecheck`). That verification is mechanical — see `Verification` below.

## What a lesson branch is _not_

Two honest caveats, because a promise that is quietly untrue is worse than a documented limitation.

**1. The sequence is not strictly monotonic.**

This repository was built bottom-up — shared protocol, then the server, then the client — because that is the order in which the pieces can be compiled and tested. The lessons teach top-down, starting from the thing you can run.

Those two orders do not coincide. `frontend-05` (routing) points at the commit that introduced `App.tsx`, which landed late in the build; `frontend-06` (state) points at the earlier commit that introduced the Zustand stores. So switching from `frontend-05` to `frontend-06` moves _backwards_ in history and you will see less code, not more.

Anchoring each branch to its own lesson's code was the deliberate choice here, because the property that matters when a reader runs `git switch frontend-13` is _"is the peer connection code on this branch?"_ — and it always is.

**2. Some lessons share a commit.**

Where several lessons describe one file, they share the commit that introduced it. `frontend-13` through `frontend-17` all point at the commit that added `use-webrtc-mesh.ts`, because the offer/answer exchange, ICE handling, the mesh, perfect negotiation and `replaceTrack` all live in that one hook. Likewise `backend-13` through `backend-17` share the signaling server commit.

**If you want the finished, runnable application, use `main`.** It is the complete reference, and it is what the live demo deploys from.

## Verification

Commit compilation status was established by checking out every candidate commit and running `pnpm -r typecheck`:

- 59 of 60 candidate commits typecheck cleanly
- 1 does not, and **no branch points at it**: `f5b267e` (`feat(frontend): add shared components and an error boundary`) introduced `theme-toggle.tsx`, which imports the settings store one commit before that store existed

That one commit is a genuine ordering mistake in the history. It is left in place rather than rewritten, because the history has already been published and force-pushing over a shared branch to tidy an intermediate commit is not a good trade.

## Micro commits

Development uses micro commits with [Conventional Commits](https://www.conventionalcommits.org/), enforced by commitlint via a Husky `commit-msg` hook.

The log is intended to be read. `git log --oneline` over any range should tell the story of how a feature was assembled, one decision at a time:

```text
feat(backend): assemble the express application
feat(backend): expose a cheap health endpoint
feat(backend): expose the room rest endpoints
feat(backend): add room creation and join use cases
feat(backend): set security response headers
feat(backend): throttle unauthenticated room creation
```

## The full map

| Branch                              | Introduces                                |
| ----------------------------------- | ----------------------------------------- |
| `frontend-00` … `frontend-02`       | workspace, TypeScript, ESLint, Vite       |
| `frontend-03`                       | design tokens and theming                 |
| `frontend-04`                       | UI primitives (cva, Radix Slot)           |
| `frontend-05`                       | routing and lazy route chunks             |
| `frontend-06`                       | Zustand stores                            |
| `frontend-07`                       | validating REST client                    |
| `frontend-08`                       | device enumeration                        |
| `frontend-09`                       | `getUserMedia` and media control          |
| `frontend-10`                       | the lobby                                 |
| `frontend-11`                       | video tiles                               |
| `frontend-12`                       | the signaling socket                      |
| `frontend-13` … `frontend-17`       | the WebRTC mesh hook                      |
| `frontend-18`                       | chat and reactions                        |
| `frontend-19`                       | the meeting screen layout                 |
| `frontend-20`                       | accessibility and the final fixes         |
| `backend-00`                        | the service package                       |
| `backend-01`                        | the Express application                   |
| `backend-02`                        | environment validation                    |
| `backend-03`                        | the structured logger                     |
| `backend-04`                        | the error hierarchy and handler           |
| `backend-05`                        | Zod request validation                    |
| `backend-06`                        | the Room domain model                     |
| `backend-07`                        | the room registry and reaper              |
| `backend-08`                        | `RoomService`                             |
| `backend-09`                        | the room REST routes                      |
| `backend-10`                        | the health endpoint                       |
| `backend-11`                        | security headers and rate limiting        |
| `backend-12`                        | JWT access tokens                         |
| `backend-13` … `backend-17`         | the signaling server                      |
| `backend-18`                        | `buildServer` and the process entry point |
| `backend-19`                        | the end-to-end test suite                 |
| `backend-20`                        | the complete backend                      |
| `integration-00` … `integration-02` | both tracks working together              |
| `integration-03` … `integration-04` | deployment configuration                  |
| `integration-final`                 | everything, including the codelab         |
