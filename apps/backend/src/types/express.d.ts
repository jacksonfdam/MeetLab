import type { Logger } from '../lib/logger.js';

/**
 * Augment Express's `Request` with the per-request context we attach in
 * middleware.
 *
 * Declaration merging rather than casting at the point of use. `(req as any).log`
 * would work and would also silently break the moment someone renames the
 * field; this way the compiler knows `req.log` exists everywhere and knows its
 * type.
 */
declare global {
  namespace Express {
    interface Request {
      /** Correlation id for this request, echoed in the `x-request-id` header. */
      id: string;
      /** Logger pre-bound to this request's id, method and path. */
      log: Logger;
    }
  }
}

export {};
