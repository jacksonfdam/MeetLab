import { Analytics } from '@vercel/analytics/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { initTheme } from './lib/progress';
import './index.css';

// Applied before React mounts so a dark-mode reader never sees a white flash.
initTheme();

const container = document.getElementById('root');
if (!container) throw new Error('Root element #root is missing from index.html');

createRoot(container).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
    {/*
      Vercel Analytics on the docs site as well as the demo. It records page
      views and Web Vitals with no cookies and no cross-site identifier, which
      is what lets it run without a consent banner. Here it answers one
      question that actually changes the material: which lesson do people stop
      at? A cliff at one lesson means that lesson is unclear.
    */}
    <Analytics />
  </StrictMode>,
);
