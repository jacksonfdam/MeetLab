import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { buildServer } from './server.js';
import { VERSION } from './version.js';

/**
 * Process entry point.
 *
 * Deliberately thin. Everything about *what the server is* lives in
 * `server.ts`, which can be built and torn down inside a test. This file owns
 * only the things that belong to a running Unix process: binding a port,
 * responding to signals, and choosing an exit code.
 */

const server = buildServer();

await server.listen(env.port, env.host);

logger.info('signaling server listening', {
  url: `http://${env.host}:${String(env.port)}`,
  socketPath: '/ws',
  env: env.nodeEnv,
  version: VERSION,
});

/* -------------------------------------------------------------------------- */
/* Graceful shutdown                                                           */
/* -------------------------------------------------------------------------- */

let shuttingDown = false;

/**
 * On SIGTERM a platform gives you a few seconds before SIGKILL. Spending them
 * well means every participant gets a close frame with a known code and can
 * reconnect deliberately, rather than every socket dying at once and every
 * client having to guess whether the network broke.
 */
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;

  logger.info('shutting down', { signal });
  await server.close();
  logger.info('shutdown complete');
  process.exit(0);
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    void shutdown(signal);
  });
}

/**
 * A crash should be loud and fatal.
 *
 * After an uncaught exception the process is in an unknown state — a socket
 * half-written, a room half-updated. Continuing to serve traffic from there
 * produces corruption that is far harder to diagnose than a restart. Log it,
 * then let the supervisor start a clean process.
 */
process.on('uncaughtException', (err) => {
  logger.error('uncaught exception', { err });
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  logger.error('unhandled rejection', { err: reason });
  process.exit(1);
});
