import { z } from 'zod';
import { MAX_DISPLAY_NAME_LENGTH } from './constants.js';

/**
 * Core domain vocabulary.
 *
 * Everything here is derived from a Zod schema rather than declared as a bare
 * TypeScript type. That is intentional: a `type Participant = { ... }` is
 * erased at build time and gives you nothing at the network boundary, where
 * the data actually arrives from a machine you do not control. Deriving the
 * type from the schema means the compile-time shape and the runtime check can
 * never drift apart.
 */

/**
 * Room ids are human-speakable, in the style of `abc-defg-hij`. The format is
 * not decoration: people read these aloud on phone calls. Lowercase letters
 * only — no digits — because "0 or O" and "1 or l" are exactly the ambiguities
 * you do not want in something spoken.
 */
export const ROOM_ID_PATTERN = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;

export const roomIdSchema = z
  .string()
  .regex(ROOM_ID_PATTERN, { error: 'Room codes look like "abc-defg-hij".' });

export const participantIdSchema = z.uuid();

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, { error: 'Please enter a name.' })
  .max(MAX_DISPLAY_NAME_LENGTH, {
    error: `Names are limited to ${String(MAX_DISPLAY_NAME_LENGTH)} characters.`,
  });

/**
 * What a participant is currently publishing.
 *
 * Tracked as explicit state rather than inferred from the media stream. A muted
 * microphone still produces a live audio track — `track.enabled = false` does
 * not remove it — so the receiving end has no reliable way to detect mute from
 * the stream alone. The intent has to travel over the signaling channel.
 */
export const mediaStateSchema = z.object({
  audio: z.boolean(),
  video: z.boolean(),
  screen: z.boolean(),
});

export type MediaState = z.infer<typeof mediaStateSchema>;

export const DEFAULT_MEDIA_STATE: MediaState = {
  audio: true,
  video: true,
  screen: false,
};

export const participantSchema = z.object({
  id: participantIdSchema,
  displayName: displayNameSchema,
  /** Unix epoch milliseconds. */
  joinedAt: z.number().int().nonnegative(),
  media: mediaStateSchema,
  /** True for the participant who created the room. */
  isHost: z.boolean(),
});

export type Participant = z.infer<typeof participantSchema>;

export const roomSummarySchema = z.object({
  id: roomIdSchema,
  /** Unix epoch milliseconds. */
  createdAt: z.number().int().nonnegative(),
  participantCount: z.number().int().nonnegative(),
});

export type RoomSummary = z.infer<typeof roomSummarySchema>;

/**
 * The claims we put in the access token.
 *
 * `sub` is the participant id and `room` scopes the token to a single room, so
 * a token minted for one room cannot be replayed against another. Both are
 * checked on every socket upgrade.
 */
export const accessTokenClaimsSchema = z.object({
  sub: participantIdSchema,
  room: roomIdSchema,
  name: displayNameSchema,
  isHost: z.boolean(),
});

export type AccessTokenClaims = z.infer<typeof accessTokenClaimsSchema>;
