import type { RequestHandler } from 'express';
import { env } from '../../config/env.js';

/**
 * Security response headers.
 *
 * Written out rather than pulled from Helmet, because this service returns
 * only JSON and therefore needs a much smaller set than Helmet's HTML-oriented
 * defaults — and because a header you can explain is worth more than a header
 * you inherited. In a larger app, reach for Helmet.
 *
 * What each one is actually for:
 *
 * - `x-content-type-options: nosniff` — stops a browser from second-guessing
 *   our `content-type`. Without it, a JSON response containing attacker-chosen
 *   text can be sniffed as HTML and executed as a stored XSS.
 *
 * - `content-security-policy: default-src 'none'` — this API serves no HTML,
 *   scripts, styles or images, so the correct policy is "load nothing". It
 *   neutralises any response that does somehow get rendered as a document.
 *
 * - `x-frame-options: DENY` — nothing here should ever be framed.
 *
 * - `referrer-policy: no-referrer` — room codes appear in URLs. Without this,
 *   following an external link could leak the meeting code in the `Referer`.
 *
 * - `strict-transport-security` — production only. Sending HSTS over plain
 *   HTTP is ignored by browsers, and setting it in local development would
 *   pin `localhost` to HTTPS in your browser and break every other project
 *   you run on it. That is a genuinely annoying thing to debug.
 */
export function securityHeaders(): RequestHandler {
  return (_req, res, next) => {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('content-security-policy', "default-src 'none'; frame-ancestors 'none'");
    res.setHeader('x-frame-options', 'DENY');
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('cross-origin-resource-policy', 'same-site');

    if (env.isProduction) {
      res.setHeader('strict-transport-security', 'max-age=31536000; includeSubDomains');
    }

    next();
  };
}
