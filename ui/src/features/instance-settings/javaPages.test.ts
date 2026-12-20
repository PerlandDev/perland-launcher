import { expect, it } from 'vitest';
import { JAVA_PAGE } from './javaPages';

it('fits three Javas on a page', () => {
  expect(JAVA_PAGE).toBe(3);
});
