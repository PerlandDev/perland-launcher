import type { MedalView, NewsPostView, ServerNews, UpdateState } from '../../ipc/schema';
import { isNew, latestLine, parseNewsTime } from '../news/newsRules';

// What the bell lists: a ready launcher update, each server's recent news and the medals earned lately. Built from what
// the launcher already reads (the update state, each instance's news page, the medals), never stored on its own.

/** The bell looks back this far, so something just seen stays listed a while. */
export const BELL_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

/** One server's newest news page, under the instance's name; null while it can't be read (off, offline, no news). */
export interface NewsSource {
  invite: string;
  name: string;
  page: ServerNews | null;
}

export type BellItem =
  | { kind: 'update'; version: string }
  | { kind: 'news'; invite: string; name: string; post: NewsPostView; more: number; unread: boolean; at: number }
  | { kind: 'medal'; medal: MedalView; at: number };

/** In the window: no older than 14 days. A time ahead of this computer's clock is kept. */
const inWindow = (at: number, now: Date) => now.getTime() - at <= BELL_WINDOW_MS;

/** The bell's rows: the update first, then news and medals newest first. What can't be read is left out. */
export function bellItems({
  update,
  news,
  medals,
  now,
}: {
  update: UpdateState | undefined;
  news: NewsSource[];
  medals: MedalView[];
  now: Date;
}): BellItem[] {
  const timed: Extract<BellItem, { at: number }>[] = [];
  const servers = new Set<string>();
  for (const { invite, name, page } of news) {
    if (servers.has(invite) || page === null) continue;
    servers.add(invite);
    const recent = page.posts.filter((p) => {
      const at = parseNewsTime(p.createdAt);
      return at !== null && inWindow(at, now);
    });
    if (recent.length === 0) continue;
    const at = Math.max(...recent.map((p) => parseNewsTime(p.createdAt) as number));
    const post = latestLine(recent, now) as NewsPostView;
    timed.push({ kind: 'news', invite, name, post, more: recent.length - 1, unread: isNew(page.posts, page.seen, now), at });
  }
  for (const medal of medals) {
    if (medal.earnedAt === null) continue;
    const at = Date.parse(medal.earnedAt);
    if (!Number.isNaN(at) && inWindow(at, now)) timed.push({ kind: 'medal', medal, at });
  }
  timed.sort((a, b) => b.at - a.at);
  return update?.state === 'ready' ? [{ kind: 'update', version: update.version }, ...timed] : timed;
}

/** Does the bell's dot light? An update it hasn't shown yet, or a row newer than the last time it was opened; news only
 *  while unread, so reading it on Home puts the dot out here too. */
export function hasNew(items: BellItem[], seen: { at: number; update: string | null }): boolean {
  return items.some((item) => {
    if (item.kind === 'update') return item.version !== seen.update;
    if (item.kind === 'news' && !item.unread) return false;
    return item.at > seen.at;
  });
}

/** The marker the bell sets when the player has seen it: now, or the newest row when its time is ahead of this computer's
 *  clock, so a clock running behind can't keep the dot lit after the bell was opened. */
export function seenUntil(items: BellItem[], now: number): number {
  return Math.max(now, ...items.map((item) => (item.kind === 'update' ? -Infinity : item.at)));
}

/** What a row is, for closing it: a newer post from the same server, a medal's next tier or a newer update is a new row,
 *  so it comes back. */
export function bellKey(item: BellItem): string {
  if (item.kind === 'update') return `update:${item.version}`;
  if (item.kind === 'news') return `news:${item.invite}:${item.post.id}`;
  return `medal:${item.medal.id}:${item.medal.tier}`;
}

/** The rows the player hasn't closed. */
export function withoutDismissed(items: BellItem[], dismissed: ReadonlySet<string>): BellItem[] {
  return items.filter((item) => !dismissed.has(bellKey(item)));
}
