---
id: frontend-06
track: frontend
order: 6
title: State with Zustand, and the selector that breaks everything
duration: 25
difficulty: intermediate
summary: What belongs in a store, what must never go in one, and the identity bug that produces "Maximum update depth exceeded".
objectives:
  - Decide what belongs in global state versus a ref
  - Write selectors that do not cause unnecessary re-renders
  - Diagnose the infinite render loop caused by a selector returning a new object
---

## What goes in the store, and what must not

The most important decision in this app's state layer is what is **excluded**: `RTCPeerConnection` objects and the WebSocket.

Those are mutable, stateful browser objects with their own lifecycles and explicit teardown. Putting them in a store invites components to re-render when a connection's internals change, and invites React to hold references to things that must be closed. They live in refs inside the hooks that own them.

The store holds the _description_ of the meeting — who is here, what they are publishing, what has been said. That is what the UI renders.

`MediaStream` is the deliberate exception: it is an opaque handle passed straight to a `<video>` element, and every tile needs to look one up by peer id.

```mermaid
graph TD
    subgraph "Zustand store — rendered"
        P[peers] --- M[messages] --- Q[peerQuality] --- S[remoteStreams]
    end
    subgraph "Refs — never rendered"
        PC[RTCPeerConnection map] --- WS[WebSocket] --- T[timers]
    end
    PC -.->|onTrack| S
    WS -.->|onMessage| P
```

## The bug that will cost you an afternoon

```ts
export const selectPeerList = (state) => Object.values(state.peers);
```

```tsx
const peers = useMeetingStore(selectPeerList); // 💥
```

`Object.values()` builds a **new array every call**. Zustand compares the selector result with `Object.is`, so a new array is always "changed": the component re-renders, which re-runs the selector, which builds another new array. React eventually gives up:

```text
Error: Maximum update depth exceeded.
```

The stack trace points at `useSyncExternalStore` internals and tells you nothing about your selector. TypeScript cannot catch it. A unit test on the store will not catch it. It appears the moment the component mounts.

The fix:

```tsx
import { useShallow } from 'zustand/react/shallow';

const peers = useMeetingStore(useShallow(selectPeerList));
```

`useShallow` compares element by element, so an unchanged list compares equal.

**Rule:** any selector that constructs a value — `Object.values`, `.map`, `.filter`, an object literal — needs `useShallow`. A selector that returns a stored reference (`state.peers`) does not.

## Subscribe narrowly

```tsx
const { peers, messages } = useMeetingStore(); // re-renders on every change
const peers = useMeetingStore((s) => s.peers); // re-renders when peers change
```

The first form subscribes the component to the entire store, so a single keystroke in the chat box re-renders every video tile. In a video app that is not a micro-optimisation — a re-rendered `<video>` can drop frames.

## Removal must clean every map

```ts
removePeer: (peerId) =>
  set((state) => {
    const { [peerId]: _p, ...peers } = state.peers;
    const { [peerId]: _s, ...remoteStreams } = state.remoteStreams;
    const { [peerId]: _q, ...peerQuality } = state.peerQuality;
    return {
      peers,
      remoteStreams,
      peerQuality,
      typingPeers: state.typingPeers.filter((id) => id !== peerId),
    };
  });
```

Miss one and you leak: an orphaned `MediaStream` keeps decoding for the rest of the meeting.

## Bound collections

```ts
messages: [...state.messages, message].slice(-500);
```

An unbounded transcript in a long meeting is a slow leak _and_ a list React must reconcile on every new message.

## Common mistakes

- A constructing selector without `useShallow`
- Destructuring the whole store out of habit
- Storing a `RTCPeerConnection` "just to inspect it in devtools"
- Persisting a store that holds a `MediaStream` or an access token

## Challenge

Add a `dominantSpeaker` derived value. Use the Web Audio API (`AudioContext` + `AnalyserNode`) to measure each remote stream's volume, and select the loudest over a rolling window. Getting this right requires thinking carefully about where the analysis loop lives — it must not be in the store, and it must not re-render on every frame.

## AI prompt

> In Zustand v5, explain precisely why a selector returning `Object.values(state.someRecord)` causes an infinite render loop, in terms of `useSyncExternalStore`'s `getSnapshot` contract and `Object.is` comparison.
>
> Then compare four fixes: `useShallow`, a custom `equalityFn`, memoising the derived array inside the store on write, and restructuring the state so the array _is_ the stored shape. For each: runtime cost, how it behaves when one item in the collection changes, and how it interacts with React 19 concurrent rendering. Recommend one for a list of up to eight items that changes a few times per minute.

## Summary

- Connections and sockets belong in refs; the description of the meeting belongs in the store
- A selector that builds a value needs `useShallow` — otherwise you get an infinite loop
- Subscribe to the narrowest slice you render
- Removing a peer must clear every map keyed by its id

**Next:** talking to the API, and why the client re-validates responses.
