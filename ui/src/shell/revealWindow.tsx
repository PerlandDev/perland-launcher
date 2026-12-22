import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect } from 'react';

let shown = false;

/** The main window opens hidden (tauri.conf.json `visible: false`), so the player never sees the webview's white page or
 *  the page before its styles. This shows it once the first screen has rendered, already in the player's theme
 *  (`applyAppearance` runs before the first render). Not on a frame: a hidden window may never get one. If the UI never
 *  gets this far, Rust shows the window after a few seconds anyway (`main.rs`). */
export function RevealWindow() {
  useEffect(() => {
    if (shown) return;
    shown = true;
    // A plain browser (or a failed call) has no window to show: nothing to do.
    void getCurrentWindow()
      .show()
      .catch(() => {});
  }, []);
  return null;
}
