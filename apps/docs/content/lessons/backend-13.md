---
id: backend-13
track: backend
order: 13
title: The WebSocket upgrade and authentication
duration: 25
difficulty: advanced
summary: Handling the handshake yourself so you can refuse it with a real HTTP status, and why the token is in the query string.
objectives:
  - Share one port between Express and a WebSocket server
  - Authenticate during the upgrade rather than after
  - Understand why browsers force the token into the URL
  - Handle reconnection with a token already in use
---

## `noServer: true`

```ts
this.wss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 });

server.on('upgrade', (req, socket, head) => {
  this.handleUpgrade(req, socket, head);
});
```

`noServer` means we perform the handshake ourselves. That is what lets us **refuse an unauthenticated upgrade with a real HTTP response**:

```ts
function rejectUpgrade(socket: Duplex, status: number, message: string): void {
  socket.write(
    `HTTP/1.1 ${status} ${message}\r\n` +
      'Connection: close\r\n' +
      'Content-Length: 0\r\n' +
      '\r\n',
  );
  socket.destroy();
}
```

Worth doing properly. A client that gets `401 Unauthorized` can distinguish "your token is bad, get a new one" from "the network is down, retry". If we accepted the socket and closed it immediately, both would look identical from the browser — and the client would retry forever against a token that will never work.

`maxPayload` bounds a single frame. Without it, one client can make the server buffer arbitrary memory.

## The token is in the URL, and why

```ts
const url = new URL(req.url ?? '/', 'http://localhost');
const token = url.searchParams.get('token');
```

This is not a preference. **The browser `WebSocket` constructor gives you no way to set headers**, so `Authorization` is simply unavailable. The common alternative is smuggling it through `Sec-WebSocket-Protocol`, which abuses a field meant for subprotocol negotiation.

The real cost of a query parameter is that URLs get logged — by proxies, by your own access logs. It is acceptable here because the token is short-lived and scoped to a single room. For anything longer-lived, exchange a one-time ticket over HTTP first.

Note the `'http://localhost'` base: `req.url` is path-plus-query only, so `new URL` needs a base. It is discarded.

## Check everything before accepting

```ts
if (url.pathname !== SIGNALING_PATH) return rejectUpgrade(socket, 404, 'Not Found');
if (!token) return rejectUpgrade(socket, 401, 'Unauthorized');

let claims;
try {
  claims = verifyAccessToken(token);
} catch {
  return rejectUpgrade(socket, 401, 'Unauthorized');
}

const room = this.store.get(claims.room);
if (!room) return rejectUpgrade(socket, 404, 'Room Not Found');
if (room.isFull) return rejectUpgrade(socket, 409, 'Room Full');

this.wss.handleUpgrade(req, socket, head, (ws) => {
  this.acceptConnection(ws, claims.sub, claims.room, claims.name);
});
```

Rejecting at upgrade time costs one TCP connection. Accepting and then closing costs a full WebSocket handshake, an entry in your connection map, and a client that cannot tell why.

## Reconnecting with a token you already used

This is normal, not an attack. A laptop lid closes, wifi flaps, the client reconnects with the same token.

```ts
const existing = this.connections.get(id);
if (existing) {
  existing.log.info('replacing stale connection');
  existing.close(CloseCode.ReplacedByNewSession, 'Reconnected elsewhere');
  this.connections.delete(id);
  room.leave(id, now);
}
```

**Replace the old socket rather than refusing the new one.** Otherwise the participant is locked out of their own meeting until the heartbeat reaps the stale connection — up to forty seconds later.

This creates a subtle ordering hazard that lesson 16 revisits: the _old_ socket's `close` event fires afterwards, and must not evict the participant who just reconnected.

## The race between upgrade and accept

```ts
const room = this.store.get(roomId);
if (!room) {
  ws.close(CloseCode.RoomNotFound, 'Room no longer exists');
  return;
}
```

The room can be reaped between the upgrade check and `acceptConnection`. Rare, and real on a busy server.

## Common mistakes

- Accepting every socket and closing it after, so clients cannot distinguish causes
- No `maxPayload`
- Refusing a reconnect with an in-use token
- Assuming state cannot change between upgrade and accept

## Challenge

Add origin checking to the upgrade: reject connections whose `Origin` header is not in the CORS allow-list. Note that **the browser does not enforce same-origin policy on WebSockets** — this is the only place it can be checked, which makes it more important than it first appears.

## AI prompt

> Explain the WebSocket upgrade handshake at the HTTP level: required headers, the `Sec-WebSocket-Key`/`Accept` computation, and what a server may legally respond with to refuse.
>
> Then: browsers do not apply same-origin policy to WebSocket connections and cannot send custom headers. Given that, compare authentication strategies — query token, `Sec-WebSocket-Protocol`, cookie, and post-connection auth message — on CSWSH (cross-site WebSocket hijacking) risk, log exposure, and complexity. Show how to correctly validate `Origin` server-side and explain why it is necessary here but not for `fetch`.

## Summary

- `noServer: true` lets you refuse an upgrade with a real HTTP status
- Browsers cannot set headers on a WebSocket, so the token rides the query string
- Validate path, token, room and capacity before accepting
- Replace a stale connection on reconnect; do not refuse it

**Next:** the protocol as a typed contract.
