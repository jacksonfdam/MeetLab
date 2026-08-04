---
id: backend-14
track: backend
order: 14
title: The signaling protocol as a typed contract
duration: 25
difficulty: intermediate
summary: Discriminated unions, exhaustive switches, and the frame-decoding bug that only appears under load.
objectives:
  - Model the protocol as a discriminated union validated at the boundary
  - Get compile errors when a new message type is unhandled
  - Decode WebSocket frames correctly, including fragmented ones
---

## Two rules

**1. Every message is a discriminated union member keyed on `type`.** That gives exhaustive `switch` statements on both ends — add a message and the compiler points at every place that must handle it.

**2. Every message is validated at the boundary.** The server never trusts a client, and — importantly — the client never trusts the server either. A compromised or simply buggy server should not be able to put the frontend into an impossible state.

```ts
export const clientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ping') }),
  z.object({
    type: z.literal('offer'),
    to: participantIdSchema,
    description: sessionDescriptionSchema,
  }),
  z.object({ type: z.literal('chat'), text: chatTextSchema }),
  // ...
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;
```

`z.discriminatedUnion` is not just `z.union` with extra steps: it reads the `type` field first and validates against only that member, so errors point at the right shape instead of listing every failure across nine alternatives.

## The exhaustiveness guard

```ts
default: {
  const unreachable: never = message;
  connection.log.error('unhandled message type', { message: unreachable });
  return;
}
```

If every case is handled, `message` is narrowed to `never` and this compiles. Add a message type to the protocol and forget to handle it, and the assignment fails to compile.

**This is the single highest-value line in the file.** It converts "we forgot to handle that" from a production bug into a build error.

## Parse, do not throw

```ts
function parseFrame<S extends z.ZodType>(schema: S, raw: string): ParseResult<z.infer<S>> {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Frame is not valid JSON.' };
  }

  const result = schema.safeParse(json);
  if (!result.success) return { ok: false, error: z.prettifyError(result.error) };
  return { ok: true, value: result.data };
}
```

Returning a result rather than throwing. Throwing across a socket `message` handler is how you end up with an unhandled rejection taking down the whole process because one client sent `}{`.

## The frame bug that only appears under load

```ts
function decodeFrame(data: RawData): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  return Buffer.from(data).toString('utf8');
}
```

`data.toString()` looks like it would do, and works in development — which is exactly what makes this nasty.

`RawData` is `Buffer | ArrayBuffer | Buffer[]`, and **the array case is real**: when a large message arrives fragmented across several TCP segments, `ws` hands you the chunks. `Array.prototype.toString` joins them **with a comma**, so a split frame silently becomes unparseable JSON.

And it only splits once messages get big enough — which for us means once an SDP payload gets big enough — which means only in calls with several participants. Perfect production-only bug.

## Errors are messages, not disconnects

```ts
const parsed = parseClientMessage(decodeFrame(data));
if (!parsed.ok) {
  connection.log.warn('rejected malformed frame', { reason: parsed.error });
  connection.sendError(ErrorCode.InvalidMessage, parsed.error);
  return;
}
```

A bad frame earns an `error` reply, not a disconnect. The usual cause is a client bug during a lesson, and dropping the socket makes it far harder to debug than a message in the console.

`z.prettifyError` produces something a developer can act on rather than a nested issue tree.

## Bound everything

```ts
export const MAX_SDP_LENGTH = 64_000;
export const MAX_CHAT_LENGTH = 2_000;
export const REACTION_EMOJIS = ['👍', '🎉', '❤️', '😂', '😮', '👏', '🙌', '🤔'] as const;
```

The reaction palette is fixed **server-side** so a malicious client cannot push arbitrary strings — including very long ones — into every other participant's DOM.

## Common mistakes

- `z.union` where `z.discriminatedUnion` belongs
- No `never` guard, so new message types are silently ignored
- `data.toString()` on `RawData`
- Disconnecting on a malformed frame

## Challenge

Add a `raise-hand` message end to end. Notice that after adding it to the union, the backend's `switch` fails to compile _and_ the frontend's `handleMessage` fails to compile — both pointing exactly at the code you must write. That is the design working.

## AI prompt

> Compare four ways to define a bidirectional WebSocket protocol in TypeScript: Zod discriminated unions validated at runtime, plain TypeScript types with no runtime validation, Protocol Buffers, and tRPC subscriptions.
>
> Evaluate each on: wire size, validation cost per message, whether the client and server can be versioned independently, and developer ergonomics when adding a message type. Then explain how to evolve a Zod-based protocol without breaking older clients — additive fields, optional fields, and when a version negotiation handshake becomes necessary.

## Summary

- Discriminated unions plus a `never` guard turn missed cases into build errors
- Parse into a result; never throw inside a socket handler
- `RawData` can be `Buffer[]` — comma-joining a fragmented frame is a production-only bug
- Malformed input earns an error reply, not a disconnect

**Next:** the relay itself.
