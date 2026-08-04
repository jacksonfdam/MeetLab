import { EMPTY_ROOM_TTL_MS } from '@meetlab/shared';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { env } from './config/env.js';
import { InMemoryRoomRegistry, type RoomStore } from './domain/room-registry.js';
import { createApp } from './http/app.js';
import { logger } from './lib/logger.js';
import { SignalingServer } from './realtime/signaling-server.js';
import { RoomService } from './services/room-service.js';
import { VERSION } from './version.js';

/**
 * Assemble the whole server without starting it.
 *
 * Splitting "build" from "start" is what makes this testable. A test calls
 * `build()`, listens on port 0 to get a free port from the OS, runs its
 * assertions against a real HTTP server and a real WebSocket, and calls
 * `close()`. No mocking of Express, no faking of sockets — the thing under
 * test is the thing that ships.
 *
 * It is also why `index.ts` stays tiny: process concerns (signals, exit codes)
 * live there, and everything else lives here.
 */
export interface MeetLabServer {
  readonly httpServer: HttpServer;
  readonly store: RoomStore;
  readonly signaling: SignalingServer;
  /** Start listening. Resolves with the address actually bound. */
  listen(port: number, host: string): Promise<AddressInfo>;
  /** Close sockets, then the HTTP server, then stop the reaper. */
  close(): Promise<void>;
}

export interface BuildOptions {
  /**
   * How to tell clients where the WebSocket lives. Injected so tests can
   * point it at whatever ephemeral port they were given.
   */
  resolveSocketUrl?: () => string;
}

export function buildServer(options: BuildOptions = {}): MeetLabServer {
  const store = new InMemoryRoomRegistry();

  const httpServer = createServer();

  /**
   * Default: derive the socket URL from the port we actually bound to.
   *
   * In production the operator states `PUBLIC_WS_URL`, because a process
   * behind a proxy cannot infer its own public address. Locally, and in tests,
   * asking the server what port it got is both correct and zero-config.
   */
  const resolveSocketUrl =
    options.resolveSocketUrl ??
    ((): string => {
      if (env.publicWsUrl) return env.publicWsUrl;
      const address = httpServer.address();
      const port = typeof address === 'object' && address ? address.port : env.port;
      return `ws://localhost:${String(port)}/ws`;
    });

  const rooms = new RoomService(store, resolveSocketUrl);
  const app = createApp({ rooms, store, version: VERSION });

  // The app is attached after construction so `httpServer` exists in time for
  // `resolveSocketUrl` to close over it.
  httpServer.on('request', app);

  const signaling = new SignalingServer(store);
  signaling.attach(httpServer);

  /**
   * Reap empty rooms. Without this, `rooms` only ever grows: every meeting
   * anyone creates stays resident until the process restarts. It is the most
   * common leak in servers shaped like this one, and it is invisible in
   * development because you never create more than a handful.
   */
  const reaper = setInterval(() => {
    const removed = store.reap(Date.now());
    if (removed > 0) {
      logger.debug('reaped empty rooms', { removed, ...store.stats() });
    }
  }, EMPTY_ROOM_TTL_MS);
  reaper.unref();

  return {
    httpServer,
    store,
    signaling,

    listen(port, host) {
      return new Promise<AddressInfo>((resolve, reject) => {
        httpServer.once('error', reject);
        httpServer.listen(port, host, () => {
          httpServer.removeListener('error', reject);
          resolve(httpServer.address() as AddressInfo);
        });
      });
    },

    async close() {
      clearInterval(reaper);
      // Sockets first: open WebSockets hold the HTTP server open, so closing
      // in the other order just waits for the timeout.
      await signaling.close();
      await new Promise<void>((resolve) => {
        httpServer.close(() => {
          resolve();
        });
      });
    },
  };
}
