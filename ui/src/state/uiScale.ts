import { isTauri } from '@tauri-apps/api/core';

/** The window the launcher is drawn for at its own size. Larger windows draw the same layout bigger. */
const BASE_WIDTH = 1600;
const BASE_HEIGHT = 900;
/** The most the interface grows: a 4K window draws like 1600 × 900, a little roomier. */
const MAX_SCALE = 2.4;

/**
 * How much the whole interface grows for a window of this logical size. Up to 1600 × 900 nothing changes; past it,
 * everything grows with the side the window fills first, without steps, up to `MAX_SCALE`. So an ultrawide grows by
 * its height and nothing runs off the bottom, and the layout itself never changes between sizes.
 */
export function uiScale(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 1;
  const grow = Math.min(width / BASE_WIDTH, height / BASE_HEIGHT);
  return Math.round(Math.min(MAX_SCALE, Math.max(1, grow)) * 100) / 100;
}

/**
 * Keeps the interface scaled to the window from now on. In the app it zooms the webview, which keeps pointer
 * coordinates, canvases and `vw` units consistent; in a browser (the mock) it sets CSS `zoom` on `<html>` instead.
 */
export function installUiScale() {
  if (isTauri()) {
    void scaleTheWebview();
    return;
  }
  const fit = () => {
    document.documentElement.style.zoom = String(uiScale(window.innerWidth, window.innerHeight));
  };
  fit();
  window.addEventListener('resize', fit);
}

async function scaleTheWebview() {
  const [{ getCurrentWindow }, { getCurrentWebview }] = await Promise.all([import('@tauri-apps/api/window'), import('@tauri-apps/api/webview')]);
  const win = getCurrentWindow();
  const webview = getCurrentWebview();
  let shown = 1;
  // The window's logical size, not the page's: the page's own width shrinks as the webview zooms.
  const fit = async () => {
    const [size, factor] = await Promise.all([win.innerSize(), win.scaleFactor()]);
    const logical = size.toLogical(factor);
    const scale = uiScale(logical.width, logical.height);
    if (scale === shown) return;
    shown = scale;
    await webview.setZoom(scale);
  };
  const refit = () => void fit().catch(() => {});
  refit();
  await win.onResized(refit);
  await win.onScaleChanged(refit);
}
