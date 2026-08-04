import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from './ui/button';

/**
 * The application error boundary.
 *
 * This is the one place a class component is still mandatory in React 19.
 * There is no hook equivalent of `componentDidCatch` — the lifecycle runs
 * during React's error handling phase, which hooks cannot participate in.
 *
 * What a boundary does and does not catch matters, because the gaps are where
 * blank screens come from. It catches errors thrown while *rendering*, in
 * lifecycle methods, and in constructors of the tree below it. It does **not**
 * catch:
 *
 *   - errors inside event handlers (wrap those in try/catch)
 *   - errors in async code, including `setTimeout` and promise rejections
 *   - errors thrown in the boundary itself
 *
 * Which is why the WebRTC code below treats socket and peer-connection
 * failures as state to render, not as exceptions to throw: those all happen in
 * callbacks, where no boundary would ever see them.
 */
interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class AppErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // In a real deployment this is where Sentry (or similar) is called. The
    // component stack is the valuable half — a minified stack trace alone
    // rarely tells you which screen the user was on.
    console.error('Unhandled render error', error, info.componentStack);
  }

  private readonly handleReload = (): void => {
    // A full reload rather than clearing the error state. After a render
    // crash the store may hold a half-updated meeting, and recovering into
    // that is how you get a second, stranger crash.
    window.location.reload();
  };

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="bg-canvas flex min-h-dvh items-center justify-center p-6">
        <div className="bg-surface border-line w-full max-w-md rounded-2xl border p-8 text-center">
          <h1 className="text-content text-xl font-semibold">Something went wrong</h1>
          <p className="text-content-muted mt-2 text-sm">
            The app hit an unexpected error and could not continue. Reloading usually fixes it.
          </p>

          {/* The message is shown in development only. In production it may
              contain internals that are useless to a user and useful to an
              attacker. */}
          {!import.meta.env.PROD && (
            <pre className="bg-surface-sunken text-content-muted mt-4 max-h-40 overflow-auto rounded-lg p-3 text-left text-xs">
              {error.message}
            </pre>
          )}

          <Button className="mt-6 w-full" size="lg" onClick={this.handleReload}>
            Reload the page
          </Button>
        </div>
      </div>
    );
  }
}
