import { useCallback, useSyncExternalStore } from 'react';

/**
 * Which lessons the reader has completed.
 *
 * Stored in `localStorage` and exposed through `useSyncExternalStore` — the
 * hook React added precisely for this shape of problem: state that lives
 * outside React, can change from anywhere (including another tab), and must
 * stay consistent with what is rendered.
 *
 * No account, no server. Progress through a tutorial is not worth asking
 * someone to sign up for, and keeping it on the device means the site stays a
 * pile of static files.
 */

const KEY = 'meetlab.docs.progress';

let cache: Set<string> | null = null;
const listeners = new Set<() => void>();

function read(): Set<string> {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    cache = new Set(
      Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [],
    );
  } catch {
    // Private browsing, disabled storage, corrupt JSON — none of which should
    // stop someone reading a lesson.
    cache = new Set();
  }
  return cache;
}

function emit(): void {
  listeners.forEach((listener) => {
    listener();
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Keep tabs in sync: `storage` fires in *other* tabs when this one writes.
  const onStorage = (event: StorageEvent): void => {
    if (event.key === KEY) {
      cache = null;
      listener();
    }
  };
  window.addEventListener('storage', onStorage);

  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * `getSnapshot` must return a referentially stable value between changes, or
 * `useSyncExternalStore` re-renders forever. Returning the cached `Set` (and
 * only replacing it on write) is what provides that stability.
 */
function getSnapshot(): Set<string> {
  return read();
}

function getServerSnapshot(): Set<string> {
  return new Set();
}

export function useProgress(): {
  completed: Set<string>;
  isComplete: (id: string) => boolean;
  toggle: (id: string) => void;
  reset: () => void;
} {
  const completed = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const write = useCallback((next: Set<string>) => {
    cache = next;
    try {
      localStorage.setItem(KEY, JSON.stringify([...next]));
    } catch {
      /* storage unavailable — progress is best-effort */
    }
    emit();
  }, []);

  const toggle = useCallback(
    (id: string) => {
      const next = new Set(read());
      if (next.has(id)) next.delete(id);
      else next.add(id);
      write(next);
    },
    [write],
  );

  const reset = useCallback(() => {
    write(new Set());
  }, [write]);

  return {
    completed,
    isComplete: (id: string) => completed.has(id),
    toggle,
    reset,
  };
}

/* -------------------------------------------------------------------------- */
/* Theme                                                                       */
/* -------------------------------------------------------------------------- */

const THEME_KEY = 'meetlab.docs.theme';

export function initTheme(): void {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    const dark =
      stored === 'dark' ||
      (stored === null && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
  } catch {
    /* ignore */
  }
}

export function toggleTheme(): void {
  const dark = !document.documentElement.classList.contains('dark');
  document.documentElement.classList.toggle('dark', dark);
  try {
    localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light');
  } catch {
    /* ignore */
  }
}
