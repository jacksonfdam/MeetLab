import { cva } from 'class-variance-authority';

/**
 * Button styles, kept in their own module.
 *
 * Not arbitrary file-splitting: React Fast Refresh can only hot-swap a module
 * that exports components and nothing else. A `cva` factory exported alongside
 * `Button` makes the whole file ineligible, so every edit to it triggers a
 * full page reload instead of preserving state. In an app where reloading
 * means re-granting camera permission and rejoining a meeting, that is a
 * meaningful difference to the development loop.
 */
export const buttonVariants = cva(
  [
    'inline-flex items-center justify-center gap-2 whitespace-nowrap',
    'rounded-full text-sm font-medium select-none',
    'transition-colors duration-150',
    'disabled:pointer-events-none disabled:opacity-50',
    // Icons inside buttons should never shrink or capture the pointer.
    '[&_svg]:pointer-events-none [&_svg]:shrink-0',
  ],
  {
    variants: {
      variant: {
        primary: 'bg-accent text-accent-content hover:opacity-90',
        secondary: 'bg-surface-raised text-content hover:bg-line',
        outline: 'border border-line bg-transparent text-content hover:bg-surface-raised',
        ghost: 'bg-transparent text-content hover:bg-surface-raised',
        danger: 'bg-danger text-danger-content hover:opacity-90',
        /** Circular control-bar button, e.g. mute. */
        control: 'bg-surface-raised text-content hover:bg-line rounded-full',
        /** Circular control-bar button in its "off"/destructive state. */
        controlActive: 'bg-danger text-danger-content hover:opacity-90 rounded-full',
      },
      size: {
        sm: 'h-8 px-3 text-xs [&_svg]:size-4',
        md: 'h-10 px-4 [&_svg]:size-4',
        lg: 'h-12 px-6 text-base [&_svg]:size-5',
        icon: 'size-10 [&_svg]:size-5',
        control: 'size-12 [&_svg]:size-5',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
);
