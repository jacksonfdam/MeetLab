import { Loader2 } from 'lucide-react';

/**
 * Shown while a lazily loaded route chunk downloads.
 *
 * Intentionally minimal. On a fast connection this is visible for a handful of
 * frames, and anything more elaborate would register as a flash of unrelated
 * content rather than as a loading state.
 */
export function RouteFallback() {
  return (
    <div className="bg-canvas flex min-h-dvh items-center justify-center" role="status">
      <Loader2 className="text-accent size-8 animate-spin" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
