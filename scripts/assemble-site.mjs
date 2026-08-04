/**
 * Combine the docs site and the demo into one deployable directory.
 *
 *   dist/            the codelab      →  meetlab.vercel.app/
 *   dist/demo/       the demo app     →  meetlab.vercel.app/demo/
 *
 * Both are static Vite bundles, so "deploying two apps on one domain" is
 * really just copying two directories into one tree and letting the rewrites
 * in `vercel.json` route the client-side paths. No proxy, no second
 * deployment to keep in sync, and no cross-origin hop for the demo.
 *
 * The demo must be built with `base: '/demo/'` for this to work — otherwise its
 * asset URLs point at `/assets/...`, which resolves to the *docs* bundle and
 * 404s. This script checks for that rather than letting it become a runtime
 * mystery.
 */
import { cp, mkdir, readFile, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const DOCS_DIST = join(root, 'apps/docs/dist');
const DEMO_DIST = join(root, 'apps/frontend/dist');
const OUT = join(root, 'dist');

async function assertBuilt(path, what, buildHint) {
  try {
    const info = await stat(join(path, 'index.html'));
    if (!info.isFile()) throw new Error('not a file');
  } catch {
    throw new Error(
      `${what} has not been built — ${join(path, 'index.html')} is missing.\n` +
        `Run: ${buildHint}`,
    );
  }
}

await assertBuilt(DOCS_DIST, 'The docs site', 'pnpm --filter @meetlab/docs build');
await assertBuilt(DEMO_DIST, 'The demo app', 'pnpm --filter @meetlab/frontend build');

/*
 * Guard against the single mistake that breaks this layout silently. If the
 * demo was built without `base: '/demo/'`, it loads but every asset 404s and
 * the page is blank with no error that points at the cause.
 */
const demoHtml = await readFile(join(DEMO_DIST, 'index.html'), 'utf8');
if (!demoHtml.includes('/demo/assets/')) {
  throw new Error(
    'The demo was built without `base: "/demo/"`.\n' +
      'Its assets would resolve against the docs site and 404.\n' +
      'Check `base` in apps/frontend/vite.config.ts.',
  );
}

// Start clean: a stale file from a previous build would be served forever.
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

await cp(DOCS_DIST, OUT, { recursive: true });
await cp(DEMO_DIST, join(OUT, 'demo'), { recursive: true });

console.log('Assembled dist/');
console.log('  /       docs');
console.log('  /demo   demo app');
