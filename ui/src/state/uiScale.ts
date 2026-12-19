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

/** Half the smallest window (960 × 600 in tauri.conf.json): an open window is never this small, even after the system's
 *  display scaling rounds it, so a smaller size is a minimized window. */
const MIN_WIDTH = 480;
const MIN_HEIGHT = 300;

interface Size {
  width: number;
  height: number;
}

/** A size no open window has: the launcher is minimized (Windows reports next to nothing for it). */
export function isMinimizedSize(width: number, height: number): boolean {
  return !(width >= MIN_WIDTH && height >= MIN_HEIGHT);
}

/**
 * While the window is minimized, keeps the page at the last size it really had, so nothing is laid out for the
 * minimized window: otherwise the screens rearrange for it, and the restore shows that tiny layout growing back.
 */
export function holdWhileMinimized(root: HTMLElement, now: Size, last: Size) {
  if (isMinimizedSize(now.width, now.height) && !isMinimizedSize(last.width, last.height)) {
    root.style.width = `${last.width}px`;
    root.style.height = `${last.height}px`;
  } else {
    root.style.width = '';
    root.style.height = '';
  }
}

/** Holds the page's size through every minimize from now on (see `holdWhileMinimized`). */
function installHold() {
  const root = document.documentElement;
  let last: Size = { width: window.innerWidth, height: window.innerHeight };
  window.addEventListener('resize', () => {
    const now = { width: window.innerWidth, height: window.innerHeight };
    holdWhileMinimized(root, now, last);
    if (!isMinimizedSize(now.width, now.height)) last = now;
  });
}

/**
 * Keeps the interface scaled to the window from now on. In the app it zooms the webview, which keeps pointer
 * coordinates, canvases and `vw` units consistent; in a browser (the mock) it sets CSS `zoom` on `<html>` instead.
 */
export function installUiScale() {
  installHold();
  if (isTauri()) {
    void scaleTheWebview();
    return;
  }
  const fit = () => {
    if (isMinimizedSize(window.innerWidth, window.innerHeight)) return;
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
    // A minimized window keeps the scale it had, so restoring it doesn't zoom out and back in.
    if (isMinimizedSize(logical.width, logical.height)) return;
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
