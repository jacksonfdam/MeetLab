import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Tooltips, via Radix.
 *
 * Worth using a primitive rather than a `title` attribute or a hand-rolled
 * `onMouseEnter`: Radix handles the parts that are invisible until they are
 * missing — the tooltip is announced to screen readers, it opens on keyboard
 * focus as well as hover, it dismisses on Escape, and it flips position when
 * it would otherwise overflow the viewport. The control bar sits at the bottom
 * of the screen, so that last one is not hypothetical.
 */
/**
 * Wrapped rather than re-exported as `TooltipPrimitive.Provider`.
 *
 * A bare re-export of a component defined in another module makes this file
 * ineligible for React Fast Refresh. Declaring a real component here keeps hot
 * reloading intact, and gives us one place to set a house-style default delay.
 */
export function TooltipProvider({
  children,
  delayDuration = 300,
}: {
  children: ReactNode;
  delayDuration?: number;
}) {
  return (
    <TooltipPrimitive.Provider delayDuration={delayDuration}>{children}</TooltipPrimitive.Provider>
  );
}

export function Tooltip({
  children,
  label,
  side = 'top',
}: {
  children: ReactNode;
  label: string;
  side?: ComponentProps<typeof TooltipPrimitive.Content>['side'];
}) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={8}
          className={cn(
            'bg-surface-raised text-content border-line z-50 rounded-lg border px-2.5 py-1.5 text-xs shadow-lg',
            'data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0',
          )}
        >
          {label}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
