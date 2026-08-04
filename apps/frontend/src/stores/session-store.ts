import type { JoinResponse } from '@meetlab/shared';
import { create } from 'zustand';

/**
 * The credentials handed from the lobby to the meeting.
 *
 * Deliberately **not** persisted. An access token in `localStorage` survives
 * the tab, survives the browser restart, and is readable by any script that
 * gets injected into the origin. Keeping it in memory means it dies with the
 * page — the worst case is that a refresh sends the user back to the lobby to
 * rejoin, which costs one click and removes the whole class of problem.
 *
 * This is also why `/:roomId/call` redirects to the lobby when the store is
 * empty rather than trying to recover: without a token there is nothing to
 * recover *from*, and a fresh join is both simpler and safer.
 */
interface SessionState {
  credentials: JoinResponse | null;
  setCredentials: (credentials: JoinResponse) => void;
  clear: () => void;
}

export const useSessionStore = create<SessionState>()((set) => ({
  credentials: null,
  setCredentials: (credentials) => {
    set({ credentials });
  },
  clear: () => {
    set({ credentials: null });
  },
}));
