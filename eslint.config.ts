import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Root ESLint configuration (flat config — ESLint 10 removed `.eslintrc`).
 *
 * One config governs the whole monorepo. Each workspace gets a narrower block
 * layered on top, so backend files are linted against Node globals and
 * frontend files against browser globals, without either leaking into the
 * other. That separation is the point: a `window` reference inside the
 * backend should be a lint error, not a runtime surprise in production.
 */
export default tseslint.config(
  {
    // Ignores must live in their own object to apply globally.
    ignores: [
      '**/dist/**',
      '**/build/**',
      '**/coverage/**',
      '**/node_modules/**',
      '**/*.tsbuildinfo',
      '**/.vercel/**',
    ],
  },

  js.configs.recommended,

  /* `recommendedTypeChecked` — not `strictTypeChecked` — is a deliberate
     choice for a teaching repository. Strict adds rules (like
     `no-unnecessary-condition`) that fire on defensive code students are
     actively being taught to write. See docs lesson 01 for the tradeoff. */
  ...tseslint.configs.recommendedTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,

  {
    languageOptions: {
      parserOptions: {
        // `projectService` replaces the old `project: [...]` glob list. It
        // asks the TypeScript language service which tsconfig owns a file,
        // so new packages are picked up without editing this file.
        // The root `tsconfig.json` claims the repo-level config files so they
        // are type-checked too, rather than silently skipped.
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      // Promises that are intentionally not awaited must say so with `void`.
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: { attributes: false } },
      ],
    },
  },

  /* ---- Frontend + docs: browser environment, React rules ---------------- */
  {
    files: ['apps/frontend/**/*.{ts,tsx}', 'apps/docs/**/*.{ts,tsx}'],
    languageOptions: {
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },

  /* ---- Backend: Node environment --------------------------------------- */
  {
    files: ['apps/backend/**/*.ts'],
    languageOptions: {
      globals: globals.node,
    },
  },

  /* ---- Config files: allow devDependency imports and Node globals ------- */
  {
    files: ['**/*.config.{ts,mts}', 'eslint.config.ts'],
    languageOptions: {
      globals: globals.node,
    },
  },

  /* ---- Plain JavaScript build scripts ----------------------------------- */
  {
    /*
     * `scripts/*.mjs` runs under plain Node with no build step, so it is not
     * claimed by any tsconfig — and type-aware rules cannot run without one.
     * `disableTypeChecked` turns those rules off for these files rather than
     * excluding them from linting altogether, so they still get the syntactic
     * and correctness rules.
     */
    files: ['**/*.mjs', '**/*.cjs', '**/*.js'],
    ...tseslint.configs.disableTypeChecked,
    languageOptions: {
      globals: globals.node,
      parserOptions: {
        /*
         * `disableTypeChecked` switches off the type-aware *rules*, but the
         * parser would still try to locate a tsconfig for the file and fail
         * with "not found by the project service". This turns the lookup off.
         */
        projectService: false,
      },
    },
  },

  /* ---- Tests ------------------------------------------------------------ */
  {
    files: ['**/*.{test,spec}.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },

  // Must stay last: turns off every rule Prettier already handles.
  prettier,
);
