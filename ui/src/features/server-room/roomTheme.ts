import type { CSSProperties } from 'react';
import { PALETTES, type ArtPalette } from '../../art/palette';
import type { ServerSiteView } from '../../ipc/schema';
import { contrast, deriveRoom, isHex, mix } from '../../state/customRoom';

// The Server Room's look (spec 2026-11-29, "Theme carry-over"): the server's area takes the launcher room nearest its
// play-site theme, while the title bar, the rail and the drawer keep the player's. The server's colour (`--srv`) marks
// only its molding, its name's shade, its crest and its rings: never the act hue, a status, a selection or text.

/** A room a server's site can take: every made room but cherry, which no play-site theme maps to. */
export type SiteRoom = NonNullable<ServerSiteView['room']>;

/** Each room's ground and ink, the same values as app.css's room blocks. */
const ROOM_GROUND_INK: Record<SiteRoom | 'cherry', { ground: string; ink: string }> = {
  laminate: { ground: '#181410', ink: '#f6f1e7' },
  stone: { ground: '#141619', ink: '#eef1f4' },
  night: { ground: '#10131f', ink: '#eef0fa' },
  forest: { ground: '#111712', ink: '#eef3ea' },
  nether: { ground: '#1a0f0e', ink: '#f8ece8' },
  end: { ground: '#121019', ink: '#f3f0e6' },
  cherry: { ground: '#1b1216', ink: '#f8eef2' },
};

/** A non-text mark must reach 3:1 on the ground (WCAG 1.4.11). */
const MARK_CONTRAST = 3;
/** How far toward ink each step moves a colour that doesn't. */
const STEP = 0.1;

/** The player's own room on `<html>`: its ground and ink, for a server colour drawn in the player's room. */
function playerRoom(): { ground: string; ink: string } {
  const root = document.documentElement;
  if (root.dataset.theme === 'custom') {
    const [background, buttons] = (root.dataset.room ?? '').split(',');
    if (background && buttons && isHex(background) && isHex(buttons)) {
      const tokens = deriveRoom({ background, buttons });
      return { ground: tokens.ground, ink: tokens.ink };
    }
  }
  const theme = root.dataset.theme as keyof typeof ROOM_GROUND_INK | undefined;
  return (theme && ROOM_GROUND_INK[theme]) || ROOM_GROUND_INK.laminate;
}

/** The server's colour as the Room may draw it: stepped toward the room's ink until it reads 3:1 on its ground, so an
 *  owner can never pick a colour that loses the molding. `room` null is the player's own room. */
export function serverColour(colour: string, room: SiteRoom | null): string {
  const { ground, ink } = room ? ROOM_GROUND_INK[room] : playerRoom();
  const start = isHex(colour) ? colour.toLowerCase() : ink;
  let shown = start;
  for (let t = STEP; contrast(shown, ground) < MARK_CONTRAST && t <= 1; t += STEP) shown = mix(start, ink, t);
  return shown;
}

/** What the Room's region carries: the room for app.css's `[data-room-area][data-room]` blocks and the server colour. */
export interface RoomStyle {
  'data-room': string;
  style: { '--srv': string };
}

/** The room and the server colour of `site`; null for a site that keeps the player's room (an unknown theme, or the
 *  plain page), which has no server colour either. */
export function roomStyle(site: Pick<ServerSiteView, 'room' | 'serverColour'>): RoomStyle | null {
  if (!site.room || !site.serverColour) return null;
  return { 'data-room': site.room, style: { '--srv': serverColour(site.serverColour, site.room) } };
}

/** The region's attributes, with "Use my theme everywhere" (`mine`): the player's room stays and only the server's colour,
 *  stepped against that room, comes along. */
export function regionStyle(site: Pick<ServerSiteView, 'room' | 'serverColour'>, mine: boolean): { 'data-room'?: string; style?: CSSProperties } {
  const own = roomStyle(site);
  if (!own) return {};
  if (!mine) return { 'data-room': own['data-room'], style: own.style as CSSProperties };
  return { style: { '--srv': serverColour(site.serverColour!, null) } as CSSProperties };
}

/** The generated landscape for a Room without a banner: the room's own palette, with the server's colour as the lamp
 *  behind the horizon and the first of its rim hues. `room` null is the player's room's palette. */
export function roomPalette(room: SiteRoom | null, srv: string | null, base?: ArtPalette): ArtPalette {
  const palette = room ? PALETTES[room] : (base ?? PALETTES.laminate);
  if (!srv) return palette;
  const [, second, third, fourth] = palette.hues;
  return { ...palette, lamp: mix(palette.lamp, srv, 0.6), hues: [srv, second, third, fourth] };
}
