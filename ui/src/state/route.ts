import { useSyncExternalStore } from 'react';
import type { ContentKind } from '../ipc/schema';

/** The content tabs of the Mods & packs screen; no tab means Mods. */
export type ModsTab = Exclude<ContentKind, 'modpack'>;

/** The part of Instance settings to open on: it scrolls into view and takes the keyboard focus. */
/** The Server Room's four tabs, in their fixed order. */
export const ROOM_TABS = ['home', 'store', 'events', 'community'] as const;
export type RoomTab = (typeof ROOM_TABS)[number];

export type InstanceSettingsFocus = 'loader' | 'memory' | 'content';

export type Route =
  | { name: 'home'; id: string | null }
  | { name: 'mods'; id: string; tab?: ModsTab }
  | { name: 'instanceSettings'; id: string; focus?: InstanceSettingsFocus }
  // `file`: a .mrpack dropped on the window, ready to add.
  | { name: 'newInstance'; link?: string; file?: string }
  | { name: 'browse'; kind: ContentKind; instance?: string; project?: string }
  // An empty `invite` means "ask for a link". `relinkFor` is the server instance being re-linked;
  // `linkFor` is a vanilla or imported instance becoming a server instance.
  | { name: 'joinServer'; invite: string; relinkFor?: string; linkFor?: string }
  // `preview`: the canonical invite of the server whose preview is open beside the list.
  | { name: 'servers'; preview?: string }
  // A server's launcher site, full screen under Servers, on one of its four tabs (`packageId`: a package open in the Store).
  // `from: 'servers'`: opened from the list's preview, so Back reopens that preview.
  | { name: 'server-room'; invite: string; tab: RoomTab; packageId?: string; from?: 'servers' }
  // A server the player runs, by its team and its name there.
  | { name: 'manage'; tenantId: string; stack: string }
  // The Skins screen: the wardrobe, opened on a skin and wearing it on an account (the active one by default).
  | { name: 'skins'; skin?: string; account?: string }
  // Medals and achievements: the launcher's medals and the Minecraft achievements on Perland servers.
  | { name: 'achievements' }
  | { name: 'settings' }
  // Everything about the look: the room, the button colour and the player's own room.
  | { name: 'personalize' }
  // The Profile: who is playing, their skin, their accounts and what they have earned. `add` opens Add an account on arrival.
  | { name: 'profile'; add?: boolean };

const HOME: Route = { name: 'home', id: null };
const LAST_KEY = 'perland.lastInstance';

let current: Route = HOME;
const listeners = new Set<() => void>();

export function navigate(route: Route) {
  current = route;
  const id = instanceOf(route);
  if (id) rememberInstance(id);
  listeners.forEach((listener) => listener());
}

/** A place in the server's Room, keeping where its Back goes while the player moves between its tabs and packages. */
export function roomRoute(invite: string, tab: RoomTab, packageId?: string): Route {
  const here = current;
  const from = here.name === 'server-room' && here.invite === invite ? here.from : undefined;
  return { name: 'server-room', invite, tab, ...(packageId !== undefined ? { packageId } : {}), ...(from ? { from } : {}) };
}

/** Back from a server's Room: to the list with its preview open again when the Room was opened from it. */
export function roomBack(invite: string): Route {
  const here = current;
  return here.name === 'server-room' && here.from === 'servers' ? { name: 'servers', preview: invite } : { name: 'servers' };
}

export function routeSnapshot(): Route {
  return current;
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    routeSnapshot,
  );
}

export function instanceOf(route: Route): string | null {
  return 'id' in route ? route.id : null;
}

/** Per-viewer convenience: reopen the last instance. Storage may be unavailable; that's fine. */
export function rememberInstance(id: string) {
  try {
    localStorage.setItem(LAST_KEY, id);
  } catch {
    // ignore: storage is optional
  }
}

export function lastInstance(): string | null {
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
}

export function resetRoute() {
  current = HOME;
  try {
    localStorage.removeItem(LAST_KEY);
  } catch {
    // ignore
  }
  listeners.forEach((listener) => listener());
}
