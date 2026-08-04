import { z } from 'zod';
import { displayNameSchema, participantSchema, roomIdSchema, roomSummarySchema } from './domain.js';

/**
 * The REST surface.
 *
 * Only three things happen over HTTP: create a room, look one up, and exchange
 * a display name for an access token. Everything time-sensitive happens over
 * the WebSocket instead.
 *
 * Why split it at all? Because room creation is a one-shot request/response
 * with no ongoing state, and modelling it as a socket message would mean the
 * client has to open a socket before it knows whether the room exists. HTTP
 * gives us cacheable, linkable, curl-able semantics for the parts that suit
 * them, and we pay the socket cost only once the user actually joins.
 */

/* ---- POST /api/rooms ---------------------------------------------------- */

export const createRoomRequestSchema = z.object({
  displayName: displayNameSchema,
});

export type CreateRoomRequest = z.infer<typeof createRoomRequestSchema>;

export const joinResponseSchema = z.object({
  room: roomSummarySchema,
  participant: participantSchema,
  /** Short-lived JWT. Presented as `?token=` on the WebSocket upgrade. */
  accessToken: z.string().min(1),
  /** Absolute WebSocket URL the client should connect to. */
  socketUrl: z.string(),
});

export type JoinResponse = z.infer<typeof joinResponseSchema>;

/* ---- POST /api/rooms/:roomId/join --------------------------------------- */

export const joinRoomRequestSchema = z.object({
  displayName: displayNameSchema,
});

export type JoinRoomRequest = z.infer<typeof joinRoomRequestSchema>;

export const roomParamsSchema = z.object({
  roomId: roomIdSchema,
});

export type RoomParams = z.infer<typeof roomParamsSchema>;

/* ---- GET /api/rooms/:roomId --------------------------------------------- */

export const roomLookupResponseSchema = z.object({
  room: roomSummarySchema,
  /** False when the room is at capacity — lets the UI say so before joining. */
  joinable: z.boolean(),
});

export type RoomLookupResponse = z.infer<typeof roomLookupResponseSchema>;

/* ---- GET /api/health ----------------------------------------------------- */

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  uptimeSeconds: z.number().nonnegative(),
  rooms: z.number().int().nonnegative(),
  participants: z.number().int().nonnegative(),
  version: z.string(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

/* ---- Errors -------------------------------------------------------------- */

/**
 * One error shape for the entire API.
 *
 * A client that has to guess whether a failure is `{ error }`, `{ message }`
 * or `{ errors: [...] }` will end up rendering "[object Object]" to a user
 * eventually. One shape, always.
 */
export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    /** Field-level detail for validation failures. */
    details: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  }),
});

export type ApiError = z.infer<typeof apiErrorSchema>;
