import { env } from '../config/env.js';

/**
 * A structured logger in about eighty lines, with no dependencies.
 *
 * Two things matter far more than which logging library you pick:
 *
 * 1. **Log objects, not sentences.** `logger.info('peer joined', { roomId })`
 *    can be filtered, grouped and counted by your log platform.
 *    `logger.info(\`peer joined room \${roomId}\`)` can only be grepped, and
 *    only if you remember the exact wording.
 * 2. **One line per event.** Every hosted log platform splits on newlines, so
 *    a pretty-printed multi-line object arrives as N unrelated entries with
 *    the context spread across them.
 *
 * In development we trade rule 2 for readability, because a human is reading
 * a terminal rather than a machine reading a stream.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const ANSI: Record<LogLevel, string> = {
  debug: '[90m',
  info: '[36m',
  warn: '[33m',
  error: '[31m',
};
const ANSI_RESET = '[0m';

export type LogContext = Record<string, unknown>;

const threshold = LEVEL_WEIGHT[env.logLevel];

/**
 * Errors do not serialise with `JSON.stringify` — `{}` is all you get, which
 * is how stack traces quietly vanish from production logs. Unwrap them.
 */
function serialiseValue(value: unknown): unknown {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack,
      ...(value.cause === undefined ? {} : { cause: serialiseValue(value.cause) }),
    };
  }
  return value;
}

function serialiseContext(context: LogContext): LogContext {
  const out: LogContext = {};
  for (const [key, value] of Object.entries(context)) {
    out[key] = serialiseValue(value);
  }
  return out;
}

function write(level: LogLevel, message: string, context: LogContext = {}): void {
  if (LEVEL_WEIGHT[level] < threshold) return;

  const payload = serialiseContext(context);
  const stream = level === 'error' || level === 'warn' ? process.stderr : process.stdout;

  if (env.isProduction) {
    stream.write(
      `${JSON.stringify({
        level,
        time: new Date().toISOString(),
        message,
        ...payload,
      })}\n`,
    );
    return;
  }

  const time = new Date().toISOString().slice(11, 23);
  const detail = Object.keys(payload).length > 0 ? ` ${JSON.stringify(payload)}` : '';
  stream.write(
    `${ANSI[level]}${time} ${level.toUpperCase().padEnd(5)}${ANSI_RESET} ${message}${detail}\n`,
  );
}

export interface Logger {
  debug(message: string, context?: LogContext): void;
  info(message: string, context?: LogContext): void;
  warn(message: string, context?: LogContext): void;
  error(message: string, context?: LogContext): void;
  /** Derive a logger that stamps every entry with the given fields. */
  child(bindings: LogContext): Logger;
}

function createLogger(bindings: LogContext): Logger {
  return {
    debug: (message, context) => {
      write('debug', message, { ...bindings, ...context });
    },
    info: (message, context) => {
      write('info', message, { ...bindings, ...context });
    },
    warn: (message, context) => {
      write('warn', message, { ...bindings, ...context });
    },
    error: (message, context) => {
      write('error', message, { ...bindings, ...context });
    },
    child: (extra) => createLogger({ ...bindings, ...extra }),
  };
}

/**
 * `child` is what makes these logs actually useful. A per-connection logger
 * bound to `{ roomId, participantId }` means every line from that socket is
 * automatically correlated — no threading ids through twelve call sites.
 */
export const logger: Logger = createLogger({});
