import { ArrowRight, BookOpen, Clock, ExternalLink, Layers } from 'lucide-react';
import { Link } from 'react-router';
import { TRACKS, lessons, lessonsFor, totalMinutes } from '@/lib/content';
import { useProgress } from '@/lib/progress';

// Served from /demo on this same domain in production; a separate dev server
// locally. See `layout.tsx` for the reasoning.
const DEMO_URL =
  (import.meta.env.VITE_DEMO_URL as string | undefined) ??
  (import.meta.env.DEV ? 'http://localhost:5173' : '/demo');

export function HomePage() {
  const { completed } = useProgress();
  const hours = Math.round(totalMinutes() / 60);

  return (
    <div className="mx-auto max-w-4xl px-5 py-12 sm:px-8">
      <section>
        <p className="text-accent text-sm font-semibold tracking-wide uppercase">Codelab</p>
        <h1 className="text-content mt-3 text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          Build a Google Meet clone from scratch
        </h1>
        <p className="text-content-muted mt-4 max-w-2xl text-lg text-pretty">
          Peer-to-peer video over WebRTC, signaling over WebSockets, and a React interface — built
          one commit at a time, with every decision explained. No SDKs, no black boxes.
        </p>

        <dl className="text-content-muted mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <div className="flex items-center gap-1.5">
            <BookOpen className="size-4" />
            <dt className="sr-only">Lessons</dt>
            <dd>{lessons.length} lessons</dd>
          </div>
          <div className="flex items-center gap-1.5">
            <Clock className="size-4" />
            <dt className="sr-only">Estimated time</dt>
            <dd>~{hours} hours</dd>
          </div>
          <div className="flex items-center gap-1.5">
            <Layers className="size-4" />
            <dt className="sr-only">Tracks</dt>
            <dd>{TRACKS.length} independent tracks</dd>
          </div>
        </dl>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            to={`/lesson/${lessons[0]?.id ?? ''}`}
            className="bg-accent text-accent-content inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-medium hover:opacity-90"
          >
            Start the first lesson <ArrowRight className="size-4" />
          </Link>
          <a
            href={DEMO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="border-line text-content hover:bg-surface-raised inline-flex items-center gap-2 rounded-full border px-6 py-3 text-sm font-medium"
          >
            Try the live demo <ExternalLink className="size-4" />
          </a>
        </div>
      </section>

      <section className="mt-16">
        <h2 className="text-content text-xl font-semibold">Two independent tracks</h2>
        <p className="text-content-muted mt-2 max-w-2xl text-sm">
          The frontend and backend tracks share nothing but a typed protocol package, so they can be
          taken in either order — or by two people at once. The integration track joins them.
        </p>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {TRACKS.map((track) => {
            const items = lessonsFor(track.id);
            const done = items.filter((lesson) => completed.has(lesson.id)).length;
            const first = items[0];

            return (
              <Link
                key={track.id}
                to={first ? `/lesson/${first.id}` : '/'}
                className="border-line hover:border-accent group rounded-2xl border p-5 transition-colors"
              >
                <h3 className="text-content group-hover:text-accent font-semibold">
                  {track.label}
                </h3>
                <p className="text-content-muted mt-1.5 text-sm">{track.blurb}</p>
                <p className="text-content-muted mt-4 text-xs tabular-nums">
                  {done} of {items.length} complete
                </p>
                <div className="bg-surface-sunken mt-1.5 h-1 overflow-hidden rounded-full">
                  <div
                    className="bg-accent h-full rounded-full transition-[width] duration-300"
                    style={{ width: `${String(items.length ? (done / items.length) * 100 : 0)}%` }}
                  />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="mt-16">
        <h2 className="text-content text-xl font-semibold">How this works</h2>
        <ol className="text-content mt-4 space-y-3 text-sm">
          {[
            [
              'Every lesson is a git branch.',
              'Check out frontend-07 to see exactly the code that lesson ends with.',
            ],
            [
              'Every lesson explains the why.',
              'Alternatives considered, tradeoffs taken, and the mistakes the approach avoids.',
            ],
            [
              'Every lesson ends with work.',
              'A challenge to extend what you built, and an AI prompt to explore further.',
            ],
            [
              'Nothing is hidden.',
              'No wrapper libraries. You will write the offer, the answer and the ICE handling yourself.',
            ],
          ].map(([title, detail]) => (
            <li key={title} className="flex gap-3">
              <span className="bg-accent-soft text-content mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                ✓
              </span>
              <span>
                <strong className="text-content font-semibold">{title}</strong>{' '}
                <span className="text-content-muted">{detail}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
