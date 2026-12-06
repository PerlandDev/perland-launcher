import { useSyncExternalStore } from 'react';

interface ActivityState {
  open: boolean;
  /** Open over the whole screen rather than as a drawer at its foot. */
  full: boolean;
  focus: string | null;
  /** The drawer's height in px, as the player last dragged it; null until they do. */
  height: number | null;
  /** Where Home's Play docks while Activity covers it: the slot in the drawer's bar. */
  playSlot: HTMLElement | null;
}

const HEIGHT_KEY = 'perland.activityHeight';

function storedHeight(): number | null {
  try {
    const value = Number(localStorage.getItem(HEIGHT_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

let state: ActivityState = { open: false, full: false, focus: null, height: storedHeight(), playSlot: null };
const listeners = new Set<() => void>();
const set = (next: ActivityState) => {
  state = next;
  listeners.forEach((listener) => listener());
};

/** Open Activity, optionally on one instance's tab (used when a game crashes). */
export function openActivity(focus: string | null = state.focus) {
  set({ ...state, open: true, focus });
}

/** Closing always comes back as a drawer next time: full screen is a choice for this look, not a mode. */
export function closeActivity() {
  set({ ...state, open: false, full: false });
}

export function toggleFullActivity() {
  set({ ...state, open: true, full: !state.full });
}

/** The height the player dragged the drawer to, kept for the next time it opens. */
export function setActivityHeight(height: number) {
  set({ ...state, height });
  try {
    localStorage.setItem(HEIGHT_KEY, String(Math.round(height)));
  } catch {
    // A height that can't be kept only lasts this session.
  }
}

export function setPlaySlot(playSlot: HTMLElement | null) {
  if (state.playSlot !== playSlot) set({ ...state, playSlot });
}

export function resetActivity() {
  set({ open: false, full: false, focus: null, height: null, playSlot: null });
}

export function useActivity(): ActivityState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => state,
  );
}
