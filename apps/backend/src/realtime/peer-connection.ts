import { encodeServerMessage, type ErrorCode, type ServerMessage } from '@meetlab/shared';
import type { WebSocket } from 'ws';
import type { Logger } from '../lib/logger.js';

/**
 * One participant's socket.
 *
 * Thin on purpose. It owns exactly two things the rest of the server should
 * not have to think about: how a message becomes bytes, and whether the socket
 * is still in a state where writing to it is legal.
 */
export class PeerConnection {
  readonly id: string;
  readonly roomId: string;
  readonly displayName: string;
  readonly log: Logger;

  private readonly socket: WebSocket;

  /**
   * Timestamp of the last frame received from this client. The heartbeat
   * sweeper compares it against `HEARTBEAT_TIMEOUT_MS`.
   *
   * Note "last frame", not "last pong". Any inbound traffic proves the socket
   * is alive, so a client that is actively chatting is never disconnected for
   * missing a ping.
   */
  lastSeenAt: number;

  constructor(params: {
    id: string;
    roomId: string;
    displayName: string;
    socket: WebSocket;
    log: Logger;
    now: number;
  }) {
    this.id = params.id;
    this.roomId = params.roomId;
    this.displayName = params.displayName;
    this.socket = params.socket;
    this.log = params.log;
    this.lastSeenAt = params.now;
  }

  /**
   * `readyState` is checked on every send, and this is not defensive
   * programming for its own sake. Sockets close asynchronously: a peer can
   * vanish between the moment we look up the recipient list and the moment we
   * write to it. Writing to a closed `ws` socket throws, and an exception
   * thrown while broadcasting would abort the loop and silently deny the
   * message to every peer after the dead one.
   */
  get isOpen(): boolean {
    // 1 === WebSocket.OPEN. Compared numerically to avoid importing the
    // runtime `WebSocket` value purely for a constant.
    return this.socket.readyState === 1;
  }

  send(message: ServerMessage): void {
    if (!this.isOpen) return;

    try {
      this.socket.send(encodeServerMessage(message));
    } catch (err) {
      this.log.warn('failed to write to socket', { err });
    }
  }

  sendError(code: ErrorCode, message: string, inReplyTo?: string): void {
    this.send({
      type: 'error',
      code,
      message,
      ...(inReplyTo === undefined ? {} : { inReplyTo }),
    });
  }

  close(code: number, reason: string): void {
    try {
      this.socket.close(code, reason);
    } catch (err) {
      this.log.warn('failed to close socket', { err });
    }
  }

  /** Force the socket shut without a close handshake. Used on heartbeat timeout. */
  terminate(): void {
    this.socket.terminate();
  }
}
