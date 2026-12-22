import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect } from 'react';
import { whenRevealed } from './revealGate';

let shown = false;

/** The main window opens hidden (tauri.conf.json `visible: false`), so the player never sees the webview's white page, the
 *  page before its styles, or a screen still filling in. This shows it once the first screen is whole (`revealGate`: the
 *  settings, Home's list and Home's picture let it go), at most REVEAL_CAP_MS after the first render, already in the
 *  player's theme (`applyAppearance` runs before it). Not on a frame: a hidden window may never get one. If the UI never
 *  gets this far, Rust shows the window after a few seconds anyway (`main.rs`). */
export function RevealWindow() {
  useEffect(() => {
    if (shown) return;
    shown = true;
    // A plain browser (or a failed call) has no window to show: nothing to do.
    whenRevealed(() => {
      void getCurrentWindow()
        .show()
        .catch(() => {});
    });
  }, []);
  return null;
}
