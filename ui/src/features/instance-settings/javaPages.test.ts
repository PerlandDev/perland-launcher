import { expect, it } from 'vitest';
import { JAVA_PAGE, pageCount, pageOf } from './javaPages';

it('fits three Javas on a page', () => {
  expect(JAVA_PAGE).toBe(3);
  expect([0, 1, 3, 4, 6, 7].map(pageCount)).toEqual([1, 1, 1, 2, 2, 3]);
});

it('finds the page a Java is on, and the first page for none', () => {
  expect([0, 2, 3, 5, 6].map(pageOf)).toEqual([0, 0, 1, 1, 2]);
  expect(pageOf(-1)).toBe(0);
});
