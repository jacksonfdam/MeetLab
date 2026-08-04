import type { HealthResponse } from '@meetlab/shared';
import { Router } from 'express';
import type { RoomStore } from '../../domain/room-registry.js';

/**
 * Health and readiness.
 *
 * Every platform that will run this — Railway, Render, Fly, Kubernetes — polls
 * an endpoint to decide whether the instance should receive traffic. Two
 * properties matter and are easy to get wrong:
 *
 * 1. **It must be cheap.** This is called every few seconds, forever. It does
 *    no I/O and touches no external service.
 * 2. **It must not be cached.** A cached 200 from a dead process is worse than
 *    no health check at all, so we set `cache-control: no-store` explicitly.
 *
 * The room and participant counts are a small bonus: they make this endpoint
 * useful as a poor man's metrics scrape while the app is still small enough
 * not to warrant Prometheus.
 */
export function createHealthRouter(store: RoomStore, version: string): Router {
  const router = Router();
  const bootedAt = Date.now();

  router.get('/', (_req, res) => {
    const { rooms, participants } = store.stats();

    const body: HealthResponse = {
      status: 'ok',
      uptimeSeconds: Math.floor((Date.now() - bootedAt) / 1000),
      rooms,
      participants,
      version,
    };

    res.setHeader('cache-control', 'no-store');
    res.json(body);
  });

  return router;
}
