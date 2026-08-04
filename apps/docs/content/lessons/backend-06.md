---
id: backend-06
track: backend
order: 6
title: Modelling rooms and participants
duration: 20
difficulty: intermediate
summary: A domain object that knows nothing about HTTP, and why media state must be sent rather than inferred.
objectives:
  - Model a room as a plain object with no transport knowledge
  - Derive types from Zod schemas instead of declaring them twice
  - Understand why mute cannot be detected from a stream
---

## Keep the domain ignorant

```ts
export class Room {
  join(participantId: string, displayName: string, now: number): JoinResult {
    /* ... */
  }
  leave(participantId: string, now: number): Participant | undefined {
    /* ... */
  }
  listPeers(exceptId: string): Participant[] {
    /* ... */
  }
}
```

No `Request`, no `WebSocket`, no JSON. `Room` answers questions about _who is in a meeting_; it has no opinion about how they got there.

That is what makes the rules testable without opening a socket, and what makes the eventual swap to a Redis-backed store a matter of reimplementing one interface rather than rewriting the server.

Note `now` is a **parameter**, not `Date.now()` inside. A domain object that reads the clock is a domain object you cannot test deterministically.

## Types derived from schemas

```ts
export const participantSchema = z.object({
  id: participantIdSchema,
  displayName: displayNameSchema,
  joinedAt: z.number().int().nonnegative(),
  media: mediaStateSchema,
  isHost: z.boolean(),
});

export type Participant = z.infer<typeof participantSchema>;
```

A hand-written `type Participant = {...}` is erased at build time and gives you nothing at the network boundary, where the data actually arrives from a machine you do not control. Deriving the type from the schema means the compile-time shape and the runtime check can never drift.

## Media state must be sent, not inferred

```ts
export const mediaStateSchema = z.object({
  audio: z.boolean(),
  video: z.boolean(),
  screen: z.boolean(),
});
```

This is the important idea in this lesson. **A muted microphone still produces a live audio track.** `track.enabled = false` does not remove it — it transmits silence.

So the receiving end has no reliable way to detect mute from the stream alone. "Is the audio quiet?" is not the same question as "did they mute?", and treating them as the same gives you a mute indicator that flickers whenever someone stops talking.

The intent has to travel over the signaling channel as explicit state.

## Room codes people can say out loud

```ts
const ALPHABET = 'bcdfghjklmnpqrstvwxyz'; // no vowels
export const ROOM_ID_PATTERN = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;
```

Two decisions:

- **Letters only, no digits.** People read these aloud on phone calls, and "0 or O", "1 or l" are exactly the ambiguities you do not want.
- **No vowels.** Makes accidentally generating a real — possibly rude — word essentially impossible. A meeting code that spells something unfortunate is a support ticket.

`crypto.getRandomValues`, not `Math.random`: a room code is a bearer capability, and anyone who guesses it walks into the meeting.

## The first person is the host

```ts
isHost: this.participants.size === 0,
```

Simple, and it means room creation and room joining share one code path.

## Common mistakes

- Importing `Request` into a domain file
- Declaring types separately from schemas
- Inferring mute from audio levels
- `Math.random()` for anything a stranger could guess

## Challenge

Add a `raisedHand: boolean` to `MediaState` and make it propagate. Then notice that "media state" is now the wrong name for the concept, and decide whether to rename it or to introduce a separate `presence` message — a genuine modelling decision with arguments both ways.

## AI prompt

> I am modelling a video meeting room in TypeScript. Compare three approaches: a class with private state and methods, a plain object with pure functions, and an event-sourced model where the room is a fold over a message log.
>
> Evaluate each for: testability, ease of moving to a distributed store like Redis, ability to reconstruct state after a server restart, and the complexity cost. Then recommend one for a single-instance server that will _eventually_ need to scale horizontally, and say what the migration would look like.

## Summary

- Domain objects know nothing about transport, and take `now` as a parameter
- Derive types from schemas so they cannot drift
- Mute is intent and must be sent — a muted track is still a live track
- Room codes are spoken; design them for ears, and generate them securely

**Next:** where rooms live, and the leak if you forget the reaper.
