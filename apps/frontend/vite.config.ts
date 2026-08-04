import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/**
 * Vite configuration.
 *
 * Tailwind is a Vite plugin rather than a PostCSS plugin in v4. That is not
 * cosmetic: the plugin hooks Vite's module graph directly, so it knows which
 * files changed and only rescans those for class names. The PostCSS route
 * still works, but it re-runs the whole extraction on every change.
 */
export default defineConfig({
  /*
   * The demo is served from `/demo/` on the codelab's domain, with the docs
   * site at `/`. `base` makes Vite emit every asset URL with that prefix, so
   * `/demo/assets/index-abc.js` resolves instead of `/assets/index-abc.js` —
   * which would hit the docs deployment and 404.
   *
   * It also populates `import.meta.env.BASE_URL`, which the router's basename
   * and the meeting-invite link both derive from. Change this one value and
   * the whole app relocates.
   */
  base: '/demo/',

  plugins: [react(), tailwindcss()],

  resolve: {
    alias: {
      // `@/components/...` instead of `../../../components/...`. Must be kept
      // in sync with `paths` in tsconfig.json — Vite resolves the runtime
      // import, TypeScript resolves the type, and neither reads the other's
      // configuration.
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },

  server: {
    port: 5173,
    // Fail loudly instead of silently moving to 5174, which would leave the
    // backend's CORS allow-list pointing at the wrong origin.
    strictPort: true,
  },

  build: {
    // Source maps in production. They cost nothing to serve (the browser only
    // fetches them when devtools is open) and turn an unreadable minified
    // stack trace in an error report into an actionable one.
    sourcemap: true,
  },
});
