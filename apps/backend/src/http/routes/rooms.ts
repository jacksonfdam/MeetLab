import {
  createRoomRequestSchema,
  joinRoomRequestSchema,
  normalizeRoomId,
  roomParamsSchema,
} from '@meetlab/shared';
import { Router } from 'express';
import type { RoomService } from '../../services/room-service.js';
import { rateLimit } from '../middleware/rate-limit.js';
import { withBody, withParams, withParamsAndBody } from '../middleware/validate.js';

/**
 * Room routes.
 *
 * Each handler does three things: hand validated input to the service, take
 * the result, serialise it. That is the target. If a handler grows a branch,
 * the branch almost certainly belongs in `RoomService`, where it can be tested
 * without an HTTP layer at all.
 *
 * The router is a factory that takes its dependencies as arguments rather than
 * a module that imports a singleton. Tests construct one over a throwaway
 * store; production constructs one in the composition root.
 */
export function createRoomsRouter(rooms: RoomService): Router {
  const router = Router();

  /**
   * Room codes are typed by hand and pasted out of chat apps that mangle them,
   * so normalise before validating: "ABC DEFG HIJ" and "abcdefghij" both
   * become "abc-defg-hij".
   *
   * `router.param` is the right hook for this. It runs once, after the route
   * matches and before any handler, for every route with a `:roomId` — so the
   * normalisation cannot be forgotten on a route added later.
   */
  router.param('roomId', (req, _res, next, value: string) => {
    req.params.roomId = normalizeRoomId(value);
    next();
  });

  /**
   * Creating a room is unauthenticated and allocates server memory, so it is
   * the one endpoint that genuinely needs a throttle. Ten a minute is far more
   * than a human needs and far less than a script can do damage with.
   */
  const createLimiter = rateLimit({ limit: 10, windowMs: 60_000 });

  router.post(
    '/',
    createLimiter,
    withBody(createRoomRequestSchema, (body, _req, res) => {
      const result = rooms.createRoom(body.displayName);
      res.status(201).json(result);
    }),
  );

  router.get(
    '/:roomId',
    withParams(roomParamsSchema, (params, _req, res) => {
      res.json(rooms.lookupRoom(params.roomId));
    }),
  );

  router.post(
    '/:roomId/join',
    withParamsAndBody(roomParamsSchema, joinRoomRequestSchema, (input, _req, res) => {
      const result = rooms.joinRoom(input.params.roomId, input.body.displayName);
      res.status(200).json(result);
    }),
  );

  return router;
}
