import { Analytics } from '@vercel/analytics/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { AppErrorBoundary } from './components/app-error-boundary';
import './index.css';

/**
 * Application entry point.
 *
 * The nesting order is deliberate:
 *
 *   StrictMode      → development-only correctness checks
 *     ErrorBoundary → catches render errors from everything below
 *       BrowserRouter
 *         App
 *
 * The error boundary sits *outside* the router so that a crash in a route
 * still leaves the user with a working page rather than a blank screen.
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

createRoot(container).render(
  <StrictMode>
    <AppErrorBoundary>
      <BrowserRouter>
        <App />
      </BrowserRouter>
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
