import { expect, it } from 'vitest';
import css from './app.css?raw';

/** The text of the block that starts at `head` (a selector or an at-rule), braces balanced. */
function block(head: string): string {
  const start = css.indexOf(`${head} {`);
  if (start < 0) throw new Error(`no block for ${head} in app.css`);
  let depth = 0;
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(start, i + 1);
  }
  throw new Error(`unclosed block for ${head}`);
}

// jsdom lays nothing out, so these pin the layout checked in a real browser from 960 × 600 to 1920 × 1080.
it('stands the plate beside the parts from 62rem of page, and never lets either grow past its measure', () => {
  const wide = block('  @container settings (width >= 62rem)');
  expect(wide).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\) 19rem/);
  expect(block('  .settings-panels')).toMatch(/max-width:\s*46rem/);
  expect(block('  .settings-tabs')).toMatch(/max-width:\s*72rem/);
});

it('shares the tabs out in rows of three on a narrow page, so none is hidden or left alone', () => {
  const narrow = block('  @container settings (width < 62rem)');
  expect(narrow).toMatch(/grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\)/);
  expect(narrow).not.toMatch(/overflow-x/);
  expect(block('  .settings-tablist > .seg')).toMatch(/min-width:\s*0/);
});

it('puts a short field on one line with its label, the control in its own column', () => {
  expect(block('  @container panel (width >= 30rem)')).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\) 17rem/);
});

// A row followed by a group of keys (Animations, then the graphics card) keeps a seam below it: the rule has to be at
// least as specific as the plain row rule it overrides, or it never applies (2026-12-22).
it('keeps the seam under a row that a group of keys follows', () => {
  expect(css).toMatch(/\.settings-panel > :not\(\.settings-panel-head\):has\(\+ fieldset\)\s*\{\s*box-shadow:\s*0 -1px 0 var\(--color-line\),\s*0 1px 0 var\(--color-line\);/);
});
