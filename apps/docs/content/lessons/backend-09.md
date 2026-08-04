---
id: backend-09
track: backend
order: 9
title: The room REST endpoints
duration: 15
difficulty: beginner
summary: Three endpoints, correct status codes, and routers as factories.
objectives:
  - Implement create, look up and join
  - Choose status codes that mean something to a client
  - Build routers that take their dependencies as arguments
---

## The surface

| Method | Path                      | Purpose                             | Success       |
| ------ | ------------------------- | ----------------------------------- | ------------- |
| `POST` | `/api/rooms`              | Create a room and admit the creator | `201 Created` |
| `GET`  | `/api/rooms/:roomId`      | Does it exist? Is it joinable?      | `200 OK`      |
| `POST` | `/api/rooms/:roomId/join` | Get a token for an existing room    | `200 OK`      |

`201` on create, `200` on join. Not decoration: a client can distinguish "you made this" from "you joined an existing one" without inspecting the body.

## A factory, again

```ts
export function createRoomsRouter(rooms: RoomService): Router {
  const router = Router();
  // ...
  return router;
}
```

A module that imports a singleton service cannot be tested against a throwaway store. A factory can.

## Handlers stay tiny

```ts
router.post(
  '/',
  createLimiter,
  withBody(createRoomRequestSchema, (body, _req, res) => {
    res.status(201).json(rooms.createRoom(body.displayName));
  }),
);
```

Three lines of real work. If a handler grows a branch, the branch belongs in the service.

## Why lookup exists at all

`GET /api/rooms/:roomId` seems redundant — join would fail anyway. It exists so the frontend can distinguish three cases _before_ asking for camera permission:

```json
{
  "room": { "id": "abc-defg-hij", "createdAt": 1735689600000, "participantCount": 3 },
  "joinable": true
}
```

- **404** — the code is wrong or the meeting ended
- **`joinable: false`** — it exists but is full
- **200 and joinable** — proceed

Without it, a user grants camera permission and _then_ learns the meeting does not exist.

## Throttle the unauthenticated one

```ts
const createLimiter = rateLimit({ limit: 10, windowMs: 60_000 });
router.post('/', createLimiter, ...);
```

Room creation is unauthenticated and allocates server memory, so it is the endpoint that genuinely needs a throttle. Ten a minute is far more than a human needs and far less than a script can do damage with.

Join and lookup are not throttled here — they do not allocate.

## Common mistakes

- `200` for everything, so the client cannot tell create from join
- Routers importing singletons
- No lookup endpoint, so failures surface after the permission prompt
- Rate limiting everything, including cheap reads

## Challenge

Add `DELETE /api/rooms/:roomId` that ends a meeting, restricted to the host. You will need to authenticate the request — which means accepting the access token over HTTP for the first time. Decide between an `Authorization` header and a body field, and justify it.

## AI prompt

> Design the REST surface for a video meeting service. Beyond create/lookup/join, consider: scheduled meetings, recurring rooms, participant limits per room, and a host ending a meeting for everyone.
>
> For each endpoint give the method, path, status codes for every outcome, idempotency characteristics, and whether it is safe to retry. Then explain which of these should be REST at all versus WebSocket commands, and give me the rule you used to decide.

## Summary

- `201` for create, `200` for join — the difference is information
- Routers as factories keep tests isolated
- Lookup exists so failures happen before the permission prompt
- Throttle what is unauthenticated and allocating

**Next:** health checks.
