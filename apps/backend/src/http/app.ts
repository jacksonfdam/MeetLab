import cors from 'cors';
import express, { type Express } from 'express';
import { env } from '../config/env.js';
import type { RoomStore } from '../domain/room-registry.js';
import type { RoomService } from '../services/room-service.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { requestContext } from './middleware/request-context.js';
import { securityHeaders } from './middleware/security-headers.js';
import { createHealthRouter } from './routes/health.js';
import { createRoomsRouter } from './routes/rooms.js';

export interface AppDependencies {
  rooms: RoomService;
  store: RoomStore;
  version: string;
}

/**
 * Build the Express application.
 *
 * A factory, not a module-level `const app = express()`. The difference
 * matters for tests: a factory can be called any number of times with
 * different dependencies, so each test gets a clean app over a clean store
 * with no shared state leaking between cases.
 *
 * **Middleware order is behaviour, not style.** It reads top to bottom, and
 * moving one line changes what the server does:
 *
 *   securityHeaders  → set before anything can respond, including errors
 *   cors             → must precede routes, or preflights 404
 *   json             → must precede routes, or `req.body` is undefined
 *   requestContext   → before routes so handlers have `req.log`
 *   routes
 *   notFound         → after all routes, or it swallows every request
 *   errorHandler     → last, always
 */
export function createApp(deps: AppDependencies): Express {
  const app = express();

  /**
   * Behind Railway/Render/Fly the client address arrives in `x-forwarded-for`.
   * Without this, `req.ip` is the proxy's address and the rate limiter treats
   * the entire internet as one caller.
   *
   * `1` — trust exactly one hop — rather than `true`. Trusting every hop lets a
   * client spoof `x-forwarded-for` and evade the limiter entirely.
   */
  if (env.isProduction) {
    app.set('trust proxy', 1);
  }

  // Express advertises itself by default. There is no reason to tell an
  // attacker which server and version to look up exploits for.
  app.disable('x-powered-by');

  app.use(securityHeaders());

  app.use(
    cors({
      origin: env.corsOrigins,
      methods: ['GET', 'POST'],
      // No cookies are used — the access token travels in the response body
      // and then as a WebSocket query parameter — so credentials stay off.
      credentials: false,
      maxAge: 86_400,
    }),
  );

  /**
   * A tight body limit. The largest legitimate request here is a display name;
   * 16 KB is generous. The default (100 KB) is an invitation to make the
   * server parse megabytes of JSON on an unauthenticated endpoint.
   */
  app.use(express.json({ limit: '16kb' }));

  app.use(requestContext());

  app.use('/api/health', createHealthRouter(deps.store, deps.version));
  app.use('/api/rooms', createRoomsRouter(deps.rooms));

  app.use(notFoundHandler());
  app.use(errorHandler());

  return app;
}
