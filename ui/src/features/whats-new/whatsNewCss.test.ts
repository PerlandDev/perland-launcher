import { expect, it } from 'vitest';
import css from '../../styles/app.css?raw';

// jsdom lays nothing out: this pins the frame checked in a real browser at 960 × 600 to 1478 × 889.
it("keeps What's new shorter than other dialogs, at the same width", () => {
  const start = css.indexOf('  .dialog[open]:has(.whats-new-list) {');
  const frame = css.slice(start, css.indexOf('}', start));
  expect(frame).toMatch(/width:\s*min\(36rem, calc\(100vw - 4rem\)\)/);
  expect(frame).toMatch(/max-height:\s*min\(40rem, calc\(100dvh - 4rem\)\)/);
});
