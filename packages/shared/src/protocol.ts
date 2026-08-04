import { z } from 'zod';
import { MAX_CHAT_LENGTH, MAX_SDP_LENGTH, REACTION_EMOJIS, ErrorCode } from './constants.js';
import {
  displayNameSchema,
  mediaStateSchema,
  participantIdSchema,
  participantSchema,
  roomIdSchema,
} from './domain.js';

/**
 * The signaling protocol.
 *
 * WebRTC deliberately does not specify how two browsers exchange the metadata
 * they need to connect. It defines the *media* path and leaves the
 * *introduction* to you. This file is that introduction, written down.
 *
 * Two rules shape everything below:
 *
 * 1. Every message is a discriminated union member keyed on `type`. That gives
 *    exhaustive `switch` statements on both ends — add a message and the
 *    compiler points at every place that must handle it.
 * 2. Every message is validated at the boundary with Zod. The server never
 *    trusts a client, and — importantly — the client never trusts the server
 *    either. A compromised or simply buggy server should not be able to put
 *    the frontend into an impossible state.
 */

/* ------------------------------------------------------------------------ */
/* WebRTC payloads                                                           */
/* ------------------------------------------------------------------------ */

/**
 * Mirrors the browser's `RTCSessionDescriptionInit`. We redeclare it instead of
 * importing the DOM type because this package is consumed by the server too,
 * where `lib.dom` is not available.
 */
export const sessionDescriptionSchema = z.object({
  type: z.enum(['offer', 'answer', 'pranswer', 'rollback']),
  sdp: z.string().min(1).max(MAX_SDP_LENGTH),
});

export type SessionDescription = z.infer<typeof sessionDescriptionSchema>;

/**
 * Mirrors `RTCIceCandidateInit`.
 *
 * `sdpMid` and `sdpMLineIndex` are nullable *and* optional, which looks like
 * belt and braces but is not: the end-of-candidates signal is an empty
 * candidate string, and different browsers have historically represented the
 * surrounding fields as `null` or as absent. Accepting both is what makes
 * cross-browser calls work.
 */
export const iceCandidateSchema = z.object({
  candidate: z.string().max(2_048),
  sdpMid: z.string().max(64).nullish(),
  sdpMLineIndex: z.number().int().nonnegative().nullish(),
  usernameFragment: z.string().max(256).nullish(),
});

export type IceCandidate = z.infer<typeof iceCandidateSchema>;

/* ------------------------------------------------------------------------ */
/* Client -> Server                                                          */
/* ------------------------------------------------------------------------ */

const chatTextSchema = z.string().trim().min(1).max(MAX_CHAT_LENGTH);

/**
 * Relayed messages carry an explicit `to`. The server is a dumb switch: it
 * checks that the recipient is in the same room and forwards, stamping the
 * sender's id itself. The sender is never taken from the client payload —
 * otherwise any participant could impersonate any other.
 */
export const clientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ping') }),

  z.object({
    type: z.literal('offer'),
    to: participantIdSchema,
    description: sessionDescriptionSchema,
  }),

  z.object({
    type: z.literal('answer'),
    to: participantIdSchema,
    description: sessionDescriptionSchema,
  }),

  z.object({
    type: z.literal('ice-candidate'),
    to: participantIdSchema,
    candidate: iceCandidateSchema,
  }),

  z.object({ type: z.literal('media-state'), state: mediaStateSchema }),

  z.object({ type: z.literal('chat'), text: chatTextSchema }),

  z.object({ type: z.literal('reaction'), emoji: z.enum(REACTION_EMOJIS) }),

  z.object({ type: z.literal('typing'), isTyping: z.boolean() }),

  z.object({ type: z.literal('leave') }),
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;
export type ClientMessageType = ClientMessage['type'];

/* ------------------------------------------------------------------------ */
/* Server -> Client                                                          */
/* ------------------------------------------------------------------------ */

export const chatMessageSchema = z.object({
  id: z.uuid(),
  from: participantIdSchema,
  fromName: displayNameSchema,
  text: chatTextSchema,
  /** Unix epoch milliseconds, stamped by the server. */
  at: z.number().int().nonnegative(),
});

export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const serverMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('pong') }),

  /**
   * Sent once, immediately after the socket is accepted. `peers` is the list
   * of participants *already* in the room, which is what tells the newcomer
   * whom to call. The newcomer is always the one who sends the offers — see
   * the "polite peer" discussion in lesson integration-02.
   */
  z.object({
    type: z.literal('welcome'),
    self: participantSchema,
    peers: z.array(participantSchema),
    roomId: roomIdSchema,
    /** ICE servers the client should use. Delivered at runtime so TURN
     *  credentials can be rotated without shipping a new frontend. */
    iceServers: z.array(
      z.object({
        urls: z.union([z.string(), z.array(z.string())]),
        username: z.string().optional(),
        credential: z.string().optional(),
      }),
    ),
  }),

  z.object({ type: z.literal('peer-joined'), peer: participantSchema }),

  z.object({
    type: z.literal('peer-left'),
    peerId: participantIdSchema,
    reason: z.enum(['left', 'disconnected', 'timeout']),
  }),

  z.object({
    type: z.literal('offer'),
    from: participantIdSchema,
    description: sessionDescriptionSchema,
  }),

  z.object({
    type: z.literal('answer'),
    from: participantIdSchema,
    description: sessionDescriptionSchema,
  }),

  z.object({
    type: z.literal('ice-candidate'),
    from: participantIdSchema,
    candidate: iceCandidateSchema,
  }),

  z.object({
    type: z.literal('media-state'),
    peerId: participantIdSchema,
    state: mediaStateSchema,
  }),

  z.object({ type: z.literal('chat'), message: chatMessageSchema }),

  z.object({
    type: z.literal('reaction'),
    id: z.uuid(),
    from: participantIdSchema,
    fromName: displayNameSchema,
    emoji: z.enum(REACTION_EMOJIS),
    at: z.number().int().nonnegative(),
  }),

  z.object({
    type: z.literal('typing'),
    from: participantIdSchema,
    isTyping: z.boolean(),
  }),

  z.object({
    type: z.literal('error'),
    code: z.enum(Object.values(ErrorCode) as [ErrorCode, ...ErrorCode[]]),
    message: z.string().max(512),
    /** Set when the error was caused by a specific inbound message. */
    inReplyTo: z.string().max(64).optional(),
  }),
]);

export type ServerMessage = z.infer<typeof serverMessageSchema>;
export type ServerMessageType = ServerMessage['type'];

/** Narrow a `ServerMessage` union member by its `type`. */
export type ServerMessageOf<T extends ServerMessageType> = Extract<ServerMessage, { type: T }>;

/** Narrow a `ClientMessage` union member by its `type`. */
export type ClientMessageOf<T extends ClientMessageType> = Extract<ClientMessage, { type: T }>;

/* ------------------------------------------------------------------------ */
/* Parsing helpers                                                           */
/* ------------------------------------------------------------------------ */

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * Parse a raw WebSocket frame into a validated message.
 *
 * Returns a result object rather than throwing. Throwing across a socket
 * `message` handler is how you end up with an unhandled rejection taking down
 * the whole process because one client sent `}{`.
 */
function parseFrame<S extends z.ZodType>(schema: S, raw: string): ParseResult<z.infer<S>> {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Frame is not valid JSON.' };
  }

  const result = schema.safeParse(json);
  if (!result.success) {
    return { ok: false, error: z.prettifyError(result.error) };
  }
  return { ok: true, value: result.data };
}

/** Validate a frame received by the server from a client. */
export function parseClientMessage(raw: string): ParseResult<ClientMessage> {
  return parseFrame(clientMessageSchema, raw);
}

/** Validate a frame received by the client from the server. */
export function parseServerMessage(raw: string): ParseResult<ServerMessage> {
  return parseFrame(serverMessageSchema, raw);
}

/** Serialise a message for the wire. Typed so you cannot send a stray shape. */
export function encodeClientMessage(message: ClientMessage): string {
  return JSON.stringify(message);
}

export function encodeServerMessage(message: ServerMessage): string {
  return JSON.stringify(message);
}
