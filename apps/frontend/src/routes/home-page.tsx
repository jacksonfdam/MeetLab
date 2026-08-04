import { normalizeRoomId } from '@meetlab/shared';
import { ArrowRight, Loader2, Video } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ApiRequestError, NetworkError, api } from '@/lib/api';
import { useSessionStore } from '@/stores/session-store';
import { useSettingsStore } from '@/stores/settings-store';

/**
 * The landing screen: start a meeting, or enter a code to join one.
 *
 * Creating a meeting hits the API immediately and then routes to the lobby,
 * so the room exists before anyone is asked to grant camera permission. Doing
 * it the other way round means a user can go through the whole permission
 * flow and only then discover the server is unreachable.
 */
export function HomePage() {
  const navigate = useNavigate();
  const displayName = useSettingsStore((state) => state.displayName);
  const setDisplayName = useSettingsStore((state) => state.setDisplayName);
  const setCredentials = useSessionStore((state) => state.setCredentials);

  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const name = displayName.trim();

  async function handleCreate(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!name || busy) return;

    setBusy('create');
    setError(null);

    try {
      const credentials = await api.createRoom(name);
      setCredentials(credentials);
      void navigate(`/${credentials.room.id}`);
    } catch (cause) {
      setError(describeError(cause));
      setBusy(null);
    }
  }

  async function handleJoin(event: FormEvent): Promise<void> {
    event.preventDefault();
    const roomId = normalizeRoomId(code);
    if (!name || !roomId || busy) return;

    setBusy('join');
    setError(null);

    try {
      // Look the room up before routing, so a typo produces a clear message
      // here instead of a dead end in the lobby.
      await api.lookupRoom(roomId);
      void navigate(`/${roomId}`);
    } catch (cause) {
      setError(describeError(cause));
      setBusy(null);
    }
  }

  return (
    <main className="bg-canvas min-h-dvh">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2">
          <div className="bg-accent text-accent-content flex size-9 items-center justify-center rounded-xl">
            <Video className="size-5" />
          </div>
          <span className="text-content text-lg font-semibold">MeetLab</span>
        </div>
        <ThemeToggle />
      </header>

      <div className="mx-auto grid max-w-5xl items-center gap-12 px-6 py-12 lg:grid-cols-2 lg:py-24">
        <section>
          <h1 className="text-content text-4xl font-semibold text-balance lg:text-5xl">
            Video meetings, built from scratch.
          </h1>
          <p className="text-content-muted mt-4 max-w-md text-lg text-pretty">
            A working Google Meet style app in about 1,500 lines — peer-to-peer video over WebRTC,
            signaling over WebSockets, and no black boxes.
          </p>

          <dl className="mt-8 grid grid-cols-3 gap-4 text-sm">
            {[
              ['P2P', 'Media never touches the server'],
              ['E2E', 'Encrypted by WebRTC, always'],
              ['0 deps', 'No Twilio, no Agora, no SDK'],
            ].map(([term, description]) => (
              <div key={term}>
                <dt className="text-accent font-semibold">{term}</dt>
                <dd className="text-content-muted mt-1 text-xs">{description}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="bg-surface border-line rounded-3xl border p-6 shadow-sm sm:p-8">
          <form onSubmit={handleCreate} className="space-y-4">
            <div>
              <label
                htmlFor="display-name"
                className="text-content mb-1.5 block text-sm font-medium"
              >
                Your name
              </label>
              <Input
                id="display-name"
                value={displayName}
                onChange={(event) => {
                  setDisplayName(event.target.value);
                }}
                placeholder="Ada Lovelace"
                maxLength={32}
                autoComplete="name"
                required
              />
            </div>

            <Button type="submit" size="lg" className="w-full" disabled={!name || busy !== null}>
              {busy === 'create' ? <Loader2 className="animate-spin" /> : <Video />}
              Start a new meeting
            </Button>
          </form>

          <div className="my-6 flex items-center gap-3">
            <div className="bg-line h-px flex-1" />
            <span className="text-content-muted text-xs">or join one</span>
            <div className="bg-line h-px flex-1" />
          </div>

          <form onSubmit={handleJoin} className="flex gap-2">
            <Input
              value={code}
              onChange={(event) => {
                setCode(event.target.value);
              }}
              placeholder="abc-defg-hij"
              aria-label="Meeting code"
              // `off` matters: browsers love to autofill a short dashed code
              // with a saved postcode.
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
            <Button
              type="submit"
              variant="secondary"
              size="lg"
              disabled={!name || code.trim().length === 0 || busy !== null}
              aria-label="Join meeting"
            >
              {busy === 'join' ? <Loader2 className="animate-spin" /> : <ArrowRight />}
            </Button>
          </form>

          {error && (
            <p role="alert" className="text-danger mt-4 text-sm">
              {error}
            </p>
          )}
        </section>
      </div>
    </main>
  );
}

function describeError(cause: unknown): string {
  if (cause instanceof ApiRequestError) return cause.message;
  if (cause instanceof NetworkError) return cause.message;
  return 'Something went wrong. Please try again.';
}
