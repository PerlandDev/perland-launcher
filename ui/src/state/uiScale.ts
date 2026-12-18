import { isTauri } from '@tauri-apps/api/core';

/** The largest window the launcher is drawn for at its own size. Larger windows draw the same layout a little bigger. */
const BASE_WIDTH = 1920;
const BASE_HEIGHT = 1080;
/** How much of the window's extra size the interface follows: half, so a full screen never makes the chrome loom. */
const PACE = 0.5;
/** The most the interface grows. */
const MAX_SCALE = 1.5;

/**
 * How much the whole interface grows for a window of this logical size (after the system's own display scaling, which
 * already enlarges everything). Up to 1920 × 1080 nothing changes; past it, everything grows at half the pace of the
 * side the window fills first, without steps, up to `MAX_SCALE`. So an ultrawide grows by its height, nothing runs off
 * the bottom, and a full screen only adds a little on top of the system's scaling. The layout never changes with it.
 */
export function uiScale(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 1;
  const grow = Math.min(width / BASE_WIDTH, height / BASE_HEIGHT);
  const scale = 1 + Math.max(0, grow - 1) * PACE;
  return Math.round(Math.min(MAX_SCALE, scale) * 100) / 100;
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
