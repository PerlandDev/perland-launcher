import type { ServerPackApplied, ServerPackChange, ServerPackMod, ServerPackView } from './schema';
import { fail } from './mockFree';
import { LONG_MOD_NAMES } from './mockLongLists';

/** The answer `handleServerPack` gives a command it doesn't handle. */
export const NOT_SERVER_PACK = Symbol('not a server-pack command');

/** What `?serverPack=` seeds on the `survival` server instance: `owned` (the player runs it: two changes waiting and a
 *  teammate's draft), `clean` (owned, nothing waiting), `behind` (owned, the server's pack moved since the draft started),
 *  `notEditable` (owned, the Engine can't edit its modpack), `undeployed` (owned, the last Apply merged but its deploy
 *  failed), `stale` (owned, the draft follows a branch the server left) or `none` (not the player's server; the default). */
export type ServerPackScenario = 'owned' | 'clean' | 'behind' | 'notEditable' | 'undeployed' | 'stale' | 'none';

interface MockServerPack {
  view: ServerPackView;
}

export type ServerPackState = Map<string, MockServerPack>;

/** How long Apply takes in the mock, in ms: the Engine merges, then deploys. */
export const MOCK_PACK_APPLY_MS = 1200;

const metafile = (name: string) => `mods/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.pw.toml`;

const mod = (name: string, version: string, side = 'both', projectId: string | null = null): ServerPackMod => ({
  file: metafile(name),
  name,
  filename: `${name.replace(/[^A-Za-z0-9]+/g, '')}-${version}.jar`,
  side,
  projectId,
  versionNumber: version,
  iconUrl: null,
  removable: true,
});

/** The mods a seeded server runs. */
export const SEEDED_SERVER_MODS: ServerPackMod[] = [
  mod('Farmer\'s Delight', '1.2.4', 'both', 'R2OftAxM'),
  mod('Waystones', '14.1.6', 'both', 'LOpKHB2A'),
  mod('Balm', '7.3.9', 'both', 'MBAkmtvl'),
  mod('Jade', '11.12.1', 'both', 'nvQzSEkH'),
  mod('Xaero\'s Minimap', '24.6.1', 'client', '1bokaNcj'),
  mod('Sodium', '0.5.11', 'client', 'AANobbMI'),
];

const change = (op: string, item: ServerPackMod, dependency = false, requiredBy: string[] = []): ServerPackChange => ({
  op,
  name: item.name,
  file: item.file,
  projectId: item.projectId,
  versionId: op === 'add' ? `v-${item.file}` : null,
  versionNumber: op === 'add' ? item.versionNumber : null,
  dependency,
  requiredBy,
  paths: [item.file],
});

function seeded(tenantId: string, stack: string, scenario: ServerPackScenario): MockServerPack {
  const create = mod('Create', '6.0.4', 'both', 'LNytGWDc');
  const flywheel = mod('Flywheel', '1.0.2', 'both', '5lpsZEfm');
  const waystones = SEEDED_SERVER_MODS[1]!;
  const waiting =
    scenario === 'owned' || scenario === 'behind' || scenario === 'stale'
      ? [change('add', create), change('add', flywheel, true, ['Create']), change('remove', waystones)]
      : [];
  return {
    view: {
      editable: scenario !== 'notEditable',
      tenantId,
      stack,
      waiting: scenario === 'notEditable' ? [] : waiting,
      onServer: scenario === 'notEditable' ? [] : SEEDED_SERVER_MODS.map((m) => ({ ...m })),
      others: scenario === 'owned' ? [{ author: 'ana', itemCount: 2 }] : [],
      warnings: [],
      behind: scenario === 'behind',
      stale: scenario === 'stale',
      undeployed: scenario === 'undeployed',
      head: waiting.length > 0 && scenario !== 'notEditable' ? `h-${waiting.length}` : null,
    },
  };
}

/** Seeds the scenario on instance `id`, whose server is `stack` on team `tenantId`. */
export function seedServerPack(state: ServerPackState, id: string, tenantId: string, stack: string, scenario: ServerPackScenario) {
  if (scenario === 'none') return;
  state.set(id, seeded(tenantId, stack, scenario));
}

/** `?longLists`: the server runs every long-list mod too. */
export function lengthenServerPack(state: ServerPackState, id: string) {
  const pack = state.get(id);
  if (!pack || !pack.view.editable) return;
  pack.view.onServer = [...pack.view.onServer, ...LONG_MOD_NAMES.map((name, i) => mod(name, `1.${i}.0`))].sort((a, b) => a.name.localeCompare(b.name));
}

/** A server just made from instance `id` (Play this with friends): owned, nothing waiting, running what the instance had. */
export function linkServerPack(state: ServerPackState, id: string, tenantId: string, stack: string) {
  state.set(id, seeded(tenantId, stack, 'clean'));
}

/** A Modrinth project's title as the mock catalog names it, else its id. */
export type ProjectTitle = (projectId: string) => string | null;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The six `server_pack*` commands, as the app answers them. */
export async function handleServerPack(
  state: ServerPackState,
  title: ProjectTitle,
  cmd: string,
  args: Record<string, unknown>,
): Promise<ServerPackView | ServerPackApplied | null | typeof NOT_SERVER_PACK> {
  if (!cmd.startsWith('server_pack')) return NOT_SERVER_PACK;
  const id = String(args.id ?? '');
  const pack = state.get(id);
  if (cmd === 'server_pack') return pack ? pack.view : null;
  if (!pack) fail('auth', 'manage_forbidden', "You can't change this server's modpack.");
  const view = pack!.view;
  if (!view.editable) fail('network', 'server_not_found', "That server wasn't found.");
  // As the Engine: a draft that follows a branch the server left takes no write.
  if (view.stale && cmd !== 'server_pack_catch_up') fail('network', 'pack_draft_changed', "The server's modpack changed meanwhile. Try again.");
  // Every write onto the draft moves its head.
  const moved = () => {
    const n = Number(view.head?.slice(2) ?? 0) + 1;
    view.head = view.waiting.length > 0 ? `h-${n}` : null;
  };
  switch (cmd) {
    case 'server_pack_add': {
      const projectId = String(args.projectId ?? '');
      const name = title(projectId) ?? projectId;
      const file = metafile(name);
      if (view.waiting.some((w) => w.file === file) || view.onServer.some((m) => m.file === file)) return view;
      const item: ServerPackMod = { ...mod(name, '1.0.0', 'both', projectId), file };
      view.waiting = [...view.waiting, { ...change('add', item), versionId: (args.versionId as string | null) ?? null }];
      moved();
      return view;
    }
    case 'server_pack_remove': {
      // `?slowRemove`: the Engine takes a while to answer, as it can, so the row's busy state shows.
      if (typeof location !== 'undefined' && location.search.includes('slowRemove')) await new Promise((r) => setTimeout(r, 3000));
      const file = String(args.file ?? '');
      const target = view.onServer.find((m) => m.file === file);
      if (!target) fail('pack', 'pack_mod_refused', "This mod can't be added to the server's modpack.");
      if (!view.waiting.some((w) => w.file === file)) view.waiting = [...view.waiting, change('remove', target!)];
      moved();
      return view;
    }
    case 'server_pack_undo': {
      if (typeof location !== 'undefined' && location.search.includes('slowRemove')) await new Promise((r) => setTimeout(r, 3000));
      const paths = new Set((args.paths as string[] | undefined) ?? []);
      const gone = view.waiting.filter((w) => w.paths.some((p) => paths.has(p))).map((w) => w.name);
      view.waiting = view.waiting.filter(
        (w) => !w.paths.some((p) => paths.has(p)) && !(w.dependency && w.requiredBy.length > 0 && w.requiredBy.every((r) => gone.includes(r))),
      );
      moved();
      return view;
    }
    case 'server_pack_catch_up':
      view.behind = false;
      return view;
    case 'server_pack_apply': {
      if (view.waiting.length === 0 && !view.undeployed) fail('network', 'pack_draft_empty', 'There are no changes waiting for the server.');
      if (view.behind) fail('network', 'pack_draft_changed', "The server's modpack changed meanwhile. Try again.");
      if (view.waiting.length > 0 && args.head !== view.head)
        fail('network', 'pack_draft_changed', 'Your changes for the server changed since you looked at them. Check them, then apply again.');
      await wait(MOCK_PACK_APPLY_MS);
      const removed = new Set(view.waiting.filter((w) => w.op === 'remove').map((w) => w.file));
      const added = view.waiting
        .filter((w) => w.op === 'add')
        .map((w) => ({ ...mod(w.name, w.versionNumber ?? '1.0.0', 'both', w.projectId), file: w.file }));
      view.onServer = [...view.onServer.filter((m) => !removed.has(m.file)), ...added].sort((a, b) =>
        a.name.toLowerCase().localeCompare(b.name.toLowerCase()),
      );
      view.waiting = [];
      view.undeployed = false;
      view.head = null;
      return { result: args.when === 'now' ? 'applied' : 'pending' };
    }
    default:
      return fail('game', 'internal', `mock has no command ${cmd}`);
  }
}
