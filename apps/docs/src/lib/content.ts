/**
 * The lesson index, built at compile time from the markdown on disk.
 *
 * `import.meta.glob` with `eager: true` inlines every lesson into the bundle,
 * so the site needs no server, no database and no build step beyond Vite. For
 * a few dozen documents that is exactly the right trade: the whole codelab
 * ships as static files a CDN can serve, and adding a lesson means adding a
 * file.
 *
 * The frontmatter parser below is deliberately about forty lines rather than a
 * YAML dependency. Lesson frontmatter uses a fixed, tiny shape — scalars and
 * string lists — and pulling in a full YAML engine to read it would add more
 * bytes than all the lesson text combined.
 */

export type Track = 'frontend' | 'backend' | 'integration';
export type Difficulty = 'beginner' | 'intermediate' | 'advanced';

export interface LessonMeta {
  /** Matches the git branch name, e.g. `frontend-07`. */
  id: string;
  track: Track;
  order: number;
  title: string;
  /** Estimated minutes. */
  duration: number;
  difficulty: Difficulty;
  summary: string;
  objectives: string[];
}

export interface Lesson extends LessonMeta {
  /** Markdown body with the frontmatter stripped. */
  body: string;
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

function parseFrontmatter(raw: string): { data: Record<string, string | string[]>; body: string } {
  const match = FRONTMATTER.exec(raw);
  if (!match?.[1]) return { data: {}, body: raw };

  const data: Record<string, string | string[]> = {};
  let currentListKey: string | null = null;

  for (const line of match[1].split(/\r?\n/)) {
    if (line.trim() === '') continue;

    // `  - item` continues the list opened by the previous `key:` line.
    const listItem = /^\s+-\s+(.*)$/.exec(line);
    if (listItem && currentListKey) {
      (data[currentListKey] as string[]).push(unquote(listItem[1] ?? ''));
      continue;
    }

    const pair = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (!pair) continue;

    const [, key = '', value = ''] = pair;
    if (value === '') {
      currentListKey = key;
      data[key] = [];
    } else {
      currentListKey = null;
      data[key] = unquote(value);
    }
  }

  return { data, body: raw.slice(match[0].length) };
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

const modules = import.meta.glob<string>('../../content/lessons/*.md', {
  query: '?raw',
  eager: true,
  import: 'default',
});

function toLesson(path: string, raw: string): Lesson {
  const { data, body } = parseFrontmatter(raw);
  const fallbackId = path.split('/').pop()?.replace(/\.md$/, '') ?? 'unknown';

  return {
    id: typeof data.id === 'string' ? data.id : fallbackId,
    track: (typeof data.track === 'string' ? data.track : 'frontend') as Track,
    order: Number(typeof data.order === 'string' ? data.order : 0),
    title: typeof data.title === 'string' ? data.title : fallbackId,
    duration: Number(typeof data.duration === 'string' ? data.duration : 15),
    difficulty: (typeof data.difficulty === 'string' ? data.difficulty : 'beginner') as Difficulty,
    summary: typeof data.summary === 'string' ? data.summary : '',
    objectives: Array.isArray(data.objectives) ? data.objectives : [],
    body,
  };
}

export const lessons: Lesson[] = Object.entries(modules)
  .map(([path, raw]) => toLesson(path, raw))
  .sort((a, b) => {
    const trackOrder: Record<Track, number> = { frontend: 0, backend: 1, integration: 2 };
    return trackOrder[a.track] - trackOrder[b.track] || a.order - b.order;
  });

export const TRACKS: { id: Track; label: string; blurb: string }[] = [
  {
    id: 'frontend',
    label: 'Frontend',
    blurb: 'React, media devices and WebRTC in the browser.',
  },
  {
    id: 'backend',
    label: 'Backend',
    blurb: 'Express, WebSockets and the signaling server.',
  },
  {
    id: 'integration',
    label: 'Integration',
    blurb: 'Wiring the two together and shipping them.',
  },
];

export function lessonsFor(track: Track): Lesson[] {
  return lessons.filter((lesson) => lesson.track === track);
}

export function lessonById(id: string): Lesson | undefined {
  return lessons.find((lesson) => lesson.id === id);
}

/** Previous and next lesson within the whole curriculum, for the footer nav. */
export function neighbours(id: string): { previous: Lesson | null; next: Lesson | null } {
  const index = lessons.findIndex((lesson) => lesson.id === id);
  if (index === -1) return { previous: null, next: null };
  return {
    previous: lessons[index - 1] ?? null,
    next: lessons[index + 1] ?? null,
  };
}

export function totalMinutes(): number {
  return lessons.reduce((sum, lesson) => sum + lesson.duration, 0);
}
