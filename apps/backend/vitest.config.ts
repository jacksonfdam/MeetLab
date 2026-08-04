import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    /**
     * Quiet the logger during tests.
     *
     * The integration suite boots a real server, so it produces real request
     * logs — useful in production, pure noise around an assertion failure.
     * Raising the threshold to `error` means anything the tests *do* print is
     * worth reading.
     */
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'error',
    },
    // Each file gets its own process, so one suite's server cannot bleed into
    // another's. Cheap here because there are few files.
    isolate: true,
  },
});
