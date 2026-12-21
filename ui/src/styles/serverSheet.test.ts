import { expect, it } from 'vitest';
import css from './app.css?raw';

/** The text of the block that starts at `head`, braces balanced. */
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

// jsdom lays nothing out, so these pin the sizes checked in a real browser from 960 × 600 to 1920 × 1080.
it('keeps a server dialog one size whatever Where is, and never taller than it needs', () => {
  const sheet = block('  .dialog[open]:has(.server-sheet)');
  expect(sheet).toMatch(/width:\s*min\(38rem, calc\(100vw - 4rem\)\)/);
  expect(sheet).toMatch(/max-height:\s*min\(44rem, calc\(100dvh - 4rem\)\)/);
  // After the team form's wider rule, so a team server does not widen it.
  expect(css.indexOf('.dialog[open]:has(.server-sheet)')).toBeGreaterThan(css.indexOf('.dialog[open]:has(.server-form:not([hidden]))'));
});

it('keeps a short field short', () => {
  expect(block('  .field-short')).toMatch(/max-width:\s*24rem/);
});

it('shares a row of keys out evenly, three to a row and two for two or four, so none is left alone', () => {
  expect(block('  .key-rows')).toMatch(/grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\)/);
  expect(block('  .key-rows:is(:has(> :nth-child(2):last-child), :has(> :nth-child(4):last-child))')).toMatch(
    /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/,
  );
});
