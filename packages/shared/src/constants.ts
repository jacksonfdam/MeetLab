/**
 * Protocol-wide constants.
 *
 * These live in the shared package rather than in either app because both
 * sides must agree on them exactly. A heartbeat interval that the client and
 * server disagree about does not fail loudly — it fails as mysterious
 * disconnections twenty seconds into a call, which is far worse.
 */

/** How often the client sends a `ping`. */
export const HEARTBEAT_INTERVAL_MS = 15_000;

/**
 * How long the server waits for a `ping` before assuming the socket is dead.
 * Deliberately more than 2x the interval: a single dropped packet on a mobile
 * network should not end the call.
 */
export const HEARTBEAT_TIMEOUT_MS = 40_000;

/** Upper bound on participants in a mesh room. See lesson backend-18 on why. */
export const MAX_PARTICIPANTS_PER_ROOM = 8;

/** Longest chat message we accept, in characters. */
export const MAX_CHAT_LENGTH = 2_000;

/** Longest display name we accept, in characters. */
export const MAX_DISPLAY_NAME_LENGTH = 32;

/**
 * An SDP blob for a call with several media sections is routinely 8-15 KB.
 * 64 KB leaves generous headroom while still bounding memory per message.
 */
export const MAX_SDP_LENGTH = 64_000;

/** How long a room lives with nobody in it before it is reaped. */
export const EMPTY_ROOM_TTL_MS = 60_000;

/** Lifetime of the JWT minted when a participant joins a room. */
export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60 * 4;

/**
 * The reaction palette. Fixed server-side so a malicious client cannot push
 * arbitrary strings — including very long ones — into every other participant's
 * DOM.
 */
export const REACTION_EMOJIS = ['👍', '🎉', '❤️', '😂', '😮', '👏', '🙌', '🤔'] as const;

export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

/**
 * WebSocket close codes in the application-private range (4000-4999).
 * The browser surfaces these to `onclose`, which lets the client distinguish
 * "you were kicked" from "the network died" and decide whether to reconnect.
 */
export const CloseCode = {
  /** Token missing, malformed, or expired. Do not retry without a new token. */
  Unauthorized: 4001,
  /** Room is full. Retrying immediately will not help. */
  RoomFull: 4002,
  /** The referenced room does not exist. */
  RoomNotFound: 4003,
  /** Client sent something that failed schema validation. */
  ProtocolViolation: 4004,
  /** No heartbeat within HEARTBEAT_TIMEOUT_MS. Reconnecting is appropriate. */
  HeartbeatTimeout: 4005,
  /** Same participant opened a second socket; the older one is closed. */
  ReplacedByNewSession: 4006,
  /** Server is shutting down. Reconnect after a backoff. */
  ServerShuttingDown: 4007,
} as const;

export type CloseCode = (typeof CloseCode)[keyof typeof CloseCode];

/** Close codes where reconnecting with the same token is pointless. */
export const TERMINAL_CLOSE_CODES: readonly number[] = [
  CloseCode.Unauthorized,
  CloseCode.RoomFull,
  CloseCode.RoomNotFound,
  CloseCode.ReplacedByNewSession,
];

/** Application-level error codes carried inside `error` messages. */
export const ErrorCode = {
  InvalidMessage: 'INVALID_MESSAGE',
  UnknownPeer: 'UNKNOWN_PEER',
  RoomFull: 'ROOM_FULL',
  RoomNotFound: 'ROOM_NOT_FOUND',
  RateLimited: 'RATE_LIMITED',
  NotInRoom: 'NOT_IN_ROOM',
  Internal: 'INTERNAL',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];
