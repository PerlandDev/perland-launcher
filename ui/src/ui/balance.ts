/** Where one card of a two-column board goes: its column (1 or 2), its first grid row and how many rows it spans. */
export interface Placement {
  column: 1 | 2;
  start: number;
  span: number;
}

/**
 * Lays cards of these heights (px) into two columns on a grid of `unit`-px rows, each card in the column that is
 * shorter so far (the left one on a tie), keeping their order within a column, with `gap` px under each. The shorter
 * column's last card then stretches to where the longer one ends, so the board ends square. `end` is the first row
 * after both columns. A card with a pin (`pins[i]`, 1 or 2) always goes in that column, so it stays put however the
 * others weigh; the rest go where it is shorter.
 */
export function balance(
  heights: number[],
  { unit, gap, pins = [] }: { unit: number; gap: number; pins?: (1 | 2 | null)[] },
): { cards: Placement[]; end: number } {
  const used: [number, number] = [0, 0];
  const cards: Placement[] = heights.map((height, i) => {
    const pin = pins[i];
    const index: 0 | 1 = pin === 2 ? 1 : pin === 1 ? 0 : used[1] < used[0] ? 1 : 0;
    const span = Math.max(1, Math.ceil((height + gap) / unit));
    const card: Placement = { column: (index + 1) as 1 | 2, start: used[index] + 1, span };
    used[index] += span;
    return card;
  });
  const end = Math.max(used[0], used[1]) + 1;
  for (const column of [1, 2] as const) {
    const last = cards.filter((c) => c.column === column).at(-1);
    if (last) last.span = end - last.start;
  }
  return { cards, end };
}

/**
 * Whether a board `width` px wide goes to two columns: it needs `min` px (60rem by default), and each card's `needs`
 * (the widest row of keys it holds, padding included) must fit in half the board, so no row of keys ever breaks in two.
 */
export function twoColumns(width: number, { gap, needs, min = 960 }: { gap: number; needs: number[]; min?: number }): boolean {
  if (width < min) return false;
  const column = (width - gap) / 2;
  return needs.every((need) => need <= column);
}
