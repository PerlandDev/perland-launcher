/** A tab's list gets a filter once it holds more than this: about what a normal window shows without scrolling. A fixed
 *  count, not the window's scroll bar, so the field stays put while the window is resized. */
export const FILTER_AFTER = 12;

export const showsFilter = (total: number) => total > FILTER_AFTER;

/** Lower case, without accents: "Ñandú" and "nandu" read the same. */
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Whether any of a row's texts holds what the player typed. Nothing typed lets every row through. */
export function matcher(query: string): (...texts: (string | null | undefined)[]) => boolean {
  const wanted = fold(query.trim());
  if (!wanted) return () => true;
  return (...texts) => texts.some((text) => text != null && fold(text).includes(wanted));
}
