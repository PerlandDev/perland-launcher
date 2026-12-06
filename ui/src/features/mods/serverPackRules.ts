import type { ServerPackChange, ServerPackMod, ServerPackView, ServerStatus } from '../../ipc/schema';

/** Whether a Browse project added to an instance of the player's server goes to the server (staged until Apply) rather than
 *  onto this computer: any mod the server can use. A mod Modrinth says no server runs (Sodium, a minimap) stays local, as do
 *  resource packs and shaders. */
export const goesToServer = (project: { kind: string; serverSide: string }) =>
  project.kind === 'mod' && project.serverSide !== 'unsupported';

/** The server's mods as the Mods tab lists them: those waiting to be removed show under Waiting to apply instead. */
export const onServerRows = (view: ServerPackView): ServerPackMod[] => {
  const leaving = new Set(view.waiting.filter((w) => w.op === 'remove').map((w) => w.file));
  return view.onServer.filter((m) => !leaving.has(m.file));
};

/** A dependency the Engine added leaves with the mod that needed it, so it has no Undo of its own. */
export const undoable = (change: ServerPackChange) => !change.dependency;

/** A mod the player asked for can go onto this computer only, instead of the server. */
export const removable = (change: ServerPackChange) => change.op === 'add' && !change.dependency;

/** What the plate on top of the Mods tab says. */
export type PackState = 'readOnly' | 'stale' | 'behind' | 'waiting' | 'undeployed' | 'clean';

export function packState(view: ServerPackView): PackState {
  if (!view.editable) return 'readOnly';
  if (view.waiting.length > 0 && view.stale) return 'stale';
  if (view.waiting.length > 0 && view.behind) return 'behind';
  if (view.waiting.length > 0) return 'waiting';
  return view.undeployed ? 'undeployed' : 'clean';
}

/** When Apply may reach the server: at its next start always, now only while it runs (a sleeping server starts with it anyway). */
export const applyChoices = (status: ServerStatus | null): ('next_restart' | 'now')[] =>
  status === 'online' ? ['next_restart', 'now'] : ['next_restart'];
