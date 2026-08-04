import {
  MAX_PARTICIPANTS_PER_ROOM,
  generateParticipantId,
  type JoinResponse,
  type RoomLookupResponse,
} from '@meetlab/shared';
import { signAccessToken } from '../auth/tokens.js';
import type { RoomStore } from '../domain/room-registry.js';
import { ConflictError, NotFoundError } from '../lib/errors.js';

/**
 * Room use cases, independent of HTTP.
 *
 * The routes below this layer do three things and nothing else: validate
 * input, call a method here, and serialise the result. All the actual rules —
 * who becomes host, when a room is full, what a join token contains — live
 * here, where they can be tested by calling a function.
 *
 * The payoff shows up the first time you need a second entry point. Adding a
 * "create room" WebSocket command, or a CLI, or a scheduled job that
 * pre-provisions rooms, means calling `RoomService`; it does not mean
 * reimplementing the rules or faking an Express request object in a test.
 */
export class RoomService {
  private readonly store: RoomStore;
  private readonly resolveSocketUrl: () => string;

  /**
   * Dependencies are injected rather than imported. `RoomService` does not
   * know whether rooms live in a `Map` or in Redis, which is what lets the
   * tests hand it an in-memory store and lets production hand it something
   * else later without touching this file.
   */
  constructor(store: RoomStore, resolveSocketUrl: () => string) {
    this.store = store;
    this.resolveSocketUrl = resolveSocketUrl;
  }

  /**
   * Create a room and immediately place the caller in it.
   *
   * Creation and joining are one operation on purpose. If they were separate,
   * a client could create a room and never join, and the gap between the two
   * would be a window where a stranger with a lucky guess could take the host
   * slot.
   */
  createRoom(displayName: string, now: number = Date.now()): JoinResponse {
    const room = this.store.create(now);
    return this.admit(room.id, displayName, now);
  }

  joinRoom(roomId: string, displayName: string, now: number = Date.now()): JoinResponse {
    const room = this.store.get(roomId);
    if (!room) {
      throw new NotFoundError(`No meeting found with the code "${roomId}".`, 'ROOM_NOT_FOUND');
    }
    if (room.isFull) {
      throw new ConflictError(
        `This meeting is full (${String(MAX_PARTICIPANTS_PER_ROOM)} participants maximum).`,
        'ROOM_FULL',
      );
    }
    return this.admit(roomId, displayName, now);
  }

  lookupRoom(roomId: string): RoomLookupResponse {
    const room = this.store.get(roomId);
    if (!room) {
      throw new NotFoundError(`No meeting found with the code "${roomId}".`, 'ROOM_NOT_FOUND');
    }
    return { room: room.toSummary(), joinable: !room.isFull };
  }

  /**
   * Mint an identity and a token for a room that is known to exist.
   *
   * Note what does *not* happen here: the participant is not added to the
   * room. Membership begins when the WebSocket connects, not when the token is
   * issued. Otherwise a client that requests a token and then closes the tab
   * would occupy a seat until the reaper noticed — and with a cap of eight,
   * a handful of abandoned tabs would make the room unjoinable.
   */
  private admit(roomId: string, displayName: string, now: number): JoinResponse {
    const room = this.store.get(roomId);
    if (!room) {
      throw new NotFoundError(`No meeting found with the code "${roomId}".`, 'ROOM_NOT_FOUND');
    }

    const participantId = generateParticipantId();
    // The room is empty only before anyone has connected, so the first person
    // to request a token for a new room is the prospective host.
    const isHost = room.isEmpty;

    const accessToken = signAccessToken({
      sub: participantId,
      room: roomId,
      name: displayName,
      isHost,
    });

    return {
      room: room.toSummary(),
      participant: {
        id: participantId,
        displayName,
        joinedAt: now,
        media: { audio: true, video: true, screen: false },
        isHost,
      },
      accessToken,
      socketUrl: this.resolveSocketUrl(),
    };
  }
}
