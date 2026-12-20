/**
 * How many more rows each list of a card can show beyond what it always shows (`available` is how many each has to
 * give): one more to each list in turn while `fits` says the card still holds them. A list stops at its first row that
 * doesn't fit; the others go on. Pure: the card asks `fits` of its own layout.
 */
export function fillRows({ available, fits }: { available: number[]; fits: (shown: number[]) => boolean }): number[] {
  const shown = available.map(() => 0);
  const open = available.map((n) => n > 0);
  while (open.some(Boolean)) {
    for (let list = 0; list < shown.length; list++) {
      if (!open[list]) continue;
      shown[list]! += 1;
      if (!fits(shown)) {
        shown[list]! -= 1;
        open[list] = false;
      } else if (shown[list] === available[list]) open[list] = false;
    }
  }
  return shown;
}
