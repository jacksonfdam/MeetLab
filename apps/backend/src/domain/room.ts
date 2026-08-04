import {
  DEFAULT_MEDIA_STATE,
  MAX_PARTICIPANTS_PER_ROOM,
  type MediaState,
  type Participant,
  type RoomSummary,
} from '@meetlab/shared';

/**
 * A room, and the participants currently in it.
 *
 * This is deliberately a plain in-memory object with no knowledge of
 * WebSockets, Express, or JSON. It answers questions about *who is in a
 * meeting*; it has no opinion about how they got there. That separation is
 * what makes the rules below testable without opening a socket, and what makes
 * the eventual swap to a Redis-backed store (lesson backend-19) a matter of
 * reimplementing one interface rather than rewriting the server.
 */

export type JoinFailure = 'room-full' | 'already-present';

export type JoinResult =
  { ok: true; participant: Participant } | { ok: false; reason: JoinFailure };

export class Room {
  readonly id: string;
  readonly createdAt: number;

  private readonly participants = new Map<string, Participant>();

  /**
   * Timestamp at which the room became empty, or `null` while occupied.
   * The reaper uses this; see `RoomRegistry`.
   */
  private emptiedAt: number | null;

  constructor(id: string, now: number) {
    this.id = id;
    this.createdAt = now;
    // A freshly created room has nobody in it yet, so it is already a
    // reaping candidate. Without this, a room created by a client that then
    // crashes before joining would leak forever.
    this.emptiedAt = now;
  }

  get size(): number {
    return this.participants.size;
  }

  get isEmpty(): boolean {
    return this.participants.size === 0;
  }

  get isFull(): boolean {
    return this.participants.size >= MAX_PARTICIPANTS_PER_ROOM;
  }

  /** When the room became empty, or `null` if someone is still here. */
  get emptySince(): number | null {
    return this.emptiedAt;
  }

  hasParticipant(participantId: string): boolean {
    return this.participants.has(participantId);
  }

  getParticipant(participantId: string): Participant | undefined {
    return this.participants.get(participantId);
  }

  /** Everyone in the room, in join order. */
  listParticipants(): Participant[] {
    return [...this.participants.values()];
  }

  /** Everyone except the given participant — i.e. "who do I need to call?". */
  listPeers(exceptId: string): Participant[] {
    return this.listParticipants().filter((participant) => participant.id !== exceptId);
  }

  join(participantId: string, displayName: string, now: number): JoinResult {
    if (this.participants.has(participantId)) {
      return { ok: false, reason: 'already-present' };
    }
    if (this.isFull) {
      return { ok: false, reason: 'room-full' };
    }

    const participant: Participant = {
      id: participantId,
      displayName,
      joinedAt: now,
      media: { ...DEFAULT_MEDIA_STATE },
      // The first person through the door is the host. Simple, and it means
      // room creation and room joining can share one code path.
      isHost: this.participants.size === 0,
    };

    this.participants.set(participantId, participant);
    this.emptiedAt = null;
    return { ok: true, participant };
  }

  leave(participantId: string, now: number): Participant | undefined {
    const participant = this.participants.get(participantId);
    if (!participant) return undefined;

    this.participants.delete(participantId);
    if (this.participants.size === 0) {
      this.emptiedAt = now;
    }
    return participant;
  }

  /**
   * Record what a participant is publishing.
   *
   * Returns the updated participant so callers can broadcast it, or
   * `undefined` if the participant is not in this room — which is a normal
   * race (a `media-state` frame arriving just after `leave`), not an error.
   */
  updateMediaState(participantId: string, state: MediaState): Participant | undefined {
    const participant = this.participants.get(participantId);
    if (!participant) return undefined;

    const updated: Participant = { ...participant, media: { ...state } };
    this.participants.set(participantId, updated);
    return updated;
  }

  toSummary(): RoomSummary {
    return {
      id: this.id,
      createdAt: this.createdAt,
      participantCount: this.participants.size,
    };
  }
}
