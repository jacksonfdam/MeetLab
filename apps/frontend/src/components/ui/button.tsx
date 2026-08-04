import { Slot } from '@radix-ui/react-slot';
import type { VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { buttonVariants } from './button-variants';

/**
 * The button primitive, in the shadcn/ui style.
 *
 * Two ideas do the work here, and both are worth understanding rather than
 * copying:
 *
 * **`cva`** (in `button-variants.ts`) turns a set of props into a class
 * string. The alternative — template literals with nested ternaries — is what
 * button components historically degenerate into. Variants declared as data
 * can be typed: `VariantProps` derives the prop types from the definition, so
 * adding a variant automatically widens the accepted props.
 *
 * **`asChild`** solves the "button that is really a link" problem. A styled
 * `<button>` wrapping an `<a>` is invalid HTML and a keyboard trap. With
 * `asChild`, Radix's `Slot` merges these props and classes onto the child
 * element instead of rendering a button at all — so you get an `<a>` that
 * looks like a button, with correct semantics for screen readers, middle
 * click, and "open in new tab".
 */
export type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    /** Render the child element instead of a `<button>`, merging props onto it. */
    asChild?: boolean;
  };

export function Button({ className, variant, size, asChild = false, type, ...props }: ButtonProps) {
  const Component = asChild ? Slot : 'button';

  return (
    <Component
      // A `<button>` inside a form defaults to `type="submit"`, which submits
      // the form. That default has caused more accidental page reloads than
      // any other line of HTML, so it is overridden unless stated.
      {...(asChild ? {} : { type: type ?? 'button' })}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
