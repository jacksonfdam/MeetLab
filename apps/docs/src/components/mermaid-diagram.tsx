import { useEffect, useId, useRef, useState } from 'react';

/**
 * A Mermaid diagram.
 *
 * Diagrams are written as fenced ```mermaid blocks inside the lesson markdown
 * and rendered in the browser. Keeping them as text rather than as exported
 * images is what makes them maintainable: a diagram that drifts from the code
 * it describes is worse than no diagram, and a text diagram shows up in a diff
 * when the architecture changes.
 *
 * Mermaid is imported lazily. It is a large dependency, and a lesson with no
 * diagram should not pay for it.
 */
export function MermaidDiagram({ chart }: { chart: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const reactId = useId();
  // Mermaid needs a DOM-id-safe string; React's useId contains colons.
  const domId = `mermaid-${reactId.replace(/[^a-zA-Z0-9]/g, '')}`;

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const mermaid = (await import('mermaid')).default;
        const isDark = document.documentElement.classList.contains('dark');

        mermaid.initialize({
          startOnLoad: false,
          theme: isDark ? 'dark' : 'neutral',
          securityLevel: 'strict',
          fontFamily: 'ui-sans-serif, system-ui, sans-serif',
        });

        const { svg: rendered } = await mermaid.render(domId, chart);
        if (!cancelled) setSvg(rendered);
      } catch (error) {
        console.error('Mermaid render failed', error);
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
    };
    // Re-render when the theme changes so the diagram never sits light-on-light.
  }, [chart, domId]);

  if (failed) {
    return (
      <pre className="bg-surface-sunken border-line scrollbar-slim my-5 overflow-x-auto rounded-xl border p-4 text-xs">
        <code>{chart}</code>
      </pre>
    );
  }

  return (
    <div
      ref={containerRef}
      // Diagrams are frequently wider than the column on a narrow screen; the
      // container scrolls rather than the page.
      className="bg-surface border-line scrollbar-slim my-6 overflow-x-auto rounded-xl border p-5 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-none"
      role="img"
      aria-label="Diagram"
      dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
    >
      {svg ? undefined : (
        <p className="text-content-muted text-center text-sm">Rendering diagram…</p>
      )}
    </div>
  );
}
