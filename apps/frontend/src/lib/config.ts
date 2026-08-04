/**
 * Client configuration, read once from Vite's environment.
 *
 * Two things to internalise about `import.meta.env`:
 *
 * 1. **Only `VITE_`-prefixed variables are exposed.** That prefix is a safety
 *    rail — it means a stray `DATABASE_URL` in the deployment environment
 *    cannot accidentally end up in the bundle.
 *
 * 2. **Everything here ships to the browser.** These values are inlined into
 *    the JavaScript at build time, so they are public. There is no such thing
 *    as a secret in a frontend environment variable; anything genuinely
 *    secret has to live on the server.
 */

function readApiBaseUrl(): string {
  /* Typed `unknown` deliberately. Vite declares `ImportMetaEnv` with an
     index signature of `any`, so reading a custom variable hands you an
     un-narrowed value that will happily flow anywhere. Taking it as `unknown`
     forces the check below to actually happen. */
  const configured: unknown = import.meta.env.VITE_API_URL;
  if (typeof configured === 'string' && configured.length > 0) {
    // Trailing slashes turn `${base}/api/rooms` into a double slash, which
    // some proxies redirect and others 404.
    return configured.replace(/\/+$/, '');
  }

  // Local default, so `pnpm dev` works with no `.env` file at all.
  return 'http://localhost:3001';
}

export const config = {
  apiBaseUrl: readApiBaseUrl(),
  isProduction: import.meta.env.PROD,
} as const;
