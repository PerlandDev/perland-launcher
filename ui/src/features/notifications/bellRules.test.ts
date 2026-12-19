import { describe, expect, it } from 'vitest';
import type { MedalView, NewsPostView, ServerNews } from '../../ipc/schema';
import { isNew, latestLine } from '../news/newsRules';
import { BELL_WINDOW_MS, bellItems, bellKey, hasNew, withoutDismissed, type NewsSource } from './bellRules';

const now = new Date('2026-12-06T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(now.getTime() - days * DAY).toISOString();

const post = (id: string, createdAt: string, over: Partial<NewsPostView> = {}): NewsPostView => ({
  id,
  type: 'update',
  title: `Post ${id}`,
  body: '',
  startsAt: null,
  endsAt: null,
  imageVersion: null,
  modpack: null,
  createdAt,
  ...over,
});
const page = (posts: NewsPostView[], seen: string | null = null): ServerNews => ({ posts, nextBefore: null, seen });
const source = (invite: string, name: string, p: ServerNews | null): NewsSource => ({ invite, name, page: p });
const medal = (id: string, earnedAt: string | null): MedalView => ({
  id,
  group: 'local',
  kind: 'single',
  unit: 'count',
  tier: earnedAt ? 1 : 0,
  rim: 1,
  value: 1,
  goal: null,
  steps: [],
  earnedAt,
});

describe('bellItems', () => {
  it('pins a ready update first', () => {
    const items = bellItems({
      update: { state: 'ready', version: '1.2.0' },
      news: [source('a', 'Alpha', page([post('1', ago(1))]))],
      medals: [medal('m', ago(0.5))],
      now,
    });
    expect(items[0]).toEqual({ kind: 'update', version: '1.2.0' });
    for (const update of [{ state: 'idle' }, { state: 'downloading', percent: 40 }, { state: 'up_to_date' }] as const) {
      expect(bellItems({ update, news: [], medals: [], now }).some((i) => i.kind === 'update')).toBe(false);
    }
    expect(bellItems({ update: undefined, news: [], medals: [], now })).toEqual([]);
  });

  it('lists news and medals newest first within 14 days', () => {
    const items = bellItems({
      update: undefined,
      news: [source('a', 'Alpha', page([post('1', ago(3))]))],
      medals: [medal('recent', ago(1)), medal('old', ago(20))],
      now,
    });
    expect(items.map((i) => i.kind)).toEqual(['medal', 'news']);
    expect(BELL_WINDOW_MS).toBe(14 * DAY);
  });

  it("one row per server with the line's post and the count of the rest", () => {
    const posts = [post('1', ago(5)), post('2', ago(2)), post('3', ago(4))];
    const [row] = bellItems({ update: undefined, news: [source('a', 'Alpha', page(posts))], medals: [], now });
    expect(row).toMatchObject({ kind: 'news', invite: 'a', name: 'Alpha', post: latestLine(posts, now), more: 2, at: Date.parse(ago(2)) });
  });

  it('counts only the posts inside the window', () => {
    const posts = [post('1', ago(2)), post('2', ago(30))];
    const [row] = bellItems({ update: undefined, news: [source('a', 'Alpha', page(posts))], medals: [], now });
    expect(row).toMatchObject({ kind: 'news', more: 0 });
  });

  it('marks news unread as the line does', () => {
    const posts = [post('1', ago(2))];
    for (const seen of [null, ago(3), ago(1)]) {
      const [row] = bellItems({ update: undefined, news: [source('a', 'Alpha', page(posts, seen))], medals: [], now });
      expect(row).toMatchObject({ unread: isNew(posts, seen, now) });
    }
  });

  it('dedupes servers by invite', () => {
    const items = bellItems({
      update: undefined,
      news: [source('a', 'First', page([post('1', ago(1))])), source('a', 'Second', page([post('1', ago(1))]))],
      medals: [],
      now,
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: 'First' });
  });

  it("skips what it can't read", () => {
    const items = bellItems({
      update: undefined,
      news: [source('a', 'Alpha', null), source('b', 'Beta', page([post('1', 'nope')])), source('c', 'Gamma', page([]))],
      medals: [medal('none', null), medal('bad', 'yesterday-ish')],
      now,
    });
    expect(items).toEqual([]);
  });

  it('keeps a time from a clock that runs ahead', () => {
    const items = bellItems({ update: undefined, news: [], medals: [medal('future', ago(-2))], now });
    expect(items).toHaveLength(1);
  });
});

describe('hasNew', () => {
  it('is new for an update the bell has not shown', () => {
    const items = bellItems({ update: { state: 'ready', version: '1.2.0' }, news: [], medals: [], now });
    expect(hasNew(items, { at: now.getTime(), update: null })).toBe(true);
    expect(hasNew(items, { at: now.getTime(), update: '1.1.0' })).toBe(true);
    expect(hasNew(items, { at: now.getTime(), update: '1.2.0' })).toBe(false);
  });

  it('is not new for news already read elsewhere', () => {
    const posts = [post('1', ago(1))];
    const read = bellItems({ update: undefined, news: [source('a', 'Alpha', page(posts, ago(0.5)))], medals: [], now });
    expect(hasNew(read, { at: Date.parse(ago(2)), update: null })).toBe(false);
    const unread = bellItems({ update: undefined, news: [source('a', 'Alpha', page(posts, ago(3)))], medals: [], now });
    expect(hasNew(unread, { at: Date.parse(ago(2)), update: null })).toBe(true);
  });

  it('is new for a row after the marker', () => {
    const items = bellItems({ update: undefined, news: [], medals: [medal('m', ago(1))], now });
    const at = Date.parse(ago(1));
    expect(hasNew(items, { at: at - 1, update: null })).toBe(true);
    expect(hasNew(items, { at, update: null })).toBe(false);
    expect(hasNew([], { at: 0, update: null })).toBe(false);
  });
});

describe('dismissing a row', () => {
  it('names each row by what it is, so a newer post or tier comes back', () => {
    expect(bellKey({ kind: 'update', version: '1.2.0' })).toBe('update:1.2.0');
    const news = bellItems({ update: undefined, news: [source('inv', 'Survival', page([post('p1', ago(1))]))], medals: [], now })[0]!;
    expect(bellKey(news)).toBe('news:inv:p1');
    const earned = bellItems({ update: undefined, news: [], medals: [medal('first-game', ago(1))], now })[0]!;
    expect(bellKey(earned)).toBe('medal:first-game:1');
  });

  it('leaves out the rows the player closed and keeps the rest', () => {
    const items = bellItems({
      update: undefined,
      news: [source('inv', 'Survival', page([post('p1', ago(1))]))],
      medals: [medal('first-game', ago(2))],
      now,
    });
    expect(withoutDismissed(items, new Set(['medal:first-game:1'])).map((i) => i.kind)).toEqual(['news']);
    expect(withoutDismissed(items, new Set())).toHaveLength(2);
  });
});
