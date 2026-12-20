import { expect, it } from 'vitest';
import css from './app.css?raw';

// The rail's All instances key once ended in "Todas las in…": in every language its name must wrap, never be cut.
it("wraps the All instances key's name onto a second line instead of cutting it short", () => {
  const rule = /\.rail-all-name\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
  expect(rule).not.toMatch(/text-overflow:\s*ellipsis/);
  expect(rule).not.toMatch(/white-space:\s*nowrap/);
  expect(rule).toMatch(/text-wrap:\s*balance/);
});
