import { memo, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import rehypeSlug from 'rehype-slug';
import remarkGfm from 'remark-gfm';
import { CodeBlock } from './code-block';
import { MermaidDiagram } from './mermaid-diagram';

/**
 * Lesson markdown, rendered.
 *
 * Two plugins do real work here:
 *
 * - `remark-gfm` adds tables, task lists and strikethrough. Lessons lean on
 *   tables for comparisons, which plain CommonMark has no syntax for.
 * - `rehype-slug` gives every heading an `id`, which is what makes the
 *   on-page contents links and deep links to a section work at all.
 *
 * The `code` override is the interesting part: it intercepts fenced blocks and
 * routes ```mermaid to the diagram renderer and everything else to Shiki.
 */

function extractText(children: ReactNode): string {
  if (typeof children === 'string') return children;
  if (Array.isArray(children)) return children.map(extractText).join('');
  return '';
}

const components: Components = {
  code({ className, children, ...props }) {
    const language = /language-(\w+)/.exec(className ?? '')?.[1];
    const text = extractText(children).replace(/\n$/, '');

    // No language class means an inline `code` span, not a fenced block.
    if (!language) {
      return (
        <code className={className} {...props}>
          {children}
        </code>
      );
    }

    if (language === 'mermaid') {
      return <MermaidDiagram chart={text} />;
    }

    return <CodeBlock code={text} language={language} />;
  },

  // react-markdown wraps fenced code in `<pre><code>`. Our code renderer emits
  // its own container, so the outer `pre` has to get out of the way or the
  // block ends up double-boxed.
  pre({ children }) {
    return <>{children}</>;
  },

  a({ href, children, ...props }) {
    const isExternal = href?.startsWith('http') ?? false;
    return (
      <a
        href={href}
        // `noreferrer` alongside `noopener`: without it, the target page can
        // read `document.referrer` and, in older browsers, `window.opener`.
        {...(isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        {...props}
      >
        {children}
      </a>
    );
  },
};

export const Markdown = memo(function Markdown({ children }: { children: string }) {
  return (
    <div className="lesson-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSlug]}
        components={components}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
});
