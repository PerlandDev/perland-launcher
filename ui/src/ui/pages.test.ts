import { expect, it } from 'vitest';
import { pageCount, pageOf } from './pages';

it('counts the pages a list fills, always one even for none', () => {
  expect([0, 1, 3, 4, 6, 7].map((n) => pageCount(n, 3))).toEqual([1, 1, 1, 2, 2, 3]);
  expect([4, 5, 8, 9].map((n) => pageCount(n, 4))).toEqual([1, 2, 2, 3]);
});

it('finds the page an item is on, and the first page for none', () => {
  expect([0, 2, 3, 5, 6].map((i) => pageOf(i, 3))).toEqual([0, 0, 1, 1, 2]);
  expect([3, 4, 7, 8].map((i) => pageOf(i, 4))).toEqual([0, 1, 1, 2]);
  expect(pageOf(-1, 3)).toBe(0);
});
