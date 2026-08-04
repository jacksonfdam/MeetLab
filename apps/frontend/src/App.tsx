import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router';
import { RouteFallback } from './components/route-fallback';
import { HomePage } from './routes/home-page';

/**
 * The route table.
 *
 * Three screens, and the split between them is the whole navigation model:
 *
 *   /                 create a meeting, or enter a code
 *   /:roomId          the lobby — check your camera and mic, then join
 *   /:roomId/call     the meeting itself
 *
 * The lobby is its own URL rather than a modal because it is the only place a
 * user can discover that their microphone is muted at the OS level, or that
 * they picked the wrong camera, *before* anyone is watching.
 *
 * ## Why the split points are here
 *
 * `HomePage` is imported eagerly; the other two are lazy. That is not
 * cargo-culted code splitting — it follows from what each route needs. The
 * home page is a form. The meeting pulls in `motion`, Radix, and the whole
 * WebRTC layer, none of which a visitor who never joins a call should have to
 * download. Splitting there took the initial bundle from ~560 kB to roughly a
 * third of it.
 *
 * The lobby is lazy too, but it is also the natural prefetch point: by the
 * time someone is choosing a camera, the meeting chunk is already downloading
 * in the background.
 *
 * Declarative `<Routes>` rather than `createBrowserRouter`: there is no data
 * loading tied to navigation here — a meeting is a live socket, not a fetched
 * document — so the loader/action machinery would be ceremony with no payoff.
 */
const LobbyPage = lazy(() =>
  import('./routes/lobby-page').then((module) => ({ default: module.LobbyPage })),
);

const RoomPage = lazy(() =>
  import('./routes/room-page').then((module) => ({ default: module.RoomPage })),
);

const NotFoundPage = lazy(() =>
  import('./routes/not-found-page').then((module) => ({ default: module.NotFoundPage })),
);

export function App() {
  return (
    /*
     * One Suspense boundary around the whole route tree. A per-route boundary
     * would let each screen show its own skeleton, but every screen here is a
     * full-page view, so a single fallback is both simpler and less flickery.
     */
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/:roomId" element={<LobbyPage />} />
        <Route path="/:roomId/call" element={<RoomPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
