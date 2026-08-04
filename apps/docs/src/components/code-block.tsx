import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { createHighlighterCore } from 'shiki/core';

/**
 * Syntax-highlighted code, via Shiki.
 *
 * Shiki is used rather than Prism or Highlight.js because it colours code with
 * the same TextMate grammars and themes VS Code uses — so a snippet on the site
 * looks exactly like the file in the reader's editor. That sounds cosmetic and
 * is not: matching colours is what lets someone glance between the two without
 * re-parsing.
 *
 * The highlighter is a singleton created lazily on first use. Creating one is
 * expensive (it compiles grammars) and doing it per code block would freeze the
 * page on a lesson with twenty snippets.
 */

/**
 * Derived from Shiki's own signature rather than hand-written. A hand-written
 * shape would compile until Shiki changed one option name, then fail at runtime
 * with no warning.
 *
 * `import type` is erased entirely at build time, so naming the module here
 * does not pull Shiki into the initial bundle — the actual `import()` calls
 * below are what load it, lazily.
 */
type Highlighter = Awaited<ReturnType<typeof createHighlighterCore>>;

let highlighterPromise: Promise<Highlighter | null> | null = null;

/**
 * Built from `shiki/core` with explicit imports rather than the convenience
 * `shiki` entry point.
 *
 * The convenience import registers *every* bundled grammar, and the bundler
 * dutifully emits a chunk for each — C++, Emacs Lisp, Wolfram and a hundred
 * others, several hundred kilobytes apiece. They are lazy, so a reader never
 * downloads them, but they bloat the deployment and every build.
 *
 * The JavaScript regex engine, rather than the default Oniguruma one, also
 * drops a ~620 kB WebAssembly payload. It is slightly less capable on exotic
 * grammars; for the ten languages below it is indistinguishable.
 */
async function getHighlighter(): Promise<Highlighter | null> {
  highlighterPromise ??= (async () => {
    const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
      import('shiki/core'),
      import('shiki/engine/javascript'),
    ]);

    return createHighlighterCore({
      engine: createJavaScriptRegexEngine(),
      themes: [import('shiki/themes/github-light.mjs'), import('shiki/themes/github-dark.mjs')],
      langs: [
        import('shiki/langs/typescript.mjs'),
        import('shiki/langs/tsx.mjs'),
        import('shiki/langs/javascript.mjs'),
        import('shiki/langs/jsx.mjs'),
        import('shiki/langs/json.mjs'),
        import('shiki/langs/bash.mjs'),
        import('shiki/langs/css.mjs'),
        import('shiki/langs/html.mjs'),
        import('shiki/langs/yaml.mjs'),
        import('shiki/langs/diff.mjs'),
      ],
    });
  })().catch((error: unknown) => {
    // A failed highlighter must degrade to plain text, never to a blank page —
    // the code is the point of the lesson.
    console.error('Shiki failed to load; falling back to plain code', error);
    return null;
  });

  return highlighterPromise;
}

export function CodeBlock({ code, language }: { code: string; language: string }) {
  const [html, setHtml] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;

    void getHighlighter().then((highlighter) => {
      if (cancelled || !highlighter) return;
      try {
        setHtml(
          highlighter.codeToHtml(code, {
            lang: language,
            // Both themes are emitted, and CSS variables pick one. That means
            // switching light/dark does not require re-highlighting.
            themes: { light: 'github-light', dark: 'github-dark' },
            defaultColor: false,
          }),
        );
      } catch {
        // Unknown language — leave the plain fallback in place.
      }
    });

    return () => {
      cancelled = true;
    };
  }, [code, language]);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );

  const copy = (): void => {
    void navigator.clipboard.writeText(code).then(() => {
      setCopied(true);
      timerRef.current = window.setTimeout(() => {
        setCopied(false);
      }, 1800);
    });
  };

  return (
    <div className="group relative my-5">
      <div className="text-content-muted absolute top-2.5 right-3 z-10 flex items-center gap-2">
        <span className="font-mono text-[10px] tracking-wide uppercase opacity-60">{language}</span>
        <button
          type="button"
          onClick={copy}
          aria-label="Copy code"
          className="hover:bg-line rounded p-1.5 transition-colors"
        >
          {copied ? <Check className="text-success size-3.5" /> : <Copy className="size-3.5" />}
        </button>
      </div>

      {html ? (
        <div
          // `pt-10` on the inner <pre>, not the wrapper: the wrapper must not
          // scroll its own padding away, and the language label plus copy
          // button are absolutely positioned over the top-right corner.
          className="shiki-host border-line scrollbar-slim overflow-x-auto rounded-xl border text-[13px] leading-6 [&_pre]:px-4 [&_pre]:pt-10 [&_pre]:pb-4"
          // Shiki output is generated from lesson markdown that lives in this
          // repository — not from user input — so there is no injection path.
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        <pre className="bg-surface-sunken border-line scrollbar-slim overflow-x-auto rounded-xl border px-4 pt-10 pb-4 text-[13px] leading-6">
          <code className="font-mono">{code}</code>
        </pre>
      )}
    </div>
  );
}
