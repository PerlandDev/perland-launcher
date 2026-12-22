import { useSyncExternalStore } from 'react';

// How much the launcher moves is its own setting (Settings → Performance → Animations), applied to the page as
// `:root[data-motion='reduced']` by applyAppearance. The system's reduced-motion setting is not read: many players turn
// Windows' animations off for speed, and the launcher lost every animation with them (2026-12-22).

/** The player has turned the launcher's animations off. */
export function reducedMotion(): boolean {
  return document.documentElement.dataset.motion === 'reduced';
}

function subscribe(changed: () => void) {
  if (typeof MutationObserver === 'undefined') return () => {};
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
  return () => observer.disconnect();
}

/** `reducedMotion()`, kept up as the player changes it. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, reducedMotion, () => false);
}
