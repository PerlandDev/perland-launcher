import { expect, it } from 'vitest';
import css from './app.css?raw';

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

// The screen's frame (the marquee's molding, or every other screen's) is a 4px band and a 2px line on its left and top
// edges: the drawer starts inside it, so its lip never runs over the frame into the rail.
it('starts Activity inside the screen frame, open or full screen', () => {
  expect(block('  .activity-drawer')).toMatch(/inset-inline:\s*6px 0/);
  expect(block('  .activity-drawer[data-full]')).toMatch(/top:\s*6px/);
});
