import type { Instance } from '../../ipc/schema';

/** What All instances filters by: an instance with a loader (packs included) or plain Minecraft, and, as well, whether it
 *  is a Perland server, so a server with mods shows under both Servers and Modded. */
export type InstanceKind = 'server' | 'modded' | 'vanilla';
export type KindFilter = 'all' | InstanceKind;
export type InstanceSort = 'recent' | 'name' | 'time';
export type InstanceView = 'grid' | 'list';

export const KIND_FILTERS: KindFilter[] = ['all', 'modded', 'vanilla', 'server'];
export const SORTS: InstanceSort[] = ['recent', 'name', 'time'];

export function kindsOf(instance: Instance): InstanceKind[] {
  const game: InstanceKind = instance.game.loader ? 'modded' : 'vanilla';
  return instance.source.kind === 'perland' ? ['server', game] : [game];
}

/** A name or version as the search compares it: lower case, without accents. */
export const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

export interface Played {
  seconds: number;
  /** Seconds since the epoch; 0 for never. */
  lastPlayed: number;
}

/** The instances a search and a kind leave, in the order asked for. The search matches the name, the Minecraft version
 *  and the loader's name. Never played instances go last when sorting by time, by name among themselves. */
export function arrange(
  instances: Instance[],
  { query, kind, sort, played, locale }: { query: string; kind: KindFilter; sort: InstanceSort; played: Map<string, Played>; locale: string },
): Instance[] {
  const needle = fold(query.trim());
  const matches = instances.filter((i) => {
    if (kind !== 'all' && !kindsOf(i).includes(kind)) return false;
    if (!needle) return true;
    const hay = fold([i.name, i.game.minecraft, i.game.loader?.kind ?? ''].join(' '));
    return hay.includes(needle);
  });
  const byName = (a: Instance, b: Instance) => a.name.localeCompare(b.name, locale, { sensitivity: 'base', numeric: true });
  const key = (i: Instance) => (sort === 'time' ? (played.get(i.id)?.seconds ?? 0) : (played.get(i.id)?.lastPlayed ?? 0));
  return [...matches].sort((a, b) => (sort === 'name' ? byName(a, b) : key(b) - key(a) || byName(a, b)));
}

export function countKinds(instances: Instance[]): Record<KindFilter, number> {
  const counts: Record<KindFilter, number> = { all: instances.length, modded: 0, vanilla: 0, server: 0 };
  for (const i of instances) for (const kind of kindsOf(i)) counts[kind] += 1;
  return counts;
}

const DAY = 86_400;

/** When an instance was last played, in the player's language: "today", "yesterday", "3 days ago", "2 months ago". Null
 *  for never. Days are counted between local midnights, so last night is yesterday. */
export function lastPlayedWhen(lastPlayed: number, now: number, locale: string): string | null {
  if (lastPlayed <= 0) return null;
  const midnight = (seconds: number) => {
    const d = new Date(seconds * 1000);
    d.setHours(0, 0, 0, 0);
    return d.getTime() / 1000;
  };
  const days = Math.max(0, Math.round((midnight(now) - midnight(lastPlayed)) / DAY));
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (days < 30) return rtf.format(-days, 'day');
  if (days < 365) return rtf.format(-Math.floor(days / 30), 'month');
  return rtf.format(-Math.floor(days / 365), 'year');
}

const VIEW_KEY = 'perland.instancesView';

/** Grid or list, per viewer. Storage may be unavailable; then it's the grid. */
export function savedView(): InstanceView {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

export function saveView(view: InstanceView) {
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    // ignore: storage is optional
  }
}
