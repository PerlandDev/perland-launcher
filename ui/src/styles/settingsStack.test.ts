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
it('stands the index in a sticky column beside the cards from 64rem of page, 2rem from them', () => {
  const wide = block('  @container settings (width >= 64rem)');
  expect(wide).toMatch(/grid-template-columns:\s*15rem minmax\(0, 1fr\)/);
  expect(wide).toMatch(/column-gap:\s*2rem/);
  expect(wide).toMatch(/position:\s*sticky/);
});

it('keeps a long name inside its key, so a key never reaches the cards', () => {
  expect(block('  .jump-key')).toMatch(/min-width:\s*0/);
  expect(block('  .jump-key > .truncate')).toMatch(/min-width:\s*0/);
});

it('shows the part in view pressed, never lit', () => {
  const current = block('  .jump-key[aria-current]');
  expect(current).toMatch(/translate:\s*0 4px/);
  expect(css).not.toMatch(/\.jump-key\[aria-current\]::before/);
});
