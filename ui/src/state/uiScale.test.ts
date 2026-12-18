import { expect, it } from 'vitest';
import { uiScale } from './uiScale';

it('leaves every window up to 1600 × 900 at its own size', () => {
  expect(uiScale(960, 600)).toBe(1);
  expect(uiScale(1280, 720)).toBe(1);
  expect(uiScale(1600, 900)).toBe(1);
  // Wide but short, or tall but narrow: the side that is filled first decides.
  expect(uiScale(2560, 800)).toBe(1);
  expect(uiScale(1400, 1600)).toBe(1);
});

it('grows the whole interface with the window, without steps', () => {
  expect(uiScale(1920, 1080)).toBe(1.2);
  expect(uiScale(2560, 1440)).toBe(1.6);
  expect(uiScale(1760, 990)).toBe(1.1);
  // An ultrawide grows by its height, so nothing runs off the bottom.
  expect(uiScale(3440, 1440)).toBe(1.6);
});

it('stops growing at 2.4 times', () => {
  expect(uiScale(3840, 2160)).toBe(2.4);
  expect(uiScale(7680, 4320)).toBe(2.4);
});

it('reads a size it cannot use as no scale', () => {
  expect(uiScale(0, 0)).toBe(1);
  expect(uiScale(Number.NaN, 900)).toBe(1);
});
