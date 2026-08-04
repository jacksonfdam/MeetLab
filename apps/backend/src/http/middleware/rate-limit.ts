import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { TooManyRequestsError } from '../../lib/errors.js';

/**
 * A small fixed-window rate limiter.
 *
 * Room creation is the endpoint worth protecting: it is unauthenticated and
 * each call allocates server memory, so an unthrottled loop is a trivial way
 * to exhaust the process.
 *
 * Honest limitations, because they matter more than the code:
 *
 * - **In-memory.** Counters are per-process, so two instances behind a load
 *   balancer each allow the full quota. Real deployments push this into Redis
 *   or, better, the edge (Cloudflare, Vercel WAF) before it reaches Node.
 * - **Fixed window, not sliding.** A caller can send the full quota at the end
 *   of one window and again at the start of the next — twice the nominal rate
 *   across the boundary. A sliding log or leaky bucket fixes that at the cost
 *   of more bookkeeping.
 * - **Keyed on IP.** Everyone behind one corporate NAT shares a bucket.
 *
 * It is still worth having. The goal is not to stop a determined attacker; it
 * is to stop a runaway script and to make casual abuse inconvenient.
 */

interface Window {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  /** Requests permitted per window. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
}

export function rateLimit(options: RateLimitOptions): RequestHandler {
  const windows = new Map<string, Window>();

  /**
   * Without this, `windows` grows once per unique IP forever — a slow memory
   * leak that only shows up in production, months in. `unref()` keeps the
   * timer from holding the event loop open during shutdown.
   */
  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const [key, window] of windows) {
      if (window.resetAt <= now) windows.delete(key);
    }
  }, options.windowMs);
  sweeper.unref();

  return (req: Request, res: Response, next: NextFunction) => {
    // `req.ip` respects the `trust proxy` setting configured on the app.
    const key = req.ip ?? 'unknown';
    const now = Date.now();

    let window = windows.get(key);
    if (!window || window.resetAt <= now) {
      window = { count: 0, resetAt: now + options.windowMs };
      windows.set(key, window);
    }

    window.count += 1;

    const remaining = Math.max(0, options.limit - window.count);
    res.setHeader('ratelimit-limit', options.limit);
    res.setHeader('ratelimit-remaining', remaining);
    res.setHeader('ratelimit-reset', Math.ceil((window.resetAt - now) / 1000));

    if (window.count > options.limit) {
      res.setHeader('retry-after', Math.ceil((window.resetAt - now) / 1000));
      next(new TooManyRequestsError());
      return;
    }

    next();
  };
}
