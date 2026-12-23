import { motion as motionSchema, theme as themeSchema, uiFont, type CustomRoom, type Motion, type Theme, type UiFont } from '../ipc/schema';

import { customRoom as customRoomSchema } from '../ipc/schema';
import { deriveRoom, isHex, roomOk } from './customRoom';

/** Everything Personalize sets (spec 2026-11-25): the room, the player's own room's two colours, the text font, and
 *  glass. The button colour it offered until 2026-12-21 is gone: settings.json still carries `accent` for older
 *  launchers, but nothing reads it here, so a colour picked then no longer paints the buttons. */
export interface Appearance {
  theme: Theme;
  customRoom: CustomRoom;
  font: UiFont;
  /** Away from Home, the instance's art shows blurred through chrome tinted with the room (`:root[data-glass]`). */
  glass: boolean;
  /** Fine dark lines lie across the art, as on an old screen (`:root[data-scanlines='off']` without them). */
  scanlines: boolean;
  /** How much the launcher moves (Settings → Performance → Animations; `:root[data-motion='reduced']`), whatever the
   *  operating system asks. */
  motion: Motion;
}

/** Every room, in the order Personalize offers them. The first is the default; `custom` is the player's own. */
export const THEMES = themeSchema.options;
/** The rooms written in app.css, which the contrast test holds to the floor. `custom` is mixed at runtime instead. */
export const MADE_THEMES = THEMES.filter((theme) => theme !== 'custom');
export const FONTS = uiFont.options;

export const DEFAULT_APPEARANCE: Appearance = {
  theme: 'laminate',
  customRoom: { background: '#101820', buttons: '#ff6ad5' },
  font: 'hyperlegible',
  glass: false,
  scanlines: true,
  motion: 'full',
};

/** The CSS custom properties the player's own room sets on `<html>`; cleared with every other room. */
const ROOM_PROPERTIES = Object.keys(deriveRoom(DEFAULT_APPEARANCE.customRoom)).map((name) => `--color-${name}`);

/** The look part of the settings, for `applyAppearance`. */
export const lookOf = (settings: Appearance): Appearance => ({
  theme: settings.theme,
  customRoom: settings.customRoom,
  font: settings.font,
  glass: settings.glass,
  scanlines: settings.scanlines,
  motion: settings.motion,
});

/** A copy of the last applied look, read before the first render so a start never flashes the old theme. */
const MIRROR_KEY = 'perland.appearance';

/** Theme the whole page: app.css swaps the tokens on `:root[data-theme]` and the body face on `:root[data-font]`. The player's own room has no block in the
 *  stylesheet: its tokens are mixed here and set on `<html>`, with its two colours in `data-room` so the
 *  landscapes follow. A room that fails a check is remembered but never put on (spec 2026-11-25). */
export function applyAppearance(look: Appearance) {
  const root = document.documentElement;
  const own = look.theme === 'custom' && roomOk(look.customRoom);
  root.dataset.theme = look.theme === 'custom' && !own ? 'laminate' : look.theme;
  root.dataset.font = look.font;
  if (look.glass) root.dataset.glass = '';
  else delete root.dataset.glass;
  if (look.scanlines) delete root.dataset.scanlines;
  else root.dataset.scanlines = 'off';
  if (look.motion === 'reduced') root.dataset.motion = 'reduced';
  else delete root.dataset.motion;
  // An older launcher's button colour (`data-accent`) is never put on.
  delete root.dataset.accent;
  for (const name of ROOM_PROPERTIES) root.style.removeProperty(name);
  if (own) {
    root.dataset.room = `${look.customRoom.background},${look.customRoom.buttons}`;
    for (const [name, value] of Object.entries(deriveRoom(look.customRoom))) root.style.setProperty(`--color-${name}`, value);
  } else {
    delete root.dataset.room;
  }
  writeMirror(look);
}

/** The remembered look, or the defaults. Storage may be missing, blocked or hold anything. */
export function readMirror(): Appearance {
  let stored: unknown;
  try {
    stored = JSON.parse(localStorage.getItem(MIRROR_KEY) ?? 'null');
  } catch {
    return DEFAULT_APPEARANCE;
  }
  const record = typeof stored === 'object' && stored !== null ? (stored as Record<string, unknown>) : {};
  const theme = themeSchema.safeParse(record.theme);
  const font = uiFont.safeParse(record.font);
  const motion = motionSchema.safeParse(record.motion);
  const room = customRoomSchema.safeParse(record.customRoom);
  const picked = room.success ? { background: room.data.background.toLowerCase(), buttons: room.data.buttons.toLowerCase() } : null;
  return {
    theme: theme.success ? theme.data : DEFAULT_APPEARANCE.theme,
    customRoom: picked && isHex(picked.background) && isHex(picked.buttons) ? picked : DEFAULT_APPEARANCE.customRoom,
    font: font.success ? font.data : DEFAULT_APPEARANCE.font,
    glass: record.glass === true,
    scanlines: record.scanlines !== false,
    motion: motion.success ? motion.data : DEFAULT_APPEARANCE.motion,
  };
}

export function writeMirror(look: Appearance) {
  try {
    localStorage.setItem(MIRROR_KEY, JSON.stringify({ theme: look.theme, customRoom: look.customRoom, font: look.font, glass: look.glass, scanlines: look.scanlines, motion: look.motion }));
  } catch {
    // ignore: the mirror only saves a flash on the next start
  }
}

/** Tests: back to an unthemed page with nothing remembered. */
export function resetAppearance() {
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.font;
  delete document.documentElement.dataset.accent;
  delete document.documentElement.dataset.room;
  delete document.documentElement.dataset.glass;
  delete document.documentElement.dataset.scanlines;
  delete document.documentElement.dataset.motion;
  for (const name of ROOM_PROPERTIES) document.documentElement.style.removeProperty(name);
  try {
    localStorage.removeItem(MIRROR_KEY);
  } catch {
    // ignore
  }
}
