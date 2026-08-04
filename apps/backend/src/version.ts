/**
 * Build version, surfaced on `/api/health`.
 *
 * A literal rather than an import of `package.json`: under NodeNext module
 * resolution a JSON import from outside `rootDir` drags the manifest into the
 * emitted output and changes the shape of `dist`. In CI this is usually
 * replaced with the commit SHA, which is far more useful than a semver that
 * nobody remembers to bump.
 */
export const VERSION = process.env.GIT_COMMIT_SHA ?? '0.1.0';
