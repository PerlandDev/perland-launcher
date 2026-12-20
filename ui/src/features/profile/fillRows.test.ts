import { expect, it } from 'vitest';
import { fillRows } from './fillRows';

it('adds rows to each list in turn while the card still fits, and never more than a list has', () => {
  // Room for five more rows: the first list has two to give, so the second takes the rest.
  expect(fillRows({ available: [2, 10], fits: (shown) => shown[0]! + shown[1]! <= 5 })).toEqual([2, 3]);
  // Room for three: one each, then the first list again.
  expect(fillRows({ available: [5, 5], fits: (shown) => shown[0]! + shown[1]! <= 3 })).toEqual([2, 1]);
});

it('stops a list at its first row that does not fit, and lets the other go on', () => {
  // The first list's rows are tall: one fits, the second does not; the second list's short rows keep coming.
  const height = (shown: number[]) => shown[0]! * 100 + shown[1]! * 10;
  expect(fillRows({ available: [3, 4], fits: (shown) => height(shown) <= 140 })).toEqual([1, 4]);
});

it('adds nothing when there is no room, or nothing to add', () => {
  expect(fillRows({ available: [3, 3], fits: () => false })).toEqual([0, 0]);
  expect(fillRows({ available: [0, 0], fits: () => true })).toEqual([0, 0]);
});
