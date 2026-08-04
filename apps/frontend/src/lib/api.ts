import {
  apiErrorSchema,
  joinResponseSchema,
  roomLookupResponseSchema,
  type JoinResponse,
  type RoomLookupResponse,
} from '@meetlab/shared';
import type { z } from 'zod';
import { config } from './config';

/**
 * The REST client.
 *
 * Every response is parsed against the same Zod schema the server validated it
 * with. That sounds redundant — we wrote the server, why not trust it? Two
 * reasons, and the second is the one that bites:
 *
 * 1. The server can be an older or newer deploy than the client. In a world
 *    with rolling deploys and cached bundles, "the frontend and backend are
 *    the same version" is an assumption, not a fact.
 * 2. `await response.json()` is typed `any`. Casting it to `JoinResponse`
 *    makes the compiler stop asking questions without making the data
 *    correct — every downstream `.participant.id` then becomes a runtime
 *    crash waiting for a schema change. Parsing turns that into one clear
 *    error at the boundary.
 */

/** An error the UI can render directly. */
export class ApiRequestError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'ApiRequestError';
    this.code = code;
    this.status = status;
  }
}

/** Thrown when the network fails outright — offline, DNS, CORS, server down. */
export class NetworkError extends Error {
  constructor(cause: unknown) {
    super('Could not reach the server. Check your connection and try again.', { cause });
    this.name = 'NetworkError';
  }
}

interface RequestOptions {
  method: 'GET' | 'POST';
  path: string;
  body?: unknown;
  signal?: AbortSignal;
}

async function request<S extends z.ZodType>(
  schema: S,
  options: RequestOptions,
): Promise<z.infer<S>> {
  let response: Response;

  try {
    response = await fetch(config.apiBaseUrl + options.path, {
      method: options.method,
      headers: options.body === undefined ? undefined : { 'content-type': 'application/json' },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (cause) {
    // `fetch` rejects only on network-level failure. A 500 is a *resolved*
    // promise — forgetting that is the classic reason errors go unhandled.
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
    throw new NetworkError(cause);
  }

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(payload);
    if (parsed.success) {
      throw new ApiRequestError(parsed.data.error.message, parsed.data.error.code, response.status);
    }
    throw new ApiRequestError(
      `Request failed with status ${String(response.status)}.`,
      'UNKNOWN',
      response.status,
    );
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiRequestError(
      'The server returned data this version of the app does not understand. Try reloading.',
      'SCHEMA_MISMATCH',
      response.status,
    );
  }

  return parsed.data;
}

export const api = {
  createRoom(displayName: string, signal?: AbortSignal): Promise<JoinResponse> {
    return request(joinResponseSchema, {
      method: 'POST',
      path: '/api/rooms',
      body: { displayName },
      ...(signal ? { signal } : {}),
    });
  },

  joinRoom(roomId: string, displayName: string, signal?: AbortSignal): Promise<JoinResponse> {
    return request(joinResponseSchema, {
      method: 'POST',
      path: `/api/rooms/${encodeURIComponent(roomId)}/join`,
      body: { displayName },
      ...(signal ? { signal } : {}),
    });
  },

  lookupRoom(roomId: string, signal?: AbortSignal): Promise<RoomLookupResponse> {
    return request(roomLookupResponseSchema, {
      method: 'GET',
      path: `/api/rooms/${encodeURIComponent(roomId)}`,
      ...(signal ? { signal } : {}),
    });
  },
};
