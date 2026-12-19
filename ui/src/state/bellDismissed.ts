import { useSyncExternalStore } from 'react';

// The bell rows the player closed (their `bellKey`s), so they don't come back. A per-viewer convenience kept in
// localStorage, like the bell's seen marker; every read and write may throw (blocked or cleared storage), and then the
// session copy holds it, so a closed row still goes away until the launcher restarts.

const KEY = 'perland.bellDismissed';
/** The newest this many are kept: rows leave the bell after 14 days anyway, so older keys only take room. */
const KEEP = 200;

let current: string[] | null = null;
let snapshot: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

function parse(raw: string | null): string[] {
  if (raw === null) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((key): key is string => typeof key === 'string') : [];
  } catch {
    return [];
  }
}

function load(): string[] {
  if (current) return current;
  try {
    current = parse(localStorage.getItem(KEY));
  } catch {
    current = [];
  }
  snapshot = new Set(current);
  return current;
}

export function readBellDismissed(): ReadonlySet<string> {
  load();
  return snapshot;
}

/** Close the row `key` for good. */
export function dismissBellRow(key: string) {
  const next = [...load().filter((k) => k !== key), key].slice(-KEEP);
  current = next;
  snapshot = new Set(next);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // ignore: storage is optional, and the session copy already holds it
  }
  listeners.forEach((listener) => listener());
}

export function useBellDismissed(): ReadonlySet<string> {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, readBellDismissed);
}

/** Tests: forget the session copy and, unless `keepStored` (a fresh launch), the stored one too. */
export function resetBellDismissed({ keepStored = false }: { keepStored?: boolean } = {}) {
  current = null;
  snapshot = new Set();
  if (!keepStored) {
    try {
      localStorage.removeItem(KEY);
    } catch {
      // ignore
    }
  }
  listeners.forEach((listener) => listener());
}
