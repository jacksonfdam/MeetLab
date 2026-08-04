import 'dotenv/config';
import { z } from 'zod';

/**
 * Environment configuration, validated once at startup.
 *
 * The rule this file enforces: **the process must refuse to start if it is
 * misconfigured**. The alternative — reading `process.env.JWT_SECRET` at the
 * point of use — turns a deployment mistake into a runtime 500 that surfaces
 * an hour later, for one unlucky user, in a code path nobody was watching.
 * Failing at boot means the bad deploy never becomes the live deploy.
 *
 * Everything downstream imports the parsed `env` object and gets a fully typed,
 * fully populated value. `process.env` is never read anywhere else.
 */

const nodeEnvSchema = z.enum(['development', 'test', 'production']);

/**
 * Comma-separated lists are the conventional way to pass a collection through
 * an environment variable, since env vars are strings and nothing else.
 *
 * Note that `.default()` below takes an *array*, not a string. In Zod 4 a
 * default is applied to the schema's output type — it short-circuits the
 * transform rather than feeding it. (Zod 3 did the opposite; `.prefault()` is
 * the v4 spelling if you want the old input-side behaviour.)
 */
/*
 * Both type parameters are constrained: `ZodType<Output, Input>`. Constraining
 * only the output leaves the input as `unknown`, and `.pipe()` then refuses the
 * array because it cannot prove each element accepts a string.
 */
function csvOf<S extends z.ZodType<string, string>>(item: S) {
  return z
    .string()
    .transform((value) =>
      value
        .split(',')
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0),
    )
    .pipe(z.array(item));
}

const csvSchema = csvOf(z.string());

/**
 * ICE server URL shapes.
 *
 * Worth validating because a malformed ICE URL is the most expensive kind of
 * misconfiguration this service has: nothing fails at boot, nothing appears in
 * the logs, calls work perfectly on your own network, and only users who need
 * NAT traversal — roughly 10-15% — cannot connect.
 *
 * Be clear about the limit, though. This catches a missing or wrong *scheme*
 * (`stun.l.google.com:19302`, `http://...`), which is the common typo. It
 * cannot catch a wrong *port number*: `stun:stun.l.google.com:1930` is
 * perfectly well-formed and simply is not a STUN server. No schema can know
 * that. For those, the only real check is a call between two networks.
 */
const stunUrlSchema = z.string().regex(/^stuns?:[^\s:]+(:\d{1,5})?(\?transport=(udp|tcp))?$/, {
  error: 'STUN URLs must look like "stun:host:port" — the "stun:" scheme is required.',
});

const turnUrlSchema = z.string().regex(/^turns?:[^\s:]+(:\d{1,5})?(\?transport=(udp|tcp))?$/, {
  error: 'TURN URLs must look like "turn:host:3478" — the "turn:" scheme is required.',
});

const envSchema = z
  .object({
    NODE_ENV: nodeEnvSchema.default('development'),

    /** Railway, Render and Fly all inject `PORT`. Never hardcode it. */
    PORT: z.coerce.number().int().min(1).max(65_535).default(3001),

    /** `0.0.0.0` so the process is reachable inside a container. */
    HOST: z.string().min(1).default('0.0.0.0'),

    /**
     * Signing key for access tokens. Required in production; see the refine
     * below for why development is allowed to be lazier.
     */
    JWT_SECRET: z.string().min(32).optional(),

    /** Origins allowed to call the API. The frontend's deployed URL goes here. */
    CORS_ORIGINS: csvSchema.default(['http://localhost:5173']),

    /**
     * Absolute WebSocket URL handed to clients in the join response.
     * Behind a proxy the server cannot reliably infer its own public URL, so
     * in production we make the operator state it.
     */
    PUBLIC_WS_URL: z.url().optional(),

    /** STUN lets a peer discover its public address. Google's is fine to learn on. */
    STUN_URLS: csvOf(stunUrlSchema).default(['stun:stun.l.google.com:19302']),

    /** TURN relays media when a direct path cannot be found. Optional. */
    TURN_URL: turnUrlSchema.optional(),
    TURN_USERNAME: z.string().optional(),
    TURN_CREDENTIAL: z.string().optional(),

    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV === 'production') {
      if (!value.JWT_SECRET) {
        ctx.addIssue({
          code: 'custom',
          path: ['JWT_SECRET'],
          message:
            'JWT_SECRET is required in production. Generate one with: openssl rand -base64 48',
        });
      }
      if (!value.PUBLIC_WS_URL) {
        ctx.addIssue({
          code: 'custom',
          path: ['PUBLIC_WS_URL'],
          message: 'PUBLIC_WS_URL is required in production, e.g. wss://meetlab-api.up.railway.app',
        });
      }
    }

    // TURN credentials are all-or-nothing. A half-configured TURN server fails
    // in the worst possible way: silently, and only for the ~10% of users
    // behind a symmetric NAT.
    const turnFields = [value.TURN_URL, value.TURN_USERNAME, value.TURN_CREDENTIAL];
    const provided = turnFields.filter((field) => field !== undefined).length;
    if (provided > 0 && provided < turnFields.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['TURN_URL'],
        message: 'TURN_URL, TURN_USERNAME and TURN_CREDENTIAL must be set together, or not at all.',
      });
    }
  });

type RawEnv = z.infer<typeof envSchema>;

function parseEnv(): RawEnv {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    // Deliberately `console.error` and not the logger: the logger is
    // configured *from* this value, so it may not exist yet.
    console.error('Invalid environment configuration:\n');
    console.error(z.prettifyError(result.error));
    process.exit(1);
  }

  return result.data;
}

const raw = parseEnv();

/**
 * In development we mint an ephemeral secret rather than making every student
 * create a `.env` before the server will boot. Restarting invalidates existing
 * tokens, which is exactly the behaviour you want locally — and exactly the
 * behaviour you must never ship, which is why production requires a real one.
 */
function resolveJwtSecret(): string {
  if (raw.JWT_SECRET) return raw.JWT_SECRET;

  const ephemeral = crypto.randomUUID() + crypto.randomUUID();
  console.warn(
    '[config] JWT_SECRET is not set — using an ephemeral development secret. ' +
      'Tokens will be invalidated on every restart.',
  );
  return ephemeral;
}

export const env = {
  nodeEnv: raw.NODE_ENV,
  isProduction: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  port: raw.PORT,
  host: raw.HOST,
  jwtSecret: resolveJwtSecret(),
  corsOrigins: raw.CORS_ORIGINS,
  publicWsUrl: raw.PUBLIC_WS_URL,
  logLevel: raw.LOG_LEVEL,
  iceServers: buildIceServers(),
} as const;

export type Env = typeof env;

/**
 * Assembled here rather than in the signaling layer so that rotating TURN
 * credentials is a config change and a restart, not a code change. Clients
 * receive this list in their `welcome` frame.
 */
function buildIceServers(): { urls: string[]; username?: string; credential?: string }[] {
  const servers: { urls: string[]; username?: string; credential?: string }[] = [
    { urls: raw.STUN_URLS },
  ];

  if (raw.TURN_URL && raw.TURN_USERNAME && raw.TURN_CREDENTIAL) {
    servers.push({
      urls: [raw.TURN_URL],
      username: raw.TURN_USERNAME,
      credential: raw.TURN_CREDENTIAL,
    });
  }

  return servers;
}
