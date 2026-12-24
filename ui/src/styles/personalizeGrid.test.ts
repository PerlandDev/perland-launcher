import { expect, it } from 'vitest';
import { MADE_THEMES } from '../state/appearance';
import css from './app.css?raw';

const columnsAt = (minWidth: string) =>
  new RegExp(`@container personalize-choices \\(width >= ${minWidth.replace('.', '\\.')}\\)\\s*\\{\\s*\\.swatch-keys-wide\\s*\\{\\s*grid-template-columns:\\s*repeat\\((\\d+),`).exec(css)?.[1];

// The themes share rows evenly, so none is left alone on a row of its own (Cherry, the seventh, under six).
it("lays Personalize's themes out in whole rows: all on one when there is room, else four and three", () => {
  expect(css).toMatch(/\.personalize-choices\s*\{[^}]*container:\s*personalize-choices \/ inline-size;/);
  expect(Number(columnsAt('62rem'))).toBe(MADE_THEMES.length);
  expect(Number(columnsAt('36rem'))).toBe(Math.ceil(MADE_THEMES.length / 2));
});

// It followed the page until 2026-12-23; the owner asked for a picture of the whole launcher that stays put.
it('leaves the preview where it is while the choices scroll, at every width', () => {
  const rules = [...css.matchAll(/[^{}]*\.launcher-preview\b[^{}]*\{[^}]*\}/g)].map((m) => m[0]);
  expect(rules.length).toBeGreaterThan(1);
  for (const rule of rules) expect(rule).not.toMatch(/position:\s*(sticky|fixed)/);
  // Beside the choices already in the smallest window (960 px, some 50rem of page), so the themes stay in sight.
  expect(css).toMatch(/@container personalize \(width >= 46rem\)\s*\{\s*\.personalize\s*\{\s*grid-template-columns/);
});
