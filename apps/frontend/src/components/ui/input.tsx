import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input
      className={cn(
        'bg-surface border-line text-content placeholder:text-content-muted h-11 w-full rounded-xl border px-4 text-sm',
        'focus-visible:border-accent transition-colors outline-none',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}
