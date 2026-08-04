import type { JoinResponse, ServerMessage, ServerMessageType } from '@meetlab/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { buildServer, type MeetLabServer } from './server.js';

/**
 * Integration tests over a genuinely running server.
 *
 * Nothing here is mocked. The test binds a real HTTP server to port 0 (the OS
 * hands back a free port), opens real WebSockets against it, and asserts on
 * the frames that come back. Unit tests over `Room` would be faster, but they
 * cannot catch the things that actually break in a signaling server: an
 * upgrade that should have been refused, a relay that crosses a room
 * boundary, a close event that evicts the wrong participant.
 */

let server: MeetLabServer;
let baseUrl: string;
let wsUrl: string;

beforeAll(async () => {
  server = buildServer();
  const address = await server.listen(0, '127.0.0.1');
  baseUrl = `http://127.0.0.1:${String(address.port)}`;
  wsUrl = `ws://127.0.0.1:${String(address.port)}/ws`;
});

afterAll(async () => {
  await server.close();
});

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

async function postJson(path: string, body: unknown): Promise<{ status: number; body: unknown }> {
  const response = await fetch(baseUrl + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

async function createRoom(displayName: string): Promise<JoinResponse> {
  const { body } = await postJson('/api/rooms', { displayName });
  return body as JoinResponse;
}

async function joinRoom(roomId: string, displayName: string): Promise<JoinResponse> {
  const { body } = await postJson(`/api/rooms/${roomId}/join`, { displayName });
  return body as JoinResponse;
}

/** A test client that buffers inbound frames and can await one by type. */
interface TestPeer {
  socket: WebSocket;
  send(message: unknown): void;
  waitFor<T extends ServerMessageType>(
    type: T,
    timeoutMs?: number,
  ): Promise<Extract<ServerMessage, { type: T }>>;
  close(): void;
}

async function connect(token: string): Promise<TestPeer> {
  const socket = new WebSocket(`${wsUrl}?token=${encodeURIComponent(token)}`);
  const inbox: ServerMessage[] = [];
  const waiters: { type: string; resolve: (message: ServerMessage) => void }[] = [];

  socket.on('message', (raw: Buffer) => {
    const message = JSON.parse(raw.toString('utf8')) as ServerMessage;
    inbox.push(message);
    const index = waiters.findIndex((waiter) => waiter.type === message.type);
    if (index !== -1) {
      const [waiter] = waiters.splice(index, 1);
      waiter?.resolve(message);
    }
  });

  await new Promise<void>((resolve, reject) => {
    socket.once('open', () => {
      resolve();
    });
    socket.once('error', reject);
  });

  return {
    socket,
    send: (message) => {
      socket.send(JSON.stringify(message));
    },
    waitFor: <T extends ServerMessageType>(type: T, timeoutMs = 3_000) =>
      new Promise<Extract<ServerMessage, { type: T }>>((resolve, reject) => {
        const buffered = inbox.find((message) => message.type === type);
        if (buffered) {
          resolve(buffered as Extract<ServerMessage, { type: T }>);
          return;
        }
        const timer = setTimeout(() => {
          reject(new Error(`Timed out waiting for a "${type}" frame`));
        }, timeoutMs);
        waiters.push({
          type,
          resolve: (message) => {
            clearTimeout(timer);
            resolve(message as Extract<ServerMessage, { type: T }>);
          },
        });
      }),
    close: () => {
      socket.close();
    },
  };
}

/* -------------------------------------------------------------------------- */
/* REST                                                                        */
/* -------------------------------------------------------------------------- */

describe('REST API', () => {
  it('creates a room and returns a token for the creator', async () => {
    const { status, body } = await postJson('/api/rooms', { displayName: 'Ada' });
    const join = body as JoinResponse;

    expect(status).toBe(201);
    expect(join.room.id).toMatch(/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/);
    expect(join.participant.isHost).toBe(true);
    expect(join.accessToken.length).toBeGreaterThan(0);
  });

  it('rejects an empty display name with field-level detail', async () => {
    const { status, body } = await postJson('/api/rooms', { displayName: '  ' });

    expect(status).toBe(400);
    expect(body).toMatchObject({
      error: { code: 'BAD_REQUEST', details: [{ path: 'displayName' }] },
    });
  });

  it('returns 404 for a room that does not exist', async () => {
    const response = await fetch(`${baseUrl}/api/rooms/bcd-fghj-klm`);
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: 'ROOM_NOT_FOUND' } });
  });

  it('accepts a room code pasted without separators', async () => {
    const created = await createRoom('Ada');
    const compact = created.room.id.replaceAll('-', '');

    const response = await fetch(`${baseUrl}/api/rooms/${compact}`);
    expect(response.status).toBe(200);
  });

  it('reports health without touching external state', async () => {
    const response = await fetch(`${baseUrl}/api/health`);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toMatchObject({ status: 'ok' });
  });

  it('sets security headers and hides the server banner', async () => {
    const response = await fetch(`${baseUrl}/api/health`);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('x-powered-by')).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Signaling                                                                   */
/* -------------------------------------------------------------------------- */

describe('WebSocket upgrade', () => {
  it('refuses an upgrade carrying an invalid token', async () => {
    const socket = new WebSocket(`${wsUrl}?token=garbage`);

    const status = await new Promise<number | 'error'>((resolve) => {
      socket.on('unexpected-response', (_req, res) => {
        resolve(res.statusCode ?? 0);
      });
      socket.on('error', () => {
        resolve('error');
      });
    });

    expect(status).toBe(401);
  });

  it('refuses an upgrade with no token at all', async () => {
    const socket = new WebSocket(wsUrl);

    const status = await new Promise<number | 'error'>((resolve) => {
      socket.on('unexpected-response', (_req, res) => {
        resolve(res.statusCode ?? 0);
      });
      socket.on('error', () => {
        resolve('error');
      });
    });

    expect(status).toBe(401);
  });
});

describe('signaling', () => {
  it('walks two peers through join, negotiation and departure', async () => {
    const first = await createRoom('Ada');
    const second = await joinRoom(first.room.id, 'Grace');

    const ada = await connect(first.accessToken);
    const adaWelcome = await ada.waitFor('welcome');

    // The first peer arrives to an empty room and is therefore the host.
    expect(adaWelcome.peers).toHaveLength(0);
    expect(adaWelcome.self.isHost).toBe(true);
    expect(adaWelcome.iceServers.length).toBeGreaterThan(0);

    const grace = await connect(second.accessToken);
    const graceWelcome = await grace.waitFor('welcome');

    // The newcomer is handed the peer list — which is what tells it to be the
    // one that sends offers, avoiding glare.
    expect(graceWelcome.peers).toHaveLength(1);
    expect(graceWelcome.self.isHost).toBe(false);

    const joinedNotice = await ada.waitFor('peer-joined');
    expect(joinedNotice.peer.displayName).toBe('Grace');

    // --- SDP exchange -------------------------------------------------------
    grace.send({
      type: 'offer',
      to: adaWelcome.self.id,
      description: { type: 'offer', sdp: 'v=0\r\no=- 0 0 IN IP4 127.0.0.1\r\n' },
    });
    const offer = await ada.waitFor('offer');
    // The sender is stamped by the server, never taken from the payload.
    expect(offer.from).toBe(graceWelcome.self.id);

    ada.send({
      type: 'answer',
      to: graceWelcome.self.id,
      description: { type: 'answer', sdp: 'v=0\r\no=- 0 0 IN IP4 127.0.0.1\r\n' },
    });
    expect((await grace.waitFor('answer')).from).toBe(adaWelcome.self.id);

    // The empty-candidate end-of-ICE signal must survive the round trip.
    ada.send({
      type: 'ice-candidate',
      to: graceWelcome.self.id,
      candidate: { candidate: '', sdpMid: '0', sdpMLineIndex: 0 },
    });
    expect((await grace.waitFor('ice-candidate')).candidate.candidate).toBe('');

    // --- Departure ----------------------------------------------------------
    grace.send({ type: 'leave' });
    const left = await ada.waitFor('peer-left');
    expect(left.peerId).toBe(graceWelcome.self.id);
    expect(left.reason).toBe('left');

    ada.close();
  });

  it('refuses to relay to a peer in a different room', async () => {
    const mine = await createRoom('Ada');
    const theirs = await createRoom('Mallory');

    const ada = await connect(mine.accessToken);
    await ada.waitFor('welcome');

    // A token proves membership of one room. It must not permit injecting SDP
    // into another.
    ada.send({
      type: 'offer',
      to: theirs.participant.id,
      description: { type: 'offer', sdp: 'v=0\r\n' },
    });

    expect((await ada.waitFor('error')).code).toBe('UNKNOWN_PEER');
    ada.close();
  });

  it('broadcasts chat to everyone including the sender', async () => {
    const first = await createRoom('Ada');
    const second = await joinRoom(first.room.id, 'Grace');

    const ada = await connect(first.accessToken);
    await ada.waitFor('welcome');
    const grace = await connect(second.accessToken);
    await grace.waitFor('welcome');
    await ada.waitFor('peer-joined');

    grace.send({ type: 'chat', text: 'hello everyone' });

    const received = await ada.waitFor('chat');
    expect(received.message.text).toBe('hello everyone');
    // Author and timestamp are stamped server-side, so a client cannot forge
    // either.
    expect(received.message.fromName).toBe('Grace');
    expect(received.message.at).toBeGreaterThan(0);

    // The sender gets it too, so every transcript is identical.
    const echoed = await grace.waitFor('chat');
    expect(echoed.message.id).toBe(received.message.id);

    ada.close();
    grace.close();
  });

  it('answers a malformed frame with an error instead of disconnecting', async () => {
    const room = await createRoom('Ada');
    const ada = await connect(room.accessToken);
    await ada.waitFor('welcome');

    ada.socket.send('}{');

    expect((await ada.waitFor('error')).code).toBe('INVALID_MESSAGE');
    // Still open: a client bug during a lesson should be debuggable, not fatal.
    expect(ada.socket.readyState).toBe(WebSocket.OPEN);

    ada.close();
  });

  it('propagates a mute to other participants', async () => {
    const first = await createRoom('Ada');
    const second = await joinRoom(first.room.id, 'Grace');

    const ada = await connect(first.accessToken);
    await ada.waitFor('welcome');
    const grace = await connect(second.accessToken);
    await grace.waitFor('welcome');

    grace.send({ type: 'media-state', state: { audio: false, video: true, screen: false } });

    const update = await ada.waitFor('media-state');
    expect(update.state.audio).toBe(false);
    expect(update.peerId).toBe(second.participant.id);

    ada.close();
    grace.close();
  });

  it('replies to a ping so the client can measure liveness', async () => {
    const room = await createRoom('Ada');
    const ada = await connect(room.accessToken);
    await ada.waitFor('welcome');

    ada.send({ type: 'ping' });
    await expect(ada.waitFor('pong')).resolves.toMatchObject({ type: 'pong' });

    ada.close();
  });
});
