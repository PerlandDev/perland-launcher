import { expect, it } from 'vitest';
import { holdWhileMinimized, isMinimizedSize, uiScale } from './uiScale';

it('leaves every window up to 1920 × 1080 at its own size', () => {
  expect(uiScale(960, 600)).toBe(1);
  expect(uiScale(1280, 720)).toBe(1);
  expect(uiScale(1600, 900)).toBe(1);
  expect(uiScale(1920, 1080)).toBe(1);
  // Wide but short, or tall but narrow: the side that is filled first decides.
  expect(uiScale(2560, 1000)).toBe(1);
  expect(uiScale(1700, 1600)).toBe(1);
});

it('grows gently past it, without steps, at half the pace of the window', () => {
  // The size is the window's logical one, after the system's own scaling, so this only adds a little on top of it.
  expect(uiScale(2240, 1260)).toBe(1.08);
  expect(uiScale(2560, 1440)).toBe(1.17);
  // An ultrawide grows by its height, so nothing runs off the bottom.
  expect(uiScale(3440, 1440)).toBe(1.17);
});

it('stops growing at 1.5 times', () => {
  expect(uiScale(3840, 2160)).toBe(1.5);
  expect(uiScale(7680, 4320)).toBe(1.5);
});

it('reads a size it cannot use as no scale', () => {
  expect(uiScale(0, 0)).toBe(1);
  expect(uiScale(Number.NaN, 900)).toBe(1);
});

it('takes a size under the smallest window for a minimized one, which nothing should be laid out for', () => {
  expect(isMinimizedSize(0, 0)).toBe(true);
  expect(isMinimizedSize(160, 28)).toBe(true);
  expect(isMinimizedSize(959, 900)).toBe(false);
  expect(isMinimizedSize(960, 600)).toBe(false);
  expect(isMinimizedSize(1920, 1040)).toBe(false);
});

it('keeps the page at its last real size while the window is minimized, and lets go once it is back', () => {
  const root = document.documentElement;
  holdWhileMinimized(root, { width: 1920, height: 1040 }, { width: 1920, height: 1040 });
  expect(root.style.width).toBe('');
  holdWhileMinimized(root, { width: 0, height: 0 }, { width: 1920, height: 1040 });
  expect(root.style.width).toBe('1920px');
  expect(root.style.height).toBe('1040px');
  holdWhileMinimized(root, { width: 1920, height: 1040 }, { width: 1920, height: 1040 });
  expect(root.style.width).toBe('');
  expect(root.style.height).toBe('');
});
