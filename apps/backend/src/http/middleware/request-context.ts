import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { logger } from '../../lib/logger.js';

/**
 * Attach a correlation id and a bound logger to every request, then log the
 * outcome once the response finishes.
 *
 * The correlation id is the single highest-value thing you can add to a
 * server's logs. Without it, debugging a production report means reading
 * interleaved lines from dozens of concurrent requests and guessing which
 * belong together. With it, one filter shows you exactly one request's life.
 *
 * We honour an inbound `x-request-id` when present so the id survives across
 * a proxy or an upstream service, and echo it back so the client can quote it
 * in a bug report.
 */
export function requestContext(): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const inbound = req.header('x-request-id');
    // Never trust an inbound header blindly — cap the length so a client
    // cannot push megabytes into every log line we write.
    const id = inbound && inbound.length <= 64 ? inbound : crypto.randomUUID();

    req.id = id;
    req.log = logger.child({ requestId: id, method: req.method, path: req.path });
    res.setHeader('x-request-id', id);

    const startedAt = process.hrtime.bigint();

    // `finish` fires when the response has been handed to the OS. Logging here
    // rather than at the top means we can include the status and duration —
    // the two fields you actually filter on.
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';

      req.log[level]('request completed', {
        status: res.statusCode,
        durationMs: Math.round(durationMs * 100) / 100,
      });
    });

    next();
  };
}
