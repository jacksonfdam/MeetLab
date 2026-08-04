import {
  CloseCode,
  ErrorCode,
  HEARTBEAT_TIMEOUT_MS,
  parseClientMessage,
  type ClientMessage,
  type Participant,
  type ServerMessage,
} from '@meetlab/shared';
import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type RawData, type WebSocket } from 'ws';
import { InvalidTokenError, verifyAccessToken } from '../auth/tokens.js';
import { env } from '../config/env.js';
import type { RoomStore } from '../domain/room-registry.js';
import { logger } from '../lib/logger.js';
import { PeerConnection } from './peer-connection.js';

/** Path the WebSocket lives on. Anything else is refused at upgrade time. */
const SIGNALING_PATH = '/ws';

/** How often the heartbeat sweeper looks for silent sockets. */
const SWEEP_INTERVAL_MS = 10_000;

/**
 * Per-connection flood limit. Generous, because a fresh join in a full mesh
 * legitimately produces a burst: seven peers times an offer, an answer and
 * twenty-odd ICE candidates each. The point is to stop a loop sending tens of
 * thousands, not to police normal negotiation.
 */
const MESSAGE_LIMIT = 300;
const MESSAGE_WINDOW_MS = 10_000;

interface Throttle {
  count: number;
  resetAt: number;
}

/**
 * The signaling server.
 *
 * Its entire job is to be a **trusted introducer**. It never sees a frame of
 * video or a sample of audio — once two browsers have exchanged an SDP offer,
 * an answer, and enough ICE candidates to find a path, media flows directly
 * between them and this process is idle for the rest of the call.
 *
 * Three rules hold everywhere below:
 *
 * 1. **The sender is never taken from the payload.** A relayed message is
 *    stamped with the id the server authenticated at upgrade time. Otherwise
 *    any participant could impersonate any other by editing one field.
 * 2. **Relays are room-scoped.** A `to` that is not in the sender's room is
 *    dropped, not forwarded. Without that check, a valid token for room A
 *    could be used to inject SDP into room B.
 * 3. **A bad frame closes nothing by default.** Malformed input earns an
 *    `error` reply, not a disconnect — because the usual cause is a client
 *    bug during a lesson, and dropping the socket makes it much harder to
 *    debug than a message in the console.
 */
export class SignalingServer {
  private readonly wss: WebSocketServer;
  private readonly store: RoomStore;

  /** participantId -> connection, across every room. */
  private readonly connections = new Map<string, PeerConnection>();
  private readonly throttles = new Map<string, Throttle>();

  private sweeper: NodeJS.Timeout | undefined;

  constructor(store: RoomStore) {
    this.store = store;
    // `noServer` because we share a port with the HTTP API and do the upgrade
    // handshake ourselves. That is what lets us reject an unauthenticated
    // upgrade with a real HTTP response instead of accepting the socket and
    // immediately closing it.
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 });
  }

  /* ---------------------------------------------------------------------- */
  /* Lifecycle                                                               */
  /* ---------------------------------------------------------------------- */

  attach(server: HttpServer): void {
    server.on('upgrade', (req, socket, head) => {
      this.handleUpgrade(req, socket, head);
    });

    this.sweeper = setInterval(() => {
      this.sweep(Date.now());
    }, SWEEP_INTERVAL_MS);
    // Do not keep the process alive purely for the sweeper.
    this.sweeper.unref();
  }

  /** Close every socket politely, then the server. Used on SIGTERM. */
  async close(): Promise<void> {
    if (this.sweeper) clearInterval(this.sweeper);

    for (const connection of this.connections.values()) {
      connection.close(CloseCode.ServerShuttingDown, 'Server is restarting');
    }
    this.connections.clear();

    await new Promise<void>((resolve) => {
      this.wss.close(() => {
        resolve();
      });
    });
  }

  get connectionCount(): number {
    return this.connections.size;
  }

  /* ---------------------------------------------------------------------- */
  /* Upgrade + authentication                                                */
  /* ---------------------------------------------------------------------- */

  private handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    // `req.url` is path + query only, so a base is required to parse it. The
    // base is discarded; it exists purely to satisfy the URL constructor.
    const url = new URL(req.url ?? '/', 'http://localhost');

    if (url.pathname !== SIGNALING_PATH) {
      rejectUpgrade(socket, 404, 'Not Found');
      return;
    }

    /*
     * The token travels as a query parameter, not a header.
     *
     * This is not a preference — the browser `WebSocket` constructor gives you
     * no way to set headers, so `Authorization` is simply unavailable. The
     * alternative is the `Sec-WebSocket-Protocol` header, which is a common
     * trick but abuses a field meant for subprotocol negotiation.
     *
     * The real cost of a query parameter is that URLs get logged. It is
     * acceptable here because the token is short-lived and scoped to a single
     * room; for anything longer-lived, send a one-time ticket instead.
     */
    const token = url.searchParams.get('token');
    if (!token) {
      rejectUpgrade(socket, 401, 'Unauthorized');
      return;
    }

    let claims;
    try {
      claims = verifyAccessToken(token);
    } catch (err) {
      if (err instanceof InvalidTokenError) {
        rejectUpgrade(socket, 401, 'Unauthorized');
        return;
      }
      throw err;
    }

    const room = this.store.get(claims.room);
    if (!room) {
      rejectUpgrade(socket, 404, 'Room Not Found');
      return;
    }
    if (room.isFull) {
      rejectUpgrade(socket, 409, 'Room Full');
      return;
    }

    this.wss.handleUpgrade(req, socket, head, (ws) => {
      this.acceptConnection(ws, claims.sub, claims.room, claims.name);
    });
  }

  private acceptConnection(ws: WebSocket, id: string, roomId: string, displayName: string): void {
    const now = Date.now();
    const room = this.store.get(roomId);

    // The room can be reaped between the upgrade check and here. Rare, but a
    // real race on a busy server.
    if (!room) {
      ws.close(CloseCode.RoomNotFound, 'Room no longer exists');
      return;
    }

    /*
     * Reconnecting with a token you already used is normal — a laptop lid
     * closes, wifi flaps, the client reconnects with the same token. Replace
     * the old socket rather than refusing the new one, or the participant is
     * locked out of their own meeting until the heartbeat reaps the stale
     * connection up to forty seconds later.
     */
    const existing = this.connections.get(id);
    if (existing) {
      existing.log.info('replacing stale connection');
      existing.close(CloseCode.ReplacedByNewSession, 'Reconnected elsewhere');
      this.connections.delete(id);
      room.leave(id, now);
    }

    const joined = room.join(id, displayName, now);
    if (!joined.ok) {
      ws.close(
        joined.reason === 'room-full' ? CloseCode.RoomFull : CloseCode.ProtocolViolation,
        joined.reason,
      );
      return;
    }

    const connection = new PeerConnection({
      id,
      roomId,
      displayName,
      socket: ws,
      log: logger.child({ participantId: id, roomId }),
      now,
    });

    this.connections.set(id, connection);
    connection.log.info('participant joined', { participants: room.size });

    /*
     * The newcomer is told who is already here, and the incumbents are told
     * someone arrived. Who calls whom follows from this asymmetry: the
     * newcomer receives a peer list and sends the offers; the incumbents
     * receive a `peer-joined` and wait. Without a rule like this, both sides
     * offer simultaneously and you get glare — two offers crossing on the
     * wire, both rejected.
     */
    connection.send({
      type: 'welcome',
      self: joined.participant,
      peers: room.listPeers(id),
      roomId,
      iceServers: env.iceServers,
    });

    this.broadcast(roomId, { type: 'peer-joined', peer: joined.participant }, id);

    ws.on('message', (data: RawData) => {
      this.handleMessage(connection, data);
    });

    ws.on('close', (code: number) => {
      this.handleDisconnect(connection, code === 1000 ? 'left' : 'disconnected');
    });

    ws.on('error', (err: Error) => {
      connection.log.warn('socket error', { err });
    });

    // `pong` frames are protocol-level and never reach `message`, so they are
    // tracked separately. Some clients (and proxies) keep a socket alive with
    // pings alone.
    ws.on('pong', () => {
      connection.lastSeenAt = Date.now();
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Message handling                                                        */
  /* ---------------------------------------------------------------------- */

  private handleMessage(connection: PeerConnection, data: RawData): void {
    const now = Date.now();
    connection.lastSeenAt = now;

    if (this.isThrottled(connection, now)) {
      connection.sendError(ErrorCode.RateLimited, 'You are sending messages too quickly.');
      return;
    }

    const parsed = parseClientMessage(decodeFrame(data));
    if (!parsed.ok) {
      connection.log.warn('rejected malformed frame', { reason: parsed.error });
      connection.sendError(ErrorCode.InvalidMessage, parsed.error);
      return;
    }

    const room = this.store.get(connection.roomId);
    if (!room?.hasParticipant(connection.id)) {
      connection.sendError(ErrorCode.NotInRoom, 'You are no longer in this room.');
      return;
    }

    this.dispatch(connection, parsed.value, now);
  }

  /**
   * The `switch` is exhaustive over `ClientMessage['type']`, and the
   * `default: never` arm is what enforces it. Add a message to the protocol
   * without handling it here and this file stops compiling — which is exactly
   * when you want to find out.
   */
  private dispatch(connection: PeerConnection, message: ClientMessage, now: number): void {
    switch (message.type) {
      case 'ping':
        connection.send({ type: 'pong' });
        return;

      case 'offer':
        this.relay(connection, message.to, {
          type: 'offer',
          from: connection.id,
          description: message.description,
        });
        return;

      case 'answer':
        this.relay(connection, message.to, {
          type: 'answer',
          from: connection.id,
          description: message.description,
        });
        return;

      case 'ice-candidate':
        this.relay(connection, message.to, {
          type: 'ice-candidate',
          from: connection.id,
          candidate: message.candidate,
        });
        return;

      case 'media-state': {
        const room = this.store.get(connection.roomId);
        const updated = room?.updateMediaState(connection.id, message.state);
        if (!updated) return;

        this.broadcast(
          connection.roomId,
          { type: 'media-state', peerId: connection.id, state: updated.media },
          connection.id,
        );
        return;
      }

      case 'chat':
        this.broadcast(connection.roomId, {
          type: 'chat',
          message: {
            id: crypto.randomUUID(),
            from: connection.id,
            fromName: connection.displayName,
            text: message.text,
            // Stamped by the server. A client-supplied timestamp can be wrong
            // by hours (a badly set clock) or wrong on purpose (pinning a
            // message to the top of everyone's transcript).
            at: now,
          },
        });
        return;

      case 'reaction':
        this.broadcast(connection.roomId, {
          type: 'reaction',
          id: crypto.randomUUID(),
          from: connection.id,
          fromName: connection.displayName,
          emoji: message.emoji,
          at: now,
        });
        return;

      case 'typing':
        this.broadcast(
          connection.roomId,
          { type: 'typing', from: connection.id, isTyping: message.isTyping },
          connection.id,
        );
        return;

      case 'leave':
        connection.close(1000, 'Left the meeting');
        return;

      default: {
        // Exhaustiveness guard — unreachable while the switch is complete.
        const unreachable: never = message;
        connection.log.error('unhandled message type', { message: unreachable });
        return;
      }
    }
  }

  /**
   * Forward a message to one peer in the sender's room.
   *
   * The room membership check is the security boundary. A token proves you
   * belong in room A; it must not let you push an SDP offer at someone in
   * room B.
   */
  private relay(from: PeerConnection, toId: string, message: ServerMessage): void {
    const room = this.store.get(from.roomId);
    if (!room?.hasParticipant(toId)) {
      from.sendError(ErrorCode.UnknownPeer, 'That participant is not in this meeting.');
      return;
    }

    const target = this.connections.get(toId);
    if (!target) {
      from.sendError(ErrorCode.UnknownPeer, 'That participant is no longer connected.');
      return;
    }

    target.send(message);
  }

  /** Send to everyone in a room, optionally excluding one participant. */
  private broadcast(roomId: string, message: ServerMessage, exceptId?: string): void {
    const room = this.store.get(roomId);
    if (!room) return;

    for (const participant of room.listParticipants()) {
      if (participant.id === exceptId) continue;
      this.connections.get(participant.id)?.send(message);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Disconnect + heartbeat                                                  */
  /* ---------------------------------------------------------------------- */

  private handleDisconnect(
    connection: PeerConnection,
    reason: 'left' | 'disconnected' | 'timeout',
  ): void {
    const now = Date.now();

    // A replaced connection has already been removed from the map and the
    // room by `acceptConnection`. Without this guard, the old socket's late
    // `close` event would evict the participant who just reconnected.
    if (this.connections.get(connection.id) !== connection) return;

    this.connections.delete(connection.id);
    this.throttles.delete(connection.id);

    const room = this.store.get(connection.roomId);
    const departed: Participant | undefined = room?.leave(connection.id, now);
    if (!departed) return;

    connection.log.info('participant left', { reason, participants: room?.size ?? 0 });
    this.broadcast(connection.roomId, {
      type: 'peer-left',
      peerId: connection.id,
      reason,
    });
  }

  /**
   * Disconnect sockets that have gone silent.
   *
   * This exists because TCP does not tell you when the other end disappears.
   * A laptop that goes to sleep, a phone that leaves wifi, a cable pulled out
   * — none of these produce a FIN. The socket sits in `OPEN` forever, holding
   * a seat in a room capped at eight, and every other participant keeps
   * rendering a frozen video tile for someone who left the building.
   *
   * The only reliable answer is to require proof of life on a schedule.
   */
  private sweep(now: number): void {
    for (const connection of this.connections.values()) {
      if (now - connection.lastSeenAt <= HEARTBEAT_TIMEOUT_MS) {
        // Provoke a `pong` — cheap, and keeps intermediaries from idling the
        // connection out.
        continue;
      }

      connection.log.warn('heartbeat timeout', {
        silentForMs: now - connection.lastSeenAt,
      });
      this.handleDisconnect(connection, 'timeout');
      connection.terminate();
    }
  }

  private isThrottled(connection: PeerConnection, now: number): boolean {
    let throttle = this.throttles.get(connection.id);
    if (!throttle || throttle.resetAt <= now) {
      throttle = { count: 0, resetAt: now + MESSAGE_WINDOW_MS };
      this.throttles.set(connection.id, throttle);
    }

    throttle.count += 1;
    return throttle.count > MESSAGE_LIMIT;
  }
}

/**
 * Turn a `ws` frame into a string.
 *
 * `data.toString()` looks like it would do, and works in development, which is
 * what makes this a genuinely nasty bug. `RawData` is
 * `Buffer | ArrayBuffer | Buffer[]`, and the array case is real: when a large
 * message arrives fragmented across several TCP segments, `ws` hands you the
 * chunks. `Array.prototype.toString` joins them with a comma, so a split frame
 * silently becomes unparseable JSON — and it only splits once messages get big
 * enough, which for us means only once an SDP payload gets big enough, which
 * means only in calls with several participants.
 */
function decodeFrame(data: RawData): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  return Buffer.from(data).toString('utf8');
}

/**
 * Refuse an upgrade with a real HTTP response.
 *
 * Worth doing properly: a client that gets `401 Unauthorized` here can tell
 * the difference between "your token is bad, get a new one" and "the network
 * is down, retry". If we accepted the socket and closed it immediately, both
 * would look identical from the browser.
 */
function rejectUpgrade(socket: Duplex, status: number, message: string): void {
  socket.write(
    `HTTP/1.1 ${String(status)} ${message}\r\n` +
      'Connection: close\r\n' +
      'Content-Length: 0\r\n' +
      '\r\n',
  );
  socket.destroy();
}
