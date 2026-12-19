import { expect, it } from 'vitest';
import { balance, twoColumns } from './balance';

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

it('keeps a pinned card in its column, whatever the others weigh, and lets the rest go where it is shorter', () => {
  // Game and Mods pinned left, Performance pinned right, the server card free: it fills the shorter side.
  const { cards } = balance([600, 300, 200, 150], { unit: 4, gap: 24, pins: [1, 1, 2, null] });
  expect(cards.map((c) => [c.column, c.start])).toEqual([
    [1, 1],
    [1, 157],
    [2, 1],
    [2, 57],
  ]);
  // Light left cards don't pull a right-pinned card over.
  expect(balance([50, 50, 900], { unit: 4, gap: 24, pins: [1, 1, 2] }).cards.map((c) => c.column)).toEqual([1, 1, 2]);
});

it('still ends square with pinned cards', () => {
  const { cards, end } = balance([600, 300, 200], { unit: 4, gap: 24, pins: [1, 1, 2] });
  expect(cards[1]!.start + cards[1]!.span).toBe(end);
  expect(cards[2]!.start + cards[2]!.span).toBe(end);
});

it('goes to two columns only once every card fits its widest row of keys in half the board', () => {
  // 60rem of board at least, as Settings has always needed.
  expect(twoColumns(959, { gap: 24, needs: [] })).toBe(false);
  expect(twoColumns(960, { gap: 24, needs: [] })).toBe(true);
  // A card needing 560px wants a column of 560px: (board - gap) / 2.
  expect(twoColumns(1143, { gap: 24, needs: [300, 560] })).toBe(false);
  expect(twoColumns(1144, { gap: 24, needs: [300, 560] })).toBe(true);
});
