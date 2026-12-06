/** Which instances the rail keeps once it holds too many to show them all. Pure: the rail and All instances read it. */

/** How many cabinets the rail's list has room for, measured (railRoom): `all` with nothing else under the list, `capped`
 *  with the All instances key under it and the seam over the recent ones. Null when the rail can't be measured. */
export interface RailRoom {
  all: number;
  capped: number;
}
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

/** What the rail shows. It lists every instance while their cabinets fit (`room.all`, `damaged` counting the damaged
 *  cabinets that always sit last); once they wouldn't, it keeps the pinned ones and up to three of the last played, as
 *  many as fit beside the All instances key. `lastPlayed` is seconds since the epoch, 0 or absent for never. The
 *  instance on screen always has a cabinet, so the coin-slot light marks it: when it is neither pinned nor recent, it
 *  leads the recent ones, room or not. */
export function railPlan({
  order,
  damaged = 0,
  pinned: chosen,
  lastPlayed,
  selected,
  room,
}: {
  order: string[];
  damaged?: number;
  pinned: string[] | null;
  lastPlayed: Map<string, number>;
  selected: string | null;
  room: RailRoom | null;
}): RailPlan {
  if (room === null || order.length + damaged <= room.all) return { capped: false, pinned: order, recent: [], hidden: 0 };
  const pinned = pinnedOf(order, chosen);
  const played = order
    .filter((id) => !pinned.includes(id) && (lastPlayed.get(id) ?? 0) > 0)
    .sort((a, b) => (lastPlayed.get(b) ?? 0) - (lastPlayed.get(a) ?? 0));
  const current = selected && order.includes(selected) && !pinned.includes(selected) ? [selected] : [];
  const slots = Math.max(current.length, Math.min(RECENT_COUNT, room.capped - pinned.length - damaged));
  const recent = [...current, ...played.filter((id) => id !== selected)].slice(0, slots);
  const hidden = order.length - pinned.length - recent.length;
  // A key that hides nothing only takes room: the list scrolls instead, as it always did.
  if (hidden <= 0) return { capped: false, pinned: order, recent: [], hidden: 0 };
  return { capped: true, pinned, recent, hidden };
}
