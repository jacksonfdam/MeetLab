---
id: integration-00
track: integration
order: 0
title: Connecting the two tracks
duration: 20
difficulty: intermediate
summary: Pointing the frontend at the backend, and the ordering bug that produces two black tiles and no error.
objectives:
  - Run both apps together and confirm the full path works
  - Configure CORS and the socket URL correctly
  - Understand the media-before-socket ordering requirement
---

## Run both

```bash
pnpm --filter @meetlab/shared build   # both apps import its dist output
pnpm dev                              # frontend on 5173, backend on 3001, docs on 5175
```

Two variables connect them:

```bash
# apps/frontend/.env.local
VITE_API_URL=http://localhost:3001

# apps/backend/.env
CORS_ORIGINS=http://localhost:5173
```

If those disagree you get a CORS error, which the browser reports without saying which side is wrong. The rule: `CORS_ORIGINS` names the **frontend's** origin, `VITE_API_URL` names the **backend's**.

## The socket URL comes from the server

The client never constructs it:

```json
{ "accessToken": "eyJ...", "socketUrl": "ws://localhost:3001/ws" }
```

The server knows its own public address (from `PUBLIC_WS_URL` in production); a client behind a proxy cannot infer it. It also means moving the WebSocket to a different host later requires no frontend change.

## The bug worth knowing before you hit it

This project hit it, and the symptom is two black tiles with **nothing in the console**.

`getUserMedia` takes a few hundred milliseconds. The WebSocket connects in a few. Start both in parallel and `welcome` — which carries the list of peers to call — arrives while `localStream` is still `null`. Every `RTCPeerConnection` is then built with no tracks. With no tracks there is nothing to negotiate, so `negotiationneeded` never fires, no offer is ever sent, and both participants sit looking at a black tile.

No error is raised anywhere, because nothing failed. Work simply never started.

```mermaid
sequenceDiagram
    participant M as getUserMedia
    participant W as WebSocket
    participant P as PeerConnection
    Note over M,W: ❌ parallel
    W->>W: open (fast)
    W->>P: welcome → connect(peer)
    P->>P: created with localStream = null
    Note over P: no tracks → no negotiationneeded → silence
    M->>M: resolves (too late)
```

The fix is to wait for media to **settle** — not to succeed:

```ts
const mediaSettled =
  media.status === 'ready' || media.status === 'denied' || media.status === 'unavailable';

const socketUrl = useMemo(() => {
  if (!credentials || !mediaSettled) return null;
  return `${credentials.socketUrl}?token=${encodeURIComponent(credentials.accessToken)}`;
}, [credentials, mediaSettled]);
```

A user who denied the camera still joins — as a receiver, using the recvonly transceivers from frontend-13.

## Verify the whole path

1. Open `http://localhost:5173`, enter a name, start a meeting
2. Copy the link into a second browser (or a private window — two tabs of the same profile share a camera)
3. Both should show two tiles with live video within a couple of seconds
4. Send a chat message; it should appear in both
5. Mute one; the other should show a mute indicator immediately

If step 3 fails, go to integration-02.

## Challenge

Deliberately break each link and observe the failure: stop the backend (network error on create); set `CORS_ORIGINS` to the wrong origin (CORS failure); set `PUBLIC_WS_URL` to a wrong port (socket fails, HTTP works). Being able to recognise each from its symptom is most of debugging this stack.

## AI prompt

> I have a React frontend and a Node signaling server as separate deployments. Walk me through everything that must line up for a WebRTC call to work: CORS, the WebSocket URL, token audience and scope, ICE server configuration, and secure-context requirements.
>
> For each, describe the exact symptom when it is wrong, whether the error appears in the browser console or the server logs or neither, and the fastest way to confirm it. Prioritise the failure modes that produce _no_ error message.

## Summary

- `CORS_ORIGINS` is the frontend's origin; `VITE_API_URL` is the backend's
- The server tells the client where the socket is
- Media must settle before the socket opens, or peers connect with no tracks and fail silently
- Verify with two browser profiles, not two tabs

**Next:** the full signal flow, message by message.
