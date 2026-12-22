import { expect, it } from 'vitest';
import css from './app.css?raw';

const rule = (selector: string) => new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
const px = (value: string | undefined) => Number(/([\d.]+)px/.exec(value ?? '')?.[1] ?? NaN);

// Mods & packs' tabs and its filter are the first row of the screen's scroller, which clips: the row keeps room above it
// for the focus ring (its width past its offset), or the ring's top is cut off (the filter, 2026-12-22).
it("leaves room above Mods & packs' tabs row for the focus ring", () => {
  const ring = rule(':focus-visible');
  const reach = px(/outline:\s*([\d.]+px)/.exec(ring)?.[1]) + px(/outline-offset:\s*([\d.]+px)/.exec(ring)?.[1]);
  expect(reach).toBe(5);
  expect(px(/padding-top:\s*([\d.]+px)/.exec(rule('.content-tabs-row'))?.[1])).toBeGreaterThanOrEqual(reach);
});
