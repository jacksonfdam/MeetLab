---
id: frontend-05
track: frontend
order: 5
title: Routing, and why the lobby is a URL
duration: 15
difficulty: beginner
summary: Three routes, declarative React Router, and the product reason the device check is not a modal.
objectives:
  - Set up React Router 8 declaratively and know when the data router is not worth it
  - Understand why the lobby is a route rather than a dialog
  - Split routes into lazily loaded chunks and know where to put the boundary
---

## The route table

```text
/                 create a meeting, or enter a code
/:roomId          the lobby — check your camera and mic, then join
/:roomId/call     the meeting itself
```

```mermaid
stateDiagram-v2
    [*] --> Home
    Home --> Lobby: create or enter a code
    Lobby --> Call: Join now
    Call --> Home: Leave
    Lobby --> Home: room not found
    Call --> Lobby: refresh (credentials are in memory)
```

## Why the lobby is a URL, not a modal

This is a product decision with an engineering consequence.

The lobby is the only place a user can discover that their microphone is muted at the OS level, or that they picked the wrong camera, **before anyone is watching**. Google Meet does the same thing for the same reason.

Making it a route rather than a modal buys three things: it is linkable (`/abc-defg-hij` is the invitation you paste into chat), the browser back button behaves the way people expect, and — the engineering part — the permission prompt happens on a screen with nothing else going on, so the failure UI has room to explain itself.

## Declarative, not the data router

```tsx
<Routes>
  <Route path="/" element={<HomePage />} />
  <Route path="/:roomId" element={<LobbyPage />} />
  <Route path="/:roomId/call" element={<RoomPage />} />
  <Route path="*" element={<NotFoundPage />} />
</Routes>
```

React Router's `createBrowserRouter` adds loaders, actions and deferred data. All of that machinery exists to coordinate _fetching a document_ with _navigating to it_. A meeting is a live socket, not a document — there is nothing to load before the route renders. Using the data router here would be ceremony with no payoff.

Choose the data router when navigation and data fetching are coupled. Here they are not.

## Where to split the bundle

```tsx
const RoomPage = lazy(() => import('./routes/room-page').then((m) => ({ default: m.RoomPage })));
```

`HomePage` stays eager; the lobby and meeting are lazy. That is not cargo-culted code splitting — it follows from what each route needs. The home page is a form. The meeting pulls in Motion, Radix and the whole WebRTC layer, and a visitor who never joins a call should not download any of it.

In this project that moved the initial bundle from about 560 kB to about 333 kB.

Note the `.then()` — the modules use named exports, and `lazy` requires a module with a `default`.

## Common mistakes

- Importing from `react-router-dom`. In v7+ everything is exported from `react-router`.
- Splitting every route reflexively. A split has a cost: an extra request and a loading state. Split where the payload difference is real.
- Forgetting a `*` route, so a typo renders a blank page rather than a 404.

## Challenge

Add a prefetch: when the lobby mounts, start downloading the meeting chunk in the background so `Join now` is instant. `import()` returns a cached promise, so calling it early is all it takes. Measure the difference with devtools throttled to Slow 3G.

## AI prompt

> Compare React Router's declarative `<Routes>` API with `createBrowserRouter` for a real-time application where the main screen holds a WebSocket and several `RTCPeerConnection`s rather than fetched data.
>
> Address specifically: what loaders and actions give you that `useEffect` does not; how each API behaves when a user navigates away mid-connection and how cleanup is guaranteed; and whether `<ScrollRestoration>` and blocking navigation (`useBlocker`) are worth the migration. Then give me a concrete rule of thumb for choosing between them.

## Summary

- Three routes, and the lobby is one of them for real product reasons
- The data router solves a problem this app does not have
- Split where the payload difference is large — the meeting, not the form
- `react-router`, not `react-router-dom`

**Next:** state management, and the Zustand selector that will bite you.
