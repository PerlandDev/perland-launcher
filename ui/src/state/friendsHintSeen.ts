import { useSyncExternalStore } from 'react';

// Whether this player has met Home's friends key yet: until they have, a one-time hint stands over it (spec 2026-12-06).
// A per-viewer convenience kept in localStorage, like Personalize's lamp; every read and write may throw (blocked or
// cleared storage).

const KEY = 'perland.friendsHintSeen';

/** Seen in this session, so the hint goes even where storage can't keep it. */
let seenNow = false;
const listeners = new Set<() => void>();

/** Seen, or unknowable: when storage can't be read the launcher can't promise the hint will ever go, so it never shows. */
function snapshot(): boolean {
  if (seenNow) return true;
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return true;
  }
}

/** The hint was answered, or the key used: it doesn't come back. */
export function markFriendsHintSeen() {
  if (seenNow) return;
  seenNow = true;
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    // ignore: storage is optional, and the session flag already holds it
  }
  listeners.forEach((listener) => listener());
}

export function useFriendsHintSeen(): boolean {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, snapshot);
}

/** Tests: `seen` stores it as seen (the default for every test, so the hint stays out of their way); otherwise forget the
 *  session flag and, unless `keepStored` (a fresh launch), the stored one too. */
export function resetFriendsHint({ seen = true, keepStored = false }: { seen?: boolean; keepStored?: boolean } = {}) {
  seenNow = false;
  try {
    if (seen) localStorage.setItem(KEY, '1');
    else if (!keepStored) localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
  listeners.forEach((listener) => listener());
}
