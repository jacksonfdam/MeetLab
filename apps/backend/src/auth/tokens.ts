import {
  ACCESS_TOKEN_TTL_SECONDS,
  accessTokenClaimsSchema,
  type AccessTokenClaims,
} from '@meetlab/shared';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

/**
 * Access tokens.
 *
 * A token here is a *capability*: it says "the bearer is participant X, in
 * room Y, under display name Z". The signaling server trusts nothing else —
 * in particular it never trusts a participant id sent in a message body,
 * because anyone can type any id into a WebSocket frame.
 *
 * Why a JWT rather than a session id in a database? Because the only thing the
 * server needs to know at socket-upgrade time is "are these claims genuine",
 * and a signature answers that without a round trip to shared state. That
 * property is what will let this server scale to several instances later
 * without a shared session store.
 *
 * The tradeoff, which is real: a JWT cannot be revoked before it expires.
 * Four hours is short enough that this is acceptable for a meeting token and
 * long enough to outlast any plausible meeting. If you needed instant
 * revocation — kicking a participant permanently, say — you would pair this
 * with a small deny-list checked at upgrade time.
 */

/** Thrown when a presented token is absent, malformed, expired or forged. */
export class InvalidTokenError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'InvalidTokenError';
  }
}

export function signAccessToken(claims: AccessTokenClaims): string {
  return jwt.sign(claims, env.jwtSecret, {
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    algorithm: 'HS256',
    issuer: 'meetlab',
  });
}

/**
 * Verify a token and return its claims.
 *
 * Note the second validation step. `jwt.verify` proves the token was signed by
 * us and has not expired — it says nothing about the *shape* of the payload.
 * A token signed months ago by an older build could carry claims this version
 * no longer understands. Re-parsing with the Zod schema means the rest of the
 * server can treat `AccessTokenClaims` as a guarantee rather than a hope.
 */
export function verifyAccessToken(token: string): AccessTokenClaims {
  let payload: unknown;

  try {
    payload = jwt.verify(token, env.jwtSecret, {
      algorithms: ['HS256'], // Pinned. Never let the token's own header pick.
      issuer: 'meetlab',
    });
  } catch (cause) {
    throw new InvalidTokenError('Access token is invalid or has expired.', { cause });
  }

  const parsed = accessTokenClaimsSchema.safeParse(payload);
  if (!parsed.success) {
    throw new InvalidTokenError('Access token payload has an unexpected shape.');
  }

  return parsed.data;
}
