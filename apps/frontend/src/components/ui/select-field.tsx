import type { ComponentProps, ReactNode } from 'react';
import { useId } from 'react';
import { cn } from '@/lib/utils';

/**
 * A labelled native `<select>`.
 *
 * Deliberately not a Radix Select. On mobile, a native select opens the
 * platform's own picker — a scroll wheel on iOS, a full-screen list on
 * Android — which is far easier to use one-handed than a custom listbox, and
 * it is accessible for free. A device picker is exactly the case where the
 * native control wins.
 *
 * `useId` generates the id linking label to control. Hardcoding one would
 * break the moment two pickers appear on the same screen, which is precisely
 * what the lobby does with a camera and a microphone selector.
 */
export function SelectField({
  label,
  icon,
  className,
  children,
  ...props
}: ComponentProps<'select'> & { label: string; icon?: ReactNode }) {
  const id = useId();

  return (
    <div className="w-full">
      <label htmlFor={id} className="text-content-muted mb-1.5 block text-xs font-medium">
        {label}
      </label>
      <div className="relative">
        {icon && (
          <span className="text-content-muted pointer-events-none absolute top-1/2 left-3 -translate-y-1/2">
            {icon}
          </span>
        )}
        <select
          id={id}
          className={cn(
            'bg-surface border-line text-content h-11 w-full appearance-none rounded-xl border pr-9 text-sm',
            icon ? 'pl-10' : 'pl-4',
            'focus-visible:border-accent cursor-pointer transition-colors outline-none',
            className,
          )}
          {...props}
        >
          {children}
        </select>
        <svg
          className="text-content-muted pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2"
          viewBox="0 0 20 20"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="m6 8 4 4 4-4"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </div>
  );
}
