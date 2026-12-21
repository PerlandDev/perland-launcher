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

// Narrow, the preview heads the choices as a compact bar that stays in view while they scroll, as the side column does
// on a wide page; over glass it is solid, so the choices scrolling under it never show through.
it('keeps a narrow preview in view as a compact, solid bar', () => {
  const narrow = /@container personalize \(width < 64rem\)\s*\{([\s\S]*?)\n {2}\}\n/.exec(css)?.[1] ?? '';
  expect(narrow).toMatch(/\.personalize > \.preview-strip\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;/);
  expect(narrow).toMatch(/\.preview-play > \.play\s*\{[^}]*min-height:\s*3rem;/);
  expect(css).toMatch(
    /@container personalize \(width < 64rem\)\s*\{\s*\[data-backdrop='screen'\] main \.personalize > \.preview-strip:not\(dialog \*\)\s*\{\s*background-color:\s*var\(--color-panel\);/,
  );
});
