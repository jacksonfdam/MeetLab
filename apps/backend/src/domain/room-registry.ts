import { EMPTY_ROOM_TTL_MS, generateRoomId } from '@meetlab/shared';
import { Room } from './room.js';

/**
 * Where rooms live.
 *
 * Declared as an interface first, and implemented in memory second. That order
 * matters: every consumer in this codebase depends on `RoomStore`, not on
 * `InMemoryRoomRegistry`. Swapping in a Redis-backed store to run more than
 * one server instance (lesson backend-19) then touches exactly one file —
 * the composition root — instead of every call site.
 *
 * This is dependency inversion doing real work, not ceremony: the in-memory
 * store is genuinely the right choice for a single-instance mesh server, and
 * it is genuinely the wrong choice the moment you scale horizontally, because
 * two instances would each hold half the participants of the same room and
 * neither could relay between them.
 */
export interface RoomStore {
  /** Create a room with a freshly generated, unused id. */
  create(now: number): Room;
  get(roomId: string): Room | undefined;
  delete(roomId: string): void;
  /** Aggregate counts, for the health endpoint. */
  stats(): { rooms: number; participants: number };
  /** Remove rooms that have been empty longer than the TTL. Returns the count. */
  reap(now: number): number;
}

export class InMemoryRoomRegistry implements RoomStore {
  private readonly rooms = new Map<string, Room>();

  create(now: number): Room {
    // Room codes have ~1.7e13 possibilities, so a collision is vanishingly
    // unlikely — but "vanishingly unlikely" is not "impossible", and the
    // failure mode is dropping a stranger into your meeting. Loop until the
    // id is genuinely unused.
    let id = generateRoomId();
    while (this.rooms.has(id)) {
      id = generateRoomId();
    }

    const room = new Room(id, now);
    this.rooms.set(id, room);
    return room;
  }

  get(roomId: string): Room | undefined {
    return this.rooms.get(roomId);
  }

  delete(roomId: string): void {
    this.rooms.delete(roomId);
  }

  stats(): { rooms: number; participants: number } {
    let participants = 0;
    for (const room of this.rooms.values()) {
      participants += room.size;
    }
    return { rooms: this.rooms.size, participants };
  }

  /**
   * Rooms are not deleted the instant they empty.
   *
   * If they were, a participant whose wifi drops for three seconds would come
   * back to "room not found" instead of to their meeting. The TTL is a grace
   * period for exactly that case — and without it, an unbounded `Map` of dead
   * rooms is a textbook memory leak.
   */
  reap(now: number): number {
    let removed = 0;
    for (const [id, room] of this.rooms) {
      const emptySince = room.emptySince;
      if (emptySince !== null && now - emptySince > EMPTY_ROOM_TTL_MS) {
        this.rooms.delete(id);
        removed += 1;
      }
    }
    return removed;
  }
}
