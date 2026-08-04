---
id: backend-12
track: backend
order: 12
title: JWT access tokens as capabilities
duration: 25
difficulty: intermediate
summary: A token that says who you are and which room you may enter, why it is re-validated after verification, and the revocation problem you are accepting.
objectives:
  - Mint and verify a scoped access token
  - Understand why the algorithm must be pinned
  - Re-validate the payload shape after signature verification
  - Know the revocation tradeoff you are taking on
---

## A token is a capability

It says: _the bearer is participant X, in room Y, under display name Z_.

```ts
export const accessTokenClaimsSchema = z.object({
  sub: participantIdSchema,
  room: roomIdSchema,
  name: displayNameSchema,
  isHost: z.boolean(),
});
```

`room` is the important claim. It **scopes the token to a single room**, so a token minted for one room cannot be replayed against another. Both `sub` and `room` are checked on every socket upgrade.

The signaling server trusts nothing else — in particular it never trusts a participant id sent in a message body, because anyone can type any id into a WebSocket frame.

## Why a JWT rather than a session id

The only thing the server needs at socket-upgrade time is "are these claims genuine". A signature answers that with no round trip to shared state — which is what will let this server scale to several instances without a shared session store.

**The tradeoff, stated plainly: a JWT cannot be revoked before it expires.** Four hours is short enough to be acceptable for a meeting token and long enough to outlast any plausible meeting. If you needed instant revocation — permanently ejecting someone — you would pair this with a small deny-list checked at upgrade time. That deny-list is far cheaper than a full session store because it only holds _exceptions_.

## Pin the algorithm

```ts
jwt.verify(token, env.jwtSecret, {
  algorithms: ['HS256'], // pinned — never let the token's header choose
  issuer: 'meetlab',
});
```

This is the classic JWT vulnerability. Without `algorithms`, some libraries honour the `alg` field in the token's own header — so an attacker sets `alg: "none"` and the signature is not checked at all. Or, with an RS256 setup, they set `alg: "HS256"` and sign with the public key as the HMAC secret.

**Never let untrusted input choose how it is validated.**

## Verify, then parse

```ts
const payload = jwt.verify(token, env.jwtSecret, {...});

const parsed = accessTokenClaimsSchema.safeParse(payload);
if (!parsed.success) throw new InvalidTokenError('Access token payload has an unexpected shape.');
return parsed.data;
```

`jwt.verify` proves the token was signed by us and has not expired. It says **nothing** about the shape of the payload. A token signed months ago by an older build could carry claims this version no longer understands.

Re-parsing means the rest of the server can treat `AccessTokenClaims` as a guarantee rather than a hope. It costs microseconds.

## One error type

```ts
export class InvalidTokenError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'InvalidTokenError';
  }
}
```

Callers should not care whether a token was expired, malformed or forged — and telling a client which would help them probe. One error, one response: 401.

## Common mistakes

- Not pinning `algorithms` — the `alg: none` attack
- Trusting the payload shape after verification
- Long-lived tokens, then discovering you cannot revoke them
- Different error responses for expired versus forged, leaking information

## Challenge

Add a `jti` (JWT id) claim and an in-memory deny-list, then implement "remove participant" so a host can eject someone permanently. Work out how large the deny-list gets and when entries can be dropped — the answer is "when the token would have expired anyway", which is why short expiry keeps this cheap.

## AI prompt

> Explain the security model of JWTs for short-lived session tokens. Cover: the `alg: none` and algorithm-confusion attacks, why `iss` and `aud` should be validated, clock-skew handling for `exp` and `nbf`, and what actually goes wrong if a token is logged.
>
> Then compare four strategies for a WebSocket that cannot set an `Authorization` header: token as a query parameter, token via `Sec-WebSocket-Protocol`, a one-time ticket exchanged over HTTP first, and a cookie with `SameSite=Strict`. Evaluate each on exposure in logs, CSRF risk, and browser support. Recommend one for a meeting token valid for four hours.

## Summary

- A token is a capability scoped to one room; nothing else is trusted
- Pin the algorithm — never let the token choose
- Verify the signature, then re-parse the payload shape
- Short expiry is how you live without revocation

**Next:** the WebSocket upgrade.
