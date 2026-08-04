import { Link } from 'react-router';
import { Button } from '@/components/ui/button';

export function NotFoundPage() {
  return (
    <main className="bg-canvas flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-accent text-sm font-semibold tracking-wide uppercase">404</p>
      <h1 className="text-content text-2xl font-semibold">This page does not exist</h1>
      <p className="text-content-muted max-w-sm text-sm">
        Check the meeting code, or start a new meeting from the home page.
      </p>
      <Button asChild size="lg" className="mt-2">
        <Link to="/">Back to home</Link>
      </Button>
    </main>
  );
}
