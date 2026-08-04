import type { UserConfig } from '@commitlint/types';

/**
 * Conventional Commits enforcement.
 *
 * Every lesson in this codelab is built from micro commits, and the commit log
 * is itself part of the teaching material: a student can read `git log` on any
 * lesson branch and see the feature assembled one decision at a time. That only
 * works if the messages are consistent, so the rule is machine-enforced rather
 * than left to discipline.
 */
const config: UserConfig = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'type-enum': [
      2,
      'always',
      [
        'feat', // a new capability the user can observe
        'fix', // a bug fix
        'docs', // lesson content, README, code comments
        'style', // formatting only, no behaviour change
        'refactor', // behaviour-preserving restructuring
        'perf', // performance work
        'test', // adding or correcting tests
        'build', // build system, bundler, dependencies
        'ci', // CI configuration
        'chore', // housekeeping that fits nowhere else
        'revert', // reverting a previous commit
      ],
    ],
    'subject-case': [2, 'always', 'lower-case'],
    'header-max-length': [2, 'always', 100],
    'body-max-line-length': [0], // long explanatory bodies are encouraged here
  },
};

export default config;
