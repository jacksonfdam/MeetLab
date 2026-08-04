import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock,
  GitBranch,
  Signal,
} from 'lucide-react';
import { useEffect } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { Markdown } from '@/components/markdown';
import { lessonById, neighbours, type Difficulty } from '@/lib/content';
import { useProgress } from '@/lib/progress';
import { cn } from '@/lib/cn';

const DIFFICULTY_STYLE: Record<Difficulty, string> = {
  beginner: 'bg-success/15 text-success',
  intermediate: 'bg-warning/15 text-warning',
  advanced: 'bg-danger/15 text-danger',
};

export function LessonPage() {
  const { lessonId = '' } = useParams<{ lessonId: string }>();
  const lesson = lessonById(lessonId);
  const { isComplete, toggle } = useProgress();

  // A new lesson should start at the top, not wherever the last one was
  // scrolled to. React Router keeps the scroll position across route changes
  // by default, which is right for a back navigation and wrong for this.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [lessonId]);

  if (!lesson) return <Navigate to="/" replace />;

  const { previous, next } = neighbours(lesson.id);
  const done = isComplete(lesson.id);

  return (
    <article className="mx-auto max-w-3xl px-5 py-10 sm:px-8">
      <header>
        <div className="text-content-muted flex flex-wrap items-center gap-2 text-xs">
          <span className="bg-surface-raised rounded-full px-2.5 py-1 font-mono">{lesson.id}</span>
          <span
            className={cn(
              'rounded-full px-2.5 py-1 font-medium',
              DIFFICULTY_STYLE[lesson.difficulty],
            )}
          >
            <Signal className="mr-1 inline size-3" />
            {lesson.difficulty}
          </span>
          <span className="bg-surface-raised rounded-full px-2.5 py-1">
            <Clock className="mr-1 inline size-3" />
            {lesson.duration} min
          </span>
        </div>

        <h1 className="text-content mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          {lesson.title}
        </h1>
        <p className="text-content-muted mt-3 text-lg text-pretty">{lesson.summary}</p>

        <div className="bg-surface-raised text-content-muted mt-5 flex items-center gap-2 rounded-xl px-4 py-3 text-sm">
          <GitBranch className="size-4 shrink-0" />
          <span>
            Follow along on branch <code className="text-content font-mono">{lesson.id}</code>:
            <code className="bg-surface-sunken text-content ml-2 rounded px-2 py-0.5 font-mono text-xs">
              git switch {lesson.id}
            </code>
          </span>
        </div>

        {lesson.objectives.length > 0 && (
          <section className="border-accent bg-accent-soft/40 mt-6 rounded-xl border-l-4 p-5">
            <h2 className="text-content text-sm font-semibold">What you will learn</h2>
            <ul className="text-content mt-2 list-disc space-y-1 pl-5 text-sm">
              {lesson.objectives.map((objective) => (
                <li key={objective}>{objective}</li>
              ))}
            </ul>
          </section>
        )}
      </header>

      <div className="mt-10">
        <Markdown>{lesson.body}</Markdown>
      </div>

      <div className="border-line mt-12 border-t pt-6">
        <button
          type="button"
          onClick={() => {
            toggle(lesson.id);
          }}
          aria-pressed={done}
          className={cn(
            'flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-medium transition-colors',
            done ? 'bg-success/15 text-success' : 'bg-accent text-accent-content hover:opacity-90',
          )}
        >
          {done ? <CheckCircle2 className="size-4" /> : <Circle className="size-4" />}
          {done ? 'Completed — click to undo' : 'Mark this lesson complete'}
        </button>
      </div>

      <nav className="mt-6 grid gap-3 sm:grid-cols-2" aria-label="Lesson navigation">
        {previous ? (
          <Link
            to={`/lesson/${previous.id}`}
            className="border-line hover:border-accent group rounded-xl border p-4 transition-colors"
          >
            <span className="text-content-muted flex items-center gap-1.5 text-xs">
              <ArrowLeft className="size-3.5" /> Previous
            </span>
            <span className="text-content group-hover:text-accent mt-1 block text-sm font-medium">
              {previous.title}
            </span>
          </Link>
        ) : (
          <div />
        )}

        {next && (
          <Link
            to={`/lesson/${next.id}`}
            className="border-line hover:border-accent group rounded-xl border p-4 text-right transition-colors"
          >
            <span className="text-content-muted flex items-center justify-end gap-1.5 text-xs">
              Next step <ArrowRight className="size-3.5" />
            </span>
            <span className="text-content group-hover:text-accent mt-1 block text-sm font-medium">
              {next.title}
            </span>
          </Link>
        )}
      </nav>
    </article>
  );
}
