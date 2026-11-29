import type { TFunction } from 'i18next';
import type { NewsPostView, RoomPageView } from '../../ipc/schema';
import { EVENT_DEFAULT_MS, parseNewsTime } from '../news/newsRules';
import { countdownWords } from './countdown';

// The Engine has no events of its own yet (ruling 2026-11-29): a Room's events are the page's announcements that carry an
// end time and the server's news posts of type `event`. Every other post is news.

/** One thing coming up: `soon` waits for its start, `live` is on until its end, `until` is an announcement running out. */
export interface RoomEvent {
  key: string;
  title: string;
  state: 'soon' | 'live' | 'until';
  /** What the countdown counts to: the start of a `soon` event, the end of the others. */
  at: number;
  /** Owner text from the page (an announcement) rather than a news post. */
  fromPage: boolean;
}

/** The events still to come or under way, live ones first, then the soonest. */
export function roomEvents(page: RoomPageView, posts: NewsPostView[], now: Date): RoomEvent[] {
  const ms = now.getTime();
  const events: RoomEvent[] = [];
  for (const post of posts) {
    const start = parseNewsTime(post.startsAt);
    if (post.type !== 'event' || start === null) continue;
    const end = parseNewsTime(post.endsAt) ?? start + EVENT_DEFAULT_MS;
    if (ms >= end) continue;
    events.push({ key: `post-${post.id}`, title: post.title, state: start > ms ? 'soon' : 'live', at: start > ms ? start : end, fromPage: false });
  }
  page.announcements.forEach((a, i) => {
    const end = parseNewsTime(a.endsAt);
    if (!a.isEvent || end === null || ms >= end || !a.text.trim()) return;
    events.push({ key: `page-${i}`, title: a.text, state: 'until', at: end, fromPage: true });
  });
  const rank = (e: RoomEvent) => (e.state === 'live' ? 0 : 1);
  return events.sort((a, b) => rank(a) - rank(b) || a.at - b.at);
}

/** Calendar days from `now` to `at` in the computer's time zone. */
function daysAhead(now: Date, at: Date): number {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((day(at) - day(now)) / 86_400_000);
}

/** A time in the computer's zone: "Today 8:00 PM", "Tomorrow 8:00 PM", or "Sat, Dec 6 · 6:00 PM". */
export function localWhen(ms: number, now: Date, t: TFunction, lang: string): string {
  const at = new Date(ms);
  const clock = new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit' }).format(at);
  const days = daysAhead(now, at);
  if (days === 0) return t('news.today', { time: clock });
  if (days === 1) return t('news.tomorrow', { time: clock });
  return `${new Intl.DateTimeFormat(lang, { weekday: 'short', month: 'short', day: 'numeric' }).format(at)} · ${clock}`;
}

/** The event's time line (local zone) and its countdown, both as words. */
export function eventWords(event: RoomEvent, now: Date, t: TFunction, lang: string): { when: string; countdown: string } {
  const left = countdownWords(now, new Date(event.at), t);
  if (event.state === 'soon') return { when: localWhen(event.at, now, t, lang), countdown: t('serverRoom.events.starts', { when: left }) };
  const when = event.state === 'live' ? t('serverRoom.events.now') : t('serverRoom.events.until', { date: localWhen(event.at, now, t, lang) });
  return { when, countdown: t('serverRoom.events.ends', { when: left }) };
}
