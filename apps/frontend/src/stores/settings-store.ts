import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * Durable user preferences.
 *
 * Split from the meeting store on purpose. These outlive a meeting: your name,
 * your theme, the headset you always use. The meeting store is torn down every
 * time you hang up; this one is not, and persisting a live `MediaStream` to
 * `localStorage` would be nonsense.
 *
 * `persist` writes to `localStorage` on every change and rehydrates on load.
 * The `name` is namespaced so it cannot collide with anything else served from
 * the same origin.
 */

export type Theme = 'light' | 'dark';

interface SettingsState {
  displayName: string;
  theme: Theme;

  /**
   * Remembered device ids.
   *
   * `null` means "no preference — use the system default", which is different
   * from a stale id for a headset that has since been unplugged. When a
   * remembered device is gone we fall back rather than failing, because
   * `getUserMedia` with an `exact` deviceId that no longer exists throws
   * `OverconstrainedError` and the user just sees a black screen.
   */
  audioDeviceId: string | null;
  videoDeviceId: string | null;

  /** Start muted / camera off. Some people always want this. */
  startMuted: boolean;
  startVideoOff: boolean;

  setDisplayName: (name: string) => void;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  setAudioDeviceId: (id: string | null) => void;
  setVideoDeviceId: (id: string | null) => void;
  setStartMuted: (value: boolean) => void;
  setStartVideoOff: (value: boolean) => void;
}

/** Keep the `<html>` class in step with the store. */
function applyTheme(theme: Theme): void {
  document.documentElement.classList.toggle('dark', theme === 'dark');
}

function detectInitialTheme(): Theme {
  // `index.html` already resolved and applied this before first paint; read it
  // back rather than deciding again, so the two can never disagree.
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      displayName: '',
      theme: detectInitialTheme(),
      audioDeviceId: null,
      videoDeviceId: null,
      startMuted: false,
      startVideoOff: false,

      setDisplayName: (displayName) => {
        set({ displayName: displayName.slice(0, 32) });
      },

      setTheme: (theme) => {
        applyTheme(theme);
        set({ theme });
      },

      toggleTheme: () => {
        const next: Theme = get().theme === 'dark' ? 'light' : 'dark';
        applyTheme(next);
        set({ theme: next });
      },

      setAudioDeviceId: (audioDeviceId) => {
        set({ audioDeviceId });
      },
      setVideoDeviceId: (videoDeviceId) => {
        set({ videoDeviceId });
      },
      setStartMuted: (startMuted) => {
        set({ startMuted });
      },
      setStartVideoOff: (startVideoOff) => {
        set({ startVideoOff });
      },
    }),
    {
      name: 'meetlab.settings',
      version: 1,

      /**
       * The theme is stored separately under `meetlab.theme` as well, because
       * the blocking script in `index.html` runs long before this bundle is
       * parsed and needs a value it can read without JSON-parsing the whole
       * settings blob.
       */
      onRehydrateStorage: () => (state) => {
        if (state) applyTheme(state.theme);
      },
    },
  ),
);

/**
 * Mirror the theme into its own key for the pre-paint script in `index.html`.
 *
 * Subscribing outside React is a genuine Zustand strength: this is not UI, so
 * it should not need a component to be mounted for it to work.
 */
useSettingsStore.subscribe((state) => {
  try {
    localStorage.setItem('meetlab.theme', state.theme);
  } catch {
    // Safari private mode throws on write. A lost theme preference is not
    // worth breaking the app over.
  }
});
