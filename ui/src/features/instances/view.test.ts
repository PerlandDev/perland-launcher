import { describe, expect, it } from 'vitest';
import type { Instance } from '../../ipc/schema';
import { arrange, countKinds, kindsOf, lastPlayedWhen, type Played } from './view';

const inst = (id: string, name: string, extra: Partial<Instance> = {}): Instance =>
  ({
    id,
    name,
    source: { kind: 'none' },
    game: { minecraft: '1.21.4', loader: null },
    server: null,
    ...extra,
  }) as Instance;

const vanilla = inst('a', 'Árbol Survival');
const fabric = inst('b', 'Ocean Base', { game: { minecraft: '1.21.1', loader: { kind: 'fabric', version: '0.16.14' } } });
const server = inst('c', 'asalith fields', { source: { kind: 'perland', invite: 'x' } as Instance['source'] });
const never = inst('d', 'Creative Builds');
const moddedServer = inst('e', 'Modded Server', {
  source: { kind: 'perland', invite: 'y' } as Instance['source'],
  game: { minecraft: '1.20.1', loader: { kind: 'forge', version: '47.4.22' } },
});
const all = [vanilla, fabric, server, never];
const played = new Map<string, Played>([
  ['a', { seconds: 10, lastPlayed: 300 }],
  ['b', { seconds: 99, lastPlayed: 100 }],
  ['c', { seconds: 50, lastPlayed: 200 }],
]);
const base = { query: '', kind: 'all' as const, played, locale: 'en' };

describe('kindsOf', () => {
  it('tells modded from vanilla, and a Perland server is also one of the two', () => {
    expect([vanilla, fabric, server, moddedServer].map(kindsOf)).toEqual([['vanilla'], ['modded'], ['server', 'vanilla'], ['server', 'modded']]);
    expect(countKinds([...all, moddedServer])).toEqual({ all: 5, vanilla: 3, modded: 2, server: 2 });
  });
});

describe('arrange', () => {
  it('sorts by last played, never played last', () => {
    expect(arrange(all, { ...base, sort: 'recent' }).map((i) => i.id)).toEqual(['a', 'c', 'b', 'd']);
  });
  it('sorts by time played and by name, ignoring case and accents', () => {
    expect(arrange(all, { ...base, sort: 'time' }).map((i) => i.id)).toEqual(['b', 'c', 'a', 'd']);
    expect(arrange(all, { ...base, sort: 'name' }).map((i) => i.id)).toEqual(['a', 'c', 'd', 'b']);
  });
  it('finds by name without accents, by version and by loader', () => {
    expect(arrange(all, { ...base, sort: 'name', query: 'arbol' }).map((i) => i.id)).toEqual(['a']);
    expect(arrange(all, { ...base, sort: 'name', query: '1.21.1' }).map((i) => i.id)).toEqual(['b']);
    expect(arrange(all, { ...base, sort: 'name', query: 'fabric' }).map((i) => i.id)).toEqual(['b']);
  });
  it('keeps one kind, a server with mods under both Servers and Modded', () => {
    const more = [...all, moddedServer];
    expect(arrange(more, { ...base, sort: 'name', kind: 'vanilla' }).map((i) => i.id)).toEqual(['a', 'c', 'd']);
    expect(arrange(more, { ...base, sort: 'name', kind: 'modded' }).map((i) => i.id)).toEqual(['e', 'b']);
    expect(arrange(more, { ...base, sort: 'name', kind: 'server' }).map((i) => i.id)).toEqual(['c', 'e']);
  });
});

describe('lastPlayedWhen', () => {
  const now = new Date(2026, 11, 6, 15).getTime() / 1000;
  const at = (y: number, m: number, d: number, h = 12) => new Date(y, m, d, h).getTime() / 1000;
  it('says today, yesterday, days, months and years', () => {
    expect(lastPlayedWhen(at(2026, 11, 6, 1), now, 'en')).toBe('today');
    expect(lastPlayedWhen(at(2026, 11, 5, 23), now, 'en')).toBe('yesterday');
    expect(lastPlayedWhen(at(2026, 11, 1), now, 'en')).toBe('5 days ago');
    expect(lastPlayedWhen(at(2026, 8, 1), now, 'en')).toBe('3 months ago');
    expect(lastPlayedWhen(at(2024, 11, 1), now, 'es')).toBe('hace 2 años');
    expect(lastPlayedWhen(0, now, 'en')).toBeNull();
  });
});
