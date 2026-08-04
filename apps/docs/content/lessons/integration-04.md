---
id: integration-04
track: integration
order: 4
title: Deploying the frontend and the docs
duration: 20
difficulty: beginner
summary: SPA rewrites, monorepo build commands, cache headers, and analytics that need no consent banner.
objectives:
  - Deploy two Vite apps from one monorepo to Vercel
  - Configure SPA routing so a deep link does not 404
  - Add Vercel Analytics and interpret what it tells you
---

## Two projects, one repository

Vercel deploys a _directory_, so create two projects from the same repo:

| Project        | Root directory  | Output |
| -------------- | --------------- | ------ |
| `meetlab`      | `apps/frontend` | `dist` |
| `meetlab-docs` | `apps/docs`     | `dist` |

Because the apps depend on `@meetlab/shared`, the build must run from the repository root:

```bash
# Install command
pnpm install --frozen-lockfile

# Build command (frontend)
pnpm --filter @meetlab/shared build && pnpm --filter @meetlab/frontend build
```

Set **Root Directory** to `apps/frontend` and enable "Include files outside the root directory", or the workspace packages are not available.

## The rewrite that stops 404s

```json
{
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
}
```

Without this, `https://meetlab.vercel.app/abc-defg-hij` returns 404. Vercel looks for a _file_ at that path; there is none, because the route only exists inside the client-side router.

**This breaks exactly the URL you ask people to share** — the meeting invitation. It works when you click through from the home page and fails when you paste the link, which is the worst possible way for a bug to behave.

## Cache headers

```json
{
  "headers": [
    {
      "source": "/assets/(.*)",
      "headers": [{ "key": "cache-control", "value": "public, max-age=31536000, immutable" }]
    }
  ]
}
```

Vite fingerprints asset filenames (`index-B1Od7ZBC.js`), so their content can never change under a given name — cache them for a year. `index.html` must **not** be cached that way, or users never receive a new build. Vercel's default for HTML is correct; only override the fingerprinted assets.

## Environment variables

```bash
VITE_API_URL=https://your-service.up.railway.app
```

Remember these are **inlined into the bundle at build time**, so they are public. There is no such thing as a secret in a frontend environment variable. Changing one requires a redeploy, not just a restart.

## Vercel Analytics

```tsx
import { Analytics } from '@vercel/analytics/react';

<Analytics />;
```

**Why it is worth having.** Not vanity metrics. On the demo it answers "does anyone actually complete a call?"; on the docs it answers "which lesson do people stop at?" — a cliff at one lesson means that lesson is unclear, which is directly actionable.

**Privacy.** It records page views and Web Vitals with no cookies and no cross-site identifier, which is what lets it run without a consent banner in most jurisdictions. Note _most_: if you add custom events carrying anything user-identifying, that changes, and you own that decision.

**What to read.** Core Web Vitals — LCP under 2.5s, INP under 200ms, CLS under 0.1. For this app INP matters most: it measures how quickly the UI responds to a click, and a mute button that lags is a mute button people press twice.

## Verify

1. Open the deployed frontend and create a meeting
2. **Copy the URL and paste it into a fresh tab** — this is the rewrite test
3. Join from a second device on a _different network_, which is the TURN test
4. Check the docs site links to the demo correctly

Step 3 is the one people skip, and it is the one that finds the TURN problem.

## Common mistakes

- No SPA rewrite, so shared links 404
- Root directory set without including files outside it, so the workspace build fails
- Caching `index.html` aggressively and pinning users to an old build
- Testing only on one network, and never exercising TURN

## Challenge

Set up a preview deployment for pull requests that points at a **staging** backend. Then work out how the backend's `CORS_ORIGINS` can accept Vercel's per-deployment preview URLs, which are unique per commit. A regex or a wildcard subdomain match is required — and think about what that widens.

## AI prompt

> I am deploying two Vite apps from one pnpm monorepo to Vercel, both depending on a shared workspace package.
>
> Show the exact project settings, install and build commands, and `vercel.json` for each. Then explain how to make preview deployments work when the frontend needs to talk to a backend whose CORS allow-list cannot know the preview URL in advance — compare a wildcard origin regex, a preview-only permissive backend, and a proxy through the Vercel deployment itself, including the security implications of each.

## Summary

- Two Vercel projects, both building from the repository root
- The SPA rewrite is what makes shared meeting links work
- Fingerprinted assets cache forever; `index.html` must not
- Analytics answers "where do people stop?", which is directly actionable

**Next:** production concerns and where to go from here.
