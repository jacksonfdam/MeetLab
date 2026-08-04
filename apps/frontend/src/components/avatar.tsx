import { cn, hueFromString, initialsOf } from '@/lib/utils';

/**
 * Initials avatar, shown whenever a participant's camera is off.
 *
 * The colour is derived from the participant id rather than chosen at random,
 * so the same person is the same colour for everyone in the meeting and stays
 * that colour across reloads. Random-per-mount colours look fine in a
 * screenshot and are quietly disorienting in use.
 */
export function Avatar({
  name,
  id,
  size = 'md',
  className,
}: {
  name: string;
  id: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const hue = hueFromString(id);

  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full font-semibold text-white select-none',
        size === 'sm' && 'size-8 text-xs',
        size === 'md' && 'size-12 text-sm',
        size === 'lg' && 'size-20 text-2xl',
        className,
      )}
      style={{
        // oklch keeps every generated colour at the same perceived lightness,
        // so white text stays legible on all 360 hues. With hsl it would not:
        // hsl(60 …) yellow is far lighter than hsl(240 …) blue.
        backgroundColor: `oklch(0.55 0.15 ${String(hue)})`,
      }}
      aria-hidden="true"
    >
      {initialsOf(name)}
    </div>
  );
}
