import { expect, it } from 'vitest';
import css from './app.css?raw';

function block(head: string): string {
  const start = css.indexOf(`${head} {`);
  if (start < 0) throw new Error(`no block for ${head} in app.css`);
  return css.slice(start, css.indexOf('}', start) + 1);
}

// Under the bars Home's picture is as dark as the dimmed marquee it replaced, so Glass on Home looks as it did.
it("dims Home's picture under the bars as the marquee behind them was dimmed", () => {
  const dim = block('  .marquee[data-dimmed] > svg,\n  .marquee[data-dimmed] > .marquee-banner').match(/filter:\s*([^;]+);/)![1];
  expect(block('.glass-backdrop > canvas.glass-follow')).toContain(`filter: blur(22px) ${dim};`);
});
