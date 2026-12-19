import { expect, it } from 'vitest';
import css from './app.css?raw';

// A var() of a radius nobody defines draws square corners without a word: the settings cards and Personalize's preview
// once did. Every radius a rule names must be one the stylesheet declares.
it('names only radii the stylesheet declares', () => {
  const declared = new Set([...css.matchAll(/(--radius-[\w-]+)\s*:/g)].map((m) => m[1]));
  const used = new Set([...css.matchAll(/var\((--radius-[\w-]+)\)/g)].map((m) => m[1]));
  expect([...used].filter((name) => !declared.has(name))).toEqual([]);
});
