import { CheckCircle2, Circle, ExternalLink, Menu, Moon, Sun, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { TRACKS, lessonsFor } from '@/lib/content';
import { toggleTheme, useProgress } from '@/lib/progress';
import { cn } from '@/lib/cn';

/**
 * Both are overridable at build time so a fork does not have to edit source.
 * Vite inlines `import.meta.env.VITE_*` at build, so these cost nothing at
 * runtime.
 *
 * The demo ships at `/demo` on this same domain, so the default is a relative
 * path rather than an absolute URL. In development the two apps run on separate
 * ports, so point at the frontend's dev server instead.
 */
const DEMO_URL =
  (import.meta.env.VITE_DEMO_URL as string | undefined) ??
  (import.meta.env.DEV ? 'http://localhost:5173' : '/demo');
const REPO_URL =
  (import.meta.env.VITE_REPO_URL as string | undefined) ?? 'https://github.com/jacksonfdam/MeetLab';

/**
 * lucide-react v1 dropped brand icons, so the GitHub mark is inline. Brand
 * marks are trademarks with usage rules of their own — worth owning the asset
 * rather than depending on an icon set to keep shipping it.
 */
function GithubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.4 7.4 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { completed, isComplete } = useProgress();

  return (
    <nav aria-label="Lessons" className="scrollbar-slim h-full overflow-y-auto px-3 pb-10">
      {TRACKS.map((track) => {
        const items = lessonsFor(track.id);
        const done = items.filter((lesson) => completed.has(lesson.id)).length;

        return (
          <section key={track.id} className="mt-6 first:mt-2">
            <header className="px-2">
              <div className="flex items-baseline justify-between">
                <h2 className="text-content text-xs font-semibold tracking-wider uppercase">
                  {track.label}
                </h2>
                <span className="text-content-muted text-[11px] tabular-nums">
                  {done}/{items.length}
                </span>
              </div>
              {/* A progress bar needs a role and values, or a screen reader
                  announces nothing at all. */}
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={items.length}
                aria-valuenow={done}
                aria-label={`${track.label} track progress`}
                className="bg-surface-sunken mt-1.5 h-1 overflow-hidden rounded-full"
              >
                <div
                  className="bg-accent h-full rounded-full transition-[width] duration-300"
                  style={{ width: `${String(items.length ? (done / items.length) * 100 : 0)}%` }}
                />
              </div>
            </header>

            <ul className="mt-2 space-y-0.5">
              {items.map((lesson) => (
                <li key={lesson.id}>
                  <NavLink
                    to={`/lesson/${lesson.id}`}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        'flex items-start gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors',
                        isActive
                          ? 'bg-accent-soft text-content font-medium'
                          : 'text-content-muted hover:bg-surface-raised hover:text-content',
                      )
                    }
                  >
                    {isComplete(lesson.id) ? (
                      <CheckCircle2 className="text-success mt-0.5 size-4 shrink-0" />
                    ) : (
                      <Circle className="mt-0.5 size-4 shrink-0 opacity-40" />
                    )}
                    <span className="min-w-0">
                      <span className="font-mono text-[10px] opacity-60">
                        {String(lesson.order).padStart(2, '0')}
                      </span>{' '}
                      {lesson.title}
                    </span>
                  </NavLink>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </nav>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="bg-canvas min-h-dvh">
      <header className="bg-canvas/90 border-line sticky top-0 z-40 border-b backdrop-blur">
        <div className="flex h-14 items-center gap-3 px-4">
          <button
            type="button"
            className="hover:bg-surface-raised rounded-lg p-2 lg:hidden"
            aria-label={mobileOpen ? 'Close lesson list' : 'Open lesson list'}
            aria-expanded={mobileOpen}
            onClick={() => {
              setMobileOpen((open) => !open);
            }}
          >
            {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>

          <Link to="/" className="flex items-center gap-2">
            <span className="bg-accent text-accent-content rounded-lg px-2 py-1 text-xs font-bold">
              ML
            </span>
            <span className="text-content font-semibold">MeetLab Codelab</span>
          </Link>

          <div className="ml-auto flex items-center gap-1">
            <a
              href={DEMO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-content-muted hover:bg-surface-raised hover:text-content hidden items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm sm:flex"
            >
              Live demo <ExternalLink className="size-3.5" />
            </a>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Source on GitHub"
              className="text-content-muted hover:bg-surface-raised hover:text-content rounded-lg p-2"
            >
              <GithubMark className="size-5" />
            </a>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle colour theme"
              className="text-content-muted hover:bg-surface-raised hover:text-content rounded-lg p-2"
            >
              <Sun className="hidden size-5 dark:block" />
              <Moon className="size-5 dark:hidden" />
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[100rem]">
        {/* Desktop sidebar */}
        <aside className="border-line sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-72 shrink-0 border-r lg:block">
          <Sidebar />
        </aside>

        {/* Mobile drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 top-14 z-30 lg:hidden">
            <button
              type="button"
              aria-label="Close lesson list"
              className="absolute inset-0 bg-black/50"
              onClick={() => {
                setMobileOpen(false);
              }}
            />
            <aside className="bg-canvas border-line relative h-full w-72 border-r">
              <Sidebar
                onNavigate={() => {
                  setMobileOpen(false);
                }}
              />
            </aside>
          </div>
        )}

        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
