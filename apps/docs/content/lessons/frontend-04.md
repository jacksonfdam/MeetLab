---
id: frontend-04
track: frontend
order: 4
title: Component primitives with cva and Radix Slot
duration: 20
difficulty: intermediate
summary: Variants as data, the polymorphic component problem, and why Fast Refresh cares what a file exports.
objectives:
  - Model component variants with class-variance-authority instead of ternaries
  - Use Radix Slot to render a link that looks like a button, correctly
  - Understand why cn() needs both clsx and tailwind-merge
---

## The problem with a growing button

Every button component starts like this and ends badly:

```tsx
className={`btn ${variant === 'primary' ? 'bg-blue' : variant === 'danger' ? 'bg-red' : ''} ${size === 'lg' ? 'h-12' : 'h-10'}`}
```

`cva` makes variants data instead of control flow:

```ts
const buttonVariants = cva('inline-flex items-center rounded-full', {
  variants: {
    variant: { primary: 'bg-accent text-accent-content', danger: 'bg-danger text-danger-content' },
    size: { md: 'h-10 px-4', lg: 'h-12 px-6' },
  },
  defaultVariants: { variant: 'primary', size: 'md' },
});
```

And `VariantProps<typeof buttonVariants>` derives the prop types from that definition — add a variant and the props widen automatically, with no second place to update.

## cn(): why two libraries

```ts
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
```

`clsx` handles conditionals and arrays. It does **not** resolve conflicts: `clsx('p-2', 'p-4')` returns `"p-2 p-4"`, and which one wins then depends on their order in the generated stylesheet rather than in your code. That is why a `className` override "sometimes works".

`twMerge` understands Tailwind's conflict groups and drops the loser, yielding `"p-4"`. Together they make `className` overrides predictable, which is the whole reason every component here accepts and merges one.

## asChild: the polymorphic component problem

You need a link that looks like a button. The obvious approach is invalid:

```tsx
<Button><a href="/x">Go</a></Button>   {/* <button><a> — invalid HTML, keyboard trap */}
```

Radix's `Slot` merges props onto its child rather than rendering an element of its own:

```tsx
const Component = asChild ? Slot : 'button';
return <Component className={cn(buttonVariants({ variant, size }), className)} {...props} />;
```

```tsx
<Button asChild>
  <Link to="/">Home</Link>
</Button>
```

You get an `<a>` with button styling: correct semantics for screen readers, working middle-click, working "open in new tab".

## The default that causes accidental reloads

```tsx
{...(asChild ? {} : { type: type ?? 'button' })}
```

A `<button>` inside a `<form>` defaults to `type="submit"`. That single default has caused more accidental page reloads than any other line of HTML. Override it unless the caller asks otherwise.

## Fast Refresh cares what a file exports

React Fast Refresh can only hot-swap a module that exports **components and nothing else**. Exporting the `cva` factory alongside the component makes the whole file ineligible, and every edit triggers a full page reload.

In most apps that is a mild annoyance. Here, a reload means re-granting camera permission and rejoining the meeting. So the factory lives in `button-variants.ts` and the component imports it — file splitting driven by a real constraint rather than by taste.

## Common mistakes

- Using `clsx` alone and wondering why overrides are inconsistent
- Wrapping an `<a>` in a `<button>` instead of using `asChild`
- Exporting constants from component files and losing Fast Refresh

## Challenge

Add a `loading` variant that disables the button and swaps its content for a spinner while preserving its width — a button that shrinks when clicked makes the layout jump. Then verify with a screen reader that the loading state is announced; `aria-busy` alone is usually not enough.

## AI prompt

> Explain Radix UI's `Slot` component: how it merges props onto a child, how it resolves conflicts when both parent and child define `className`, `onClick` or `ref`, and what happens when it receives multiple children or a Fragment.
>
> Then compare `asChild` against two alternatives for polymorphic components: an `as` prop, and simply exporting separate `Button` and `ButtonLink` components. Cover type inference quality, bundle cost, and how each behaves when a consumer needs to forward a ref. Which would you choose for a design system consumed by teams you do not control?

## Summary

- `cva` turns variants into typed data instead of nested ternaries
- `cn()` needs `clsx` for conditionals and `twMerge` for conflicts
- `asChild` produces correct semantics for "a link that looks like a button"
- Exporting non-components from a component file silently disables Fast Refresh

**Next:** routing, and why the lobby deserves its own URL.
