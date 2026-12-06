/** Which instances the rail keeps once it holds too many to show them all. Pure: the rail and All instances read it. */

/** From this many instances the rail keeps the pinned ones and the last played, and All instances holds the rest. Two fewer
 *  would hide only one or two, which a finder already covers. */
export const CAP_FROM = 9;
/** Until the player pins or unpins one, the rail keeps the first few of their order. */
export const DEFAULT_PINS = 4;
/** How many of the last played the rail keeps beside the pinned ones. */
export const RECENT_COUNT = 3;

/** The pinned instances that still exist, in the pinned order; the first few of the order before the player chooses. */
export function pinnedOf(order: string[], chosen: string[] | null): string[] {
  if (chosen === null) return order.slice(0, DEFAULT_PINS);
  const exists = new Set(order);
  return chosen.filter((id) => exists.has(id));
}

/** The list to save after pinning or unpinning `ids`: pinned ones go to the end, in the order given. */
export function setPinned(order: string[], chosen: string[] | null, ids: string[], pin: boolean): string[] {
  const current = pinnedOf(order, chosen);
  if (!pin) return current.filter((id) => !ids.includes(id));
  return [...current, ...ids.filter((id, i) => !current.includes(id) && ids.indexOf(id) === i)];
}

export function togglePin(order: string[], chosen: string[] | null, id: string): string[] {
  return setPinned(order, chosen, [id], !pinnedOf(order, chosen).includes(id));
}

export interface RailPlan {
  /** The rail holds too many to show them all: it shows `pinned`, `recent` and the All instances key. */
  capped: boolean;
  /** Below the cap, every instance in the player's order. */
  pinned: string[];
  recent: string[];
  /** How many the rail doesn't show. */
  hidden: number;
}

/** What the rail shows. `lastPlayed` is seconds since the epoch, 0 or absent for never. The instance on screen always
 *  has a cabinet, so the coin-slot light marks it: when it is neither pinned nor recent, it leads the recent ones. */
export function railPlan({
  order,
  pinned: chosen,
  lastPlayed,
  selected,
}: {
  order: string[];
  pinned: string[] | null;
  lastPlayed: Map<string, number>;
  selected: string | null;
}): RailPlan {
  if (order.length < CAP_FROM) return { capped: false, pinned: order, recent: [], hidden: 0 };
  const pinned = pinnedOf(order, chosen);
  const played = order
    .filter((id) => !pinned.includes(id) && (lastPlayed.get(id) ?? 0) > 0)
    .sort((a, b) => (lastPlayed.get(b) ?? 0) - (lastPlayed.get(a) ?? 0));
  const current = selected && order.includes(selected) && !pinned.includes(selected) ? [selected] : [];
  const recent = [...current, ...played.filter((id) => id !== selected)].slice(0, RECENT_COUNT);
  return { capped: true, pinned, recent, hidden: order.length - pinned.length - recent.length };
}
