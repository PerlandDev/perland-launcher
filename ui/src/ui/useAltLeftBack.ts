import { useEffect, useEffectEvent } from 'react';

/** Typing fields keep Alt+Left for the caret; toggles, radios and buttons don't use it. */
const NOT_TYPING = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file', 'image']);

function typingIn(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return !NOT_TYPING.has(target.type);
  return target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target.isContentEditable;
}

/** Alt+Left runs `onBack`, as in a browser or another launcher; not while typing or under an open dialog. */
export function useAltLeftBack(onBack: (() => void) | undefined) {
  const goBack = useEffectEvent(() => onBack?.());
  const hasBack = onBack !== undefined;
  useEffect(() => {
    if (!hasBack) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
      // A dialog over the screen owns the keyboard; leaving under it would strand its task.
      if (typingIn(event.target) || document.querySelector('dialog[open]')) return;
      // The webview would otherwise take it as its own history back.
      event.preventDefault();
      goBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasBack]);
}
