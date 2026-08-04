---
id: backend-05
track: backend
order: 5
title: Validating input with Zod
duration: 20
difficulty: intermediate
summary: A validated request is a typed request — and the boundary is the only place that is true.
objectives:
  - Validate body and params as middleware that narrows types
  - Return field-level detail a form can render
  - Understand why validation belongs at the boundary and nowhere else
---

## The real benefit

It is not that validation saves typing. It is that **a validated request is a typed request**.

```ts
export function withBody<S extends z.ZodType>(
  schema: S,
  handler: (body: z.infer<S>, req: Request, res: Response) => void | Promise<void>,
): RequestHandler {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      next(new BadRequestError('Request body is invalid.', toDetails(result.error)));
      return;
    }
    void Promise.resolve(handler(result.data, req, res)).catch(next);
  };
}
```

The handler's `body` parameter is `z.infer<S>` — full stop. No optional chaining, no casts, no `if (!body.displayName)`. Anything that did not match never reached the handler.

Note we hand the parsed value to a callback rather than overwriting `req.body`. The types stay honest, and the raw payload remains available for logging.

## Field-level detail

```ts
function toDetails(error: z.ZodError): ErrorDetail[] {
  return error.issues.map((issue) => ({
    path: issue.path.join('.') || '(root)',
    message: issue.message,
  }));
}
```

```json
{
  "error": {
    "code": "BAD_REQUEST",
    "details": [{ "path": "displayName", "message": "Please enter a name." }]
  }
}
```

A form can now highlight the offending field. `{ "error": "invalid input" }` forces the client to guess.

Which means the schema's messages are **user-facing copy**, and should be written as such:

```ts
z.string().trim().min(1, { error: 'Please enter a name.' });
```

Not "String must contain at least 1 character(s)".

## Route params are input too

```ts
router.post(
  '/:roomId/join',
  withParamsAndBody(roomParamsSchema, joinRoomRequestSchema, (input, _req, res) => {
    res.json(rooms.joinRoom(input.params.roomId, input.body.displayName));
  }),
);
```

`:roomId` comes from the URL bar. It is exactly as untrusted as the body.

## Normalise before validating

```ts
router.param('roomId', (req, _res, next, value: string) => {
  req.params.roomId = normalizeRoomId(value);
  next();
});
```

`router.param` runs once, after the route matches and before any handler, for every route with a `:roomId`. Normalisation cannot be forgotten on a route added later.

Normalising _before_ validating is what lets a strict regex coexist with liberal input.

## Bound everything

Every string in the protocol has a maximum length. Not pedantry — an unbounded string is an unbounded allocation on an unauthenticated endpoint.

## Common mistakes

- Validating in the handler instead of before it
- Returning a single message for a multi-field failure
- Trusting route params because they "come from your own links"
- Default Zod messages shown to users

## Challenge

Add a `POST /api/rooms/:roomId/report` endpoint accepting a reason from a fixed set plus optional free text. Write the schema so an unknown reason produces a field-level error naming the valid options — good error messages are a design exercise, not an afterthought.

## AI prompt

> Compare Zod 4, Valibot and TypeBox for validating HTTP input in a TypeScript API: bundle size, runtime performance on hot paths, type inference quality, JSON Schema interoperability, and error message ergonomics.
>
> Then show how to derive an OpenAPI 3.1 document from Zod schemas so the API documentation cannot drift from validation. Include how to express the same schema for a request body and for a WebSocket message payload without duplicating it.

## Summary

- Validation at the boundary makes the handler's input genuinely typed
- Field-level details let a form point at the problem
- Params are input; normalise with `router.param`, then validate
- Every string needs a maximum length

**Next:** modelling the domain.
