import type { Instance } from './schema';

/** A player with many instances (`?many` in dev:mock): about two dozen local instances of every loader, with time played
 *  and when each last ran, so the rail caps itself and All instances has something to sort. */
const MANY: [id: string, name: string, minecraft: string, loader: Instance['game']['loader'], hours: number, daysAgo: number][] = [
  ['survival-panas', 'Survival con los panas', '1.21.4', null, 128, 0],
  ['create-steam', 'Create & Steam', '1.20.1', { kind: 'forge', version: '47.4.22' }, 63, 0],
  ['skyblock-realms', 'Skyblock Realms', '1.21.1', null, 9, 1],
  ['hardcore-121', 'Hardcore 1.21', '1.21.4', null, 22, 1],
  ['redstone-lab', 'Redstone Lab', '1.21.4', null, 15, 3],
  ['fabric-performance', 'Fabric Performance', '1.21.4', { kind: 'fabric', version: '0.16.14' }, 4, 7],
  ['magic-dungeons', 'Magic & Dungeons', '1.21.1', { kind: 'neoforge', version: '21.1.77' }, 31, 14],
  ['tech-factory', 'Tech Factory', '1.20.1', { kind: 'forge', version: '47.4.22' }, 57, 21],
  ['parkour-practice', 'Parkour Practice', '1.20.6', null, 2, 22],
  ['snapshot-testing', 'Snapshot Testing', '26.3', null, 1, 33],
  ['ocean-base', 'Ocean Base', '1.21.1', { kind: 'fabric', version: '0.16.14' }, 18, 35],
  ['shaders-showcase', 'Shaders Showcase', '1.21.4', { kind: 'fabric', version: '0.16.14' }, 3, 50],
  ['oneblock', 'Oneblock', '1.20.1', { kind: 'fabric', version: '0.16.14' }, 11, 60],
  ['pvp-189', 'PvP 1.8.9', '1.8.9', null, 40, 95],
  ['speedrun-seeds', 'Speedrun Seeds', '1.16.1', null, 5, 120],
  ['old-beta', 'Old Beta Nostalgia', 'b1.7.3', null, 1, 180],
  ['quilt-experiments', 'Quilt Experiments', '1.20.1', { kind: 'quilt', version: '0.27.1' }, 0, 0],
  ['farming-valley', 'Farming Valley', '1.21.1', { kind: 'neoforge', version: '21.1.77' }, 26, 240],
  ['ice-fire-trial', 'Ice & Fire Trial', '1.20.1', { kind: 'forge', version: '47.4.22' }, 2, 300],
  ['creative-builds', 'Creative Builds', '1.21.4', null, 70, 380],
];

const DAY = 86_400;

export function manyInstances(now: number): { instances: Instance[]; playtime: [string, number][]; lastPlayed: [string, number][] } {
  const instances = MANY.map(
    ([id, name, minecraft, loader]): Instance => ({
      id,
      name,
      source: { kind: 'none' },
      game: { minecraft, loader },
      updatePolicy: 'ask',
      optionalChoices: {},
      java: { path: null, memoryMb: 4096, args: '' },
      window: { mode: 'default' },
      server: null,
      artSeed: null,
      art: 'auto',
      icon: null,
      bannerFocus: null,
      bannerZoom: null,
      bannerEdges: null,
      bannerAspect: null,
    }),
  );
  const played = MANY.filter(([, , , , hours]) => hours > 0);
  return {
    instances,
    playtime: played.map(([id, , , , hours]) => [id, hours * 3600]),
    // An hour or two apart within a day, so "today" still has an order.
    lastPlayed: played.map(([id, , , , , daysAgo], index) => [id, now - daysAgo * DAY - (index + 1) * 3600]),
  };
}
