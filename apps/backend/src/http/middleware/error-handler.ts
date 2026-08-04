import type { ApiError } from '@meetlab/shared';
import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from 'express';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';

/**
 * The single place an error becomes an HTTP response.
 *
 * Express 5 forwards rejected promises from async handlers to error middleware
 * automatically — this is the headline change from Express 4, where an
 * unhandled rejection in a route simply hung the request until it timed out.
 * That is why no route in this codebase wraps itself in try/catch or a
 * `asyncHandler()` helper: `throw` is enough.
 */

/** Terminal 404 handler. Registered after all routes. */
export function notFoundHandler(): RequestHandler {
  return (req: Request, res: Response) => {
    const body: ApiError = {
      error: {
        code: 'NOT_FOUND',
        message: `Cannot ${req.method} ${req.path}`,
      },
    };
    res.status(404).json(body);
  };
}

export function errorHandler(): ErrorRequestHandler {
  /*
   * The four-argument signature is not stylistic — it is how Express
   * *identifies* error middleware. Drop `next` because it looks unused and
   * this silently becomes an ordinary middleware that never runs on errors.
   * Hence the eslint-disable rather than deleting the parameter.
   */
  return (err: unknown, req: Request, res: Response, _next: NextFunction) => {
    // If headers are already sent we cannot produce a clean response; hand
    // back to Express so it can destroy the socket rather than throwing
    // "Cannot set headers after they are sent" over the original error.
    if (res.headersSent) {
      req.log.error('error after response started', { err });
      res.end();
      return;
    }

    const log = req.log ?? logger;

    if (err instanceof AppError) {
      // Expected failures are warnings, not errors. Logging a 404 at error
      // level is how alerting fatigue starts.
      log.warn('request failed', { code: err.code, status: err.status, message: err.message });

      const body: ApiError = {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        },
      };
      res.status(err.status).json(body);
      return;
    }

    // Anything reaching here is a bug. Log the whole thing, tell the client
    // nothing: an unexpected error's message may contain a file path, a query,
    // or a secret.
    log.error('unhandled error', { err });

    const body: ApiError = {
      error: {
        code: 'INTERNAL',
        message: 'Something went wrong. Please try again.',
      },
    };
    res.status(500).json(body);
  };
}
