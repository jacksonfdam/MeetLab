import {
  HEARTBEAT_INTERVAL_MS,
  TERMINAL_CLOSE_CODES,
  encodeClientMessage,
  parseServerMessage,
  type ClientMessage,
  type ServerMessage,
} from '@meetlab/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * The signaling WebSocket, with reconnection.
 *
 * A raw `new WebSocket(url)` works perfectly until the first time a network
 * hiccups, which on mobile is roughly every few minutes. Everything below
 * exists to make that survivable.
 *
 * ## Reconnect with exponential backoff *and jitter*
 *
 * Backoff alone is not enough. If a server restarts and two hundred clients
 * all reconnect after exactly 1s, then 2s, then 4s, they arrive in
 * synchronised waves and knock it over again — the thundering herd. Adding a
 * random component spreads the retries out. It is two lines of code and it is
 * the difference between a server that recovers and one that does not.
 *
 * ## Not every close is worth retrying
 *
 * The server closes with codes in the 4000-4999 application range. `4001
 * Unauthorized` means the token is bad; retrying with the same token will fail
 * identically, forever, in a loop. Those codes are terminal and surface to the
 * user instead.
 */

export type SignalingStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'failed';

export interface UseSignalingOptions {
  /** Full socket URL including the token. `null` pauses the connection. */
  url: string | null;
  onMessage: (message: ServerMessage) => void;
  onStatusChange?: (status: SignalingStatus, detail: string | null) => void;
}

export interface Signaling {
  status: SignalingStatus;
  detail: string | null;
  send: (message: ClientMessage) => void;
  /** Close deliberately. Suppresses reconnection. */
  disconnect: () => void;
}

const MAX_RECONNECT_ATTEMPTS = 8;
const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 15_000;

/**
 * Full jitter: a random delay in `[0, exponential)` rather than
 * `exponential ± a bit`. It de-synchronises clients most effectively, which is
 * the entire point.
 */
function backoffDelay(attempt: number): number {
  const ceiling = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** attempt);
  return Math.random() * ceiling;
}

export function useSignaling(options: UseSignalingOptions): Signaling {
  const { url } = options;

  const [status, setStatus] = useState<SignalingStatus>('idle');
  const [detail, setDetail] = useState<string | null>(null);

  const socketRef = useRef<WebSocket | null>(null);
  const attemptRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const heartbeatTimerRef = useRef<number | null>(null);
  const deliberateCloseRef = useRef(false);

  /**
   * Callbacks live in refs, and this is load-bearing.
   *
   * `onMessage` is almost always an inline arrow function, so it is a new
   * reference on every render. If the connect effect depended on it directly,
   * every render would tear down and reopen the WebSocket — which looks like
   * a mysterious reconnect loop and is one of the most common bugs in
   * real-time React code.
   */
  const onMessageRef = useRef(options.onMessage);
  const onStatusChangeRef = useRef(options.onStatusChange);
  useEffect(() => {
    onMessageRef.current = options.onMessage;
    onStatusChangeRef.current = options.onStatusChange;
  });

  const updateStatus = useCallback((next: SignalingStatus, nextDetail: string | null) => {
    setStatus(next);
    setDetail(nextDetail);
    onStatusChangeRef.current?.(next, nextDetail);
  }, []);

  const clearTimers = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (heartbeatTimerRef.current !== null) {
      window.clearInterval(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!url) {
      /* Synchronising React with the absence of an external resource. The
         socket is the external system here; when its URL goes away the status
         must follow, and there is nowhere else to observe that. */
      // eslint-disable-next-line react-hooks/set-state-in-effect
      updateStatus('idle', null);
      return;
    }

    deliberateCloseRef.current = false;
    let disposed = false;

    const connect = (): void => {
      if (disposed) return;

      updateStatus(attemptRef.current === 0 ? 'connecting' : 'reconnecting', null);

      const socket = new WebSocket(url);
      socketRef.current = socket;

      socket.addEventListener('open', () => {
        if (disposed) return;
        attemptRef.current = 0;
        updateStatus('open', null);

        /*
         * Application-level heartbeat.
         *
         * The browser WebSocket API gives no way to send a protocol-level
         * ping frame — that is `ws`-on-Node territory. So the client sends a
         * `ping` *message* on a timer and the server replies with `pong`.
         * Beyond liveness, this keeps intermediaries from closing what looks
         * to them like an idle connection; many proxies and mobile carriers
         * drop a silent socket after about 60 seconds.
         */
        heartbeatTimerRef.current = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(encodeClientMessage({ type: 'ping' }));
          }
        }, HEARTBEAT_INTERVAL_MS);
      });

      socket.addEventListener('message', (event: MessageEvent<string>) => {
        // Validate what the server sent. The client trusts the server no more
        // than the server trusts the client — a version skew between the two
        // should produce one clear error, not a crash deep in a component.
        const parsed = parseServerMessage(event.data);
        if (!parsed.ok) {
          console.error('Discarded malformed server frame', parsed.error);
          return;
        }
        onMessageRef.current(parsed.value);
      });

      socket.addEventListener('error', () => {
        // The `error` event carries no useful detail by design — exposing why
        // a cross-origin connection failed would be an information leak. The
        // `close` event that always follows is where the real handling goes.
      });

      socket.addEventListener('close', (event: CloseEvent) => {
        if (disposed) return;
        clearTimers();
        socketRef.current = null;

        if (deliberateCloseRef.current) {
          updateStatus('idle', null);
          return;
        }

        if (TERMINAL_CLOSE_CODES.includes(event.code)) {
          updateStatus('failed', describeCloseCode(event.code));
          return;
        }

        if (attemptRef.current >= MAX_RECONNECT_ATTEMPTS) {
          updateStatus('failed', 'Lost connection to the meeting. Try rejoining.');
          return;
        }

        const delay = backoffDelay(attemptRef.current);
        attemptRef.current += 1;
        updateStatus('reconnecting', `Reconnecting… (attempt ${String(attemptRef.current)})`);

        reconnectTimerRef.current = window.setTimeout(connect, delay);
      });
    };

    connect();

    return () => {
      disposed = true;
      clearTimers();
      deliberateCloseRef.current = true;
      // 1000 = normal closure. The server reads this as "left deliberately"
      // and broadcasts `peer-left` with reason `left` rather than
      // `disconnected`.
      socketRef.current?.close(1000, 'Component unmounted');
      socketRef.current = null;
    };
  }, [url, clearTimers, updateStatus]);

  const send = useCallback((message: ClientMessage) => {
    const socket = socketRef.current;
    if (socket?.readyState !== WebSocket.OPEN) {
      // Dropped rather than queued, deliberately. Signaling messages are
      // time-sensitive: replaying a stale ICE candidate after a reconnect
      // would apply it to a negotiation that has already moved on.
      console.warn('Dropped a message sent while the socket was closed', message.type);
      return;
    }
    socket.send(encodeClientMessage(message));
  }, []);

  const disconnect = useCallback(() => {
    deliberateCloseRef.current = true;
    clearTimers();
    socketRef.current?.close(1000, 'Left the meeting');
    socketRef.current = null;
    updateStatus('idle', null);
  }, [clearTimers, updateStatus]);

  return { status, detail, send, disconnect };
}

function describeCloseCode(code: number): string {
  switch (code) {
    case 4001:
      return 'Your access to this meeting expired. Rejoin to continue.';
    case 4002:
      return 'This meeting is full.';
    case 4003:
      return 'This meeting no longer exists.';
    case 4006:
      return 'You joined this meeting in another tab.';
    default:
      return 'Disconnected from the meeting.';
  }
}
