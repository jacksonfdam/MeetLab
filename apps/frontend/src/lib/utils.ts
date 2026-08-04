import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Merge class names, resolving Tailwind conflicts in favour of the last one.
 *
 * `clsx` alone handles conditionals but not conflicts: `clsx('p-2', 'p-4')`
 * yields `"p-2 p-4"`, and which wins then depends on their order in the
 * generated stylesheet rather than in your code — so a component's `className`
 * override would sometimes work and sometimes not, seemingly at random.
 * `twMerge` understands Tailwind's groups and drops the loser, giving `"p-4"`.
 *
 * This is the single most useful forty characters in a Tailwind codebase, and
 * it is why every component below accepts and merges a `className`.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** Initials for an avatar fallback, e.g. "Ada Lovelace" -> "AL". */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = words[0]?.[0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

/**
 * Deterministically pick one of a fixed set of hues from a string.
 *
 * Used to colour participant avatars. Deterministic matters: the same person
 * must get the same colour for everyone in the meeting and across reloads,
 * which rules out `Math.random()` at mount.
 */
export function hueFromString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(i);
    hash |= 0; // force to 32-bit
  }
  return Math.abs(hash) % 360;
}

/** Format a timestamp as a short local time, e.g. "14:05". */
export function formatTime(epochMs: number): string {
  return new Date(epochMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/** "1:05" / "1:02:05" for a running meeting duration. */
export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number): string => n.toString().padStart(2, '0');

  return hours > 0
    ? `${String(hours)}:${pad(minutes)}:${pad(seconds)}`
    : `${String(minutes)}:${pad(seconds)}`;
}
