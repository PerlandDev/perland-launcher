import { expect, it } from 'vitest';
import css from '../../styles/app.css?raw';

/** The text of the block that starts at `head` (a selector or an at-rule), braces balanced. */
function block(head: string, from = 0): string {
  const start = css.indexOf(`${head} {`, from);
  if (start < 0) throw new Error(`no block for ${head} in app.css`);
  let depth = 0;
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(start, i + 1);
  }
  throw new Error(`unclosed block for ${head}`);
}

// jsdom lays nothing out, so these pin the layout checked in a real browser at 960 × 600 to 1920 × 1080.
it('keeps the sources and the form in one card, four across over the form', () => {
  expect(block('  .new-instance')).toMatch(/padding:\s*0/);
  expect(block('  .source-keys')).toMatch(/grid-template-columns:\s*repeat\(4, minmax\(0, 1fr\)\)/);
  expect(block('  .source-hint')).toMatch(/display:\s*none/);
});

it('stands the sources in a column beside the form from 56rem of page, each with its line', () => {
  const wide = block('  @container new-instance (width >= 56rem)');
  expect(wide).toMatch(/grid-template-columns:\s*24rem minmax\(0, 1fr\)/);
  expect(wide).toMatch(/position:\s*sticky/);
  expect(wide).toMatch(/\.source-hint\s*\{[^}]*display:\s*block/);
});

it('puts the name beside the Minecraft version, so Create shows in a short window', () => {
  expect(block('  .new-version-form')).toMatch(/grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
  expect(css).toMatch(/@media \(height < 760px\) \{\s*\.source-seg \{\s*flex-direction:\s*row/);
});
