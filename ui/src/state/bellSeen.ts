import { useSyncExternalStore } from 'react';

// When the bell was last opened, and which launcher update it showed then: its dot lights for anything newer. A
// per-viewer convenience kept in localStorage; every read and write may throw (blocked or cleared storage), and then
// the session copy holds it, so the dot still goes out when the bell is opened.

const KEY = 'perland.bellSeen';

export interface BellSeen {
  /** Milliseconds since the epoch. */
  at: number;
  /** The ready update's version the bell showed, or null. */
  update: string | null;
}

/** The session copy: the stored value once read, or what was marked when storage can't keep it. */
let current: BellSeen | null = null;
const listeners = new Set<() => void>();

function parse(raw: string | null): BellSeen | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    const { at, update } = value as Record<string, unknown>;
    if (typeof at !== 'number' || !Number.isFinite(at)) return null;
    if (update !== null && typeof update !== 'string') return null;
    return { at, update };
  } catch {
    return null;
  }
}

function store(value: BellSeen) {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // ignore: storage is optional, and the session copy already holds it
  }
}

/** The marker. With nothing stored it starts now (and is stored), so what came before the bell isn't "new". */
export function readBellSeen(): BellSeen {
  if (current) return current;
  let stored: BellSeen | null = null;
  try {
    stored = parse(localStorage.getItem(KEY));
  } catch {
    stored = null;
  }
  if (stored === null) {
    stored = { at: Date.now(), update: null };
    store(stored);
  }
  current = stored;
  return current;
}

/** The bell was opened at `now`, showing the ready update `update` (or none). */
export function markBellSeen(now: number, update: string | null) {
  current = { at: now, update };
  store(current);
  listeners.forEach((listener) => listener());
}

export function useBellSeen(): BellSeen {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, readBellSeen);
}

/** Tests: forget the session copy and, unless `keepStored` (a fresh launch), the stored one too. */
export function resetBellSeen({ keepStored = false }: { keepStored?: boolean } = {}) {
  current = null;
  if (!keepStored) {
    try {
      localStorage.removeItem(KEY);
    } catch {
      // ignore
    }
  }
  listeners.forEach((listener) => listener());
}
