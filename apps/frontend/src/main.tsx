import { Analytics } from '@vercel/analytics/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { AppErrorBoundary } from './components/app-error-boundary';
import { TooltipProvider } from './components/ui/tooltip';
import './index.css';

/**
 * Application entry point.
 *
 * The nesting order is deliberate:
 *
 *   StrictMode        → development-only correctness checks
 *     ErrorBoundary   → catches render errors from everything below
 *       TooltipProvider
 *         BrowserRouter
 *           App
 *
 * The error boundary sits *outside* the router so that a crash in a route
 * still leaves the user with a working page rather than a blank screen.
 *
 * `TooltipProvider` is at the root rather than inside the meeting screen.
 * Radix throws if a `Tooltip` renders without a provider above it, and the
 * theme toggle — which uses one — appears on every screen. Scoping the
 * provider to one route made the landing page crash on mount, which is
 * exactly the kind of bug no amount of type checking will find for you.
 *
 * On StrictMode: in development it mounts every component twice and runs every
 * effect twice. This is not a bug to work around — it is a detector for
 * effects that are not idempotent. In this app it caught two real ones: a
 * WebSocket opened twice, and a `getUserMedia` call that left an orphaned
 * camera track running (the tell being a camera light that stayed on). Both
 * were fixed by writing honest cleanup functions, which is exactly the
 * behaviour StrictMode exists to force.
 */
const container = document.getElementById('root');
if (!container) {
  throw new Error('Root element #root is missing from index.html');
}

/**
 * The router's basename, derived from Vite's `base` rather than hardcoded.
 *
 * The app is mounted at `/demo/` beneath the codelab site. Without a basename,
 * `<Link to="/">` would navigate to the docs home page and every route would
 * be matched against the wrong path.
 *
 * `BASE_URL` carries a trailing slash (`/demo/`); React Router wants none, and
 * a bare `/` when the app is at a domain root.
 */
const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';

createRoot(container).render(
  <StrictMode>
    <AppErrorBoundary>
      <TooltipProvider>
        <BrowserRouter basename={basename}>
          <App />
        </BrowserRouter>
      </TooltipProvider>
    </AppErrorBoundary>
    {/*
      Vercel Analytics. Privacy-first by design: it records page views and Web
      Vitals without cookies and without a cross-site identifier, so there is
      no consent banner to add. It is inert outside a Vercel deployment, so it
      costs nothing locally.
    */}
    <Analytics />
  </StrictMode>,
);
