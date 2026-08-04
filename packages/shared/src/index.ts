/**
 * `@meetlab/shared` — the contract between the two learning tracks.
 *
 * The frontend track and the backend track are built independently, by
 * different students, in different branches. This package is the seam where
 * they meet. If both sides compile against it, the integration lesson is
 * mostly a matter of pointing one at the other.
 *
 * Nothing in here may import from `apps/`. The dependency arrow points one
 * way — shared knows nothing about its consumers.
 */
export * from './constants.js';
export * from './domain.js';
export * from './protocol.js';
export * from './http.js';
export * from './ids.js';
