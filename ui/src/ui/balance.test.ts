import { expect, it } from 'vitest';
import { balance } from './balance';

it('puts each card in the column that is shorter so far, in order, and stretches the shorter column to the end', () => {
  // A tall first card: the next two go beside it, one under the other; the last of them reaches its foot.
  expect(balance([400, 100, 100], { unit: 4, gap: 24 })).toEqual({
    cards: [
      { column: 1, start: 1, span: 106 },
      { column: 2, start: 1, span: 31 },
      { column: 2, start: 32, span: 75 },
    ],
    end: 107,
  });
});

it('keeps the left column on a tie, so the first card is always top left', () => {
  const { cards } = balance([100, 100, 100], { unit: 4, gap: 24 });
  expect(cards.map((c) => c.column)).toEqual([1, 2, 1]);
});

it('ends both columns on the same line, whatever the cards weigh', () => {
  const { cards, end } = balance([120, 520, 180, 260, 300], { unit: 4, gap: 24 });
  for (const column of [1, 2]) {
    const last = cards.filter((c) => c.column === column).at(-1)!;
    expect(last.start + last.span).toBe(end);
  }
});

it('lays out nothing for no cards', () => {
  expect(balance([], { unit: 4, gap: 24 })).toEqual({ cards: [], end: 1 });
});
