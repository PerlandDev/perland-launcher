import { useEffect } from 'react';

/** The longest the window waits, from the first screen, before it shows whatever is drawn. */
export const REVEAL_CAP_MS = 1500;

// The window opens hidden and shows once its first screen is whole (RevealWindow). What is still arriving holds it: the
// settings, Home's list of instances, Home's picture. A hold let go and another taken in the same turn (one screen handing
// over to the next) never shows a half-drawn window, because the check waits for the next turn.
let holds = 0;
let shown = false;
let open: (() => void) | null = null;
let cap: ReturnType<typeof setTimeout> | null = null;
let check: ReturnType<typeof setTimeout> | null = null;

function reveal() {
  if (shown || !open) return;
  shown = true;
  if (cap) clearTimeout(cap);
  if (check) clearTimeout(check);
  open();
}

function scheduleCheck() {
  if (shown || !open || check) return;
  check = setTimeout(() => {
    check = null;
    if (holds === 0) reveal();
  }, 0);
}

/** Hold the window hidden until the returned function is called (at most once counts). No-op once it is shown. */
export function holdReveal(): () => void {
  if (shown) return () => {};
  holds += 1;
  let released = false;
  return () => {
    if (released || shown) return;
    released = true;
    holds -= 1;
    if (holds === 0) scheduleCheck();
  };
}

/** Call `show` once nothing holds the window, or after REVEAL_CAP_MS whatever is still arriving. Once only. */
export function whenRevealed(show: () => void) {
  if (shown || open) return;
  open = show;
  cap = setTimeout(reveal, REVEAL_CAP_MS);
  if (holds === 0) scheduleCheck();
}

/** Holds the window hidden while `waiting` is true. */
export function useHoldReveal(waiting: boolean) {
  useEffect(() => (waiting ? holdReveal() : undefined), [waiting]);
}

/** Tests: a fresh gate. */
export function resetRevealGate() {
  if (cap) clearTimeout(cap);
  if (check) clearTimeout(check);
  holds = 0;
  shown = false;
  open = null;
  cap = null;
  check = null;
}
