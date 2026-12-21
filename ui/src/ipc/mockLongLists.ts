import type { ContentFile, LocalMod, PackContents } from './schema';

/** `?longLists`: lists too long to see at a glance, as a big modpack has, so the Mods & packs filter shows. None of these
 *  names is in the other fixtures, so a search finds the same rows whichever list it runs on. */
export const LONG_MOD_NAMES = [
  'Accessories',
  'Advancement Plaques',
  'Architectury',
  'Athena',
  'BadOptimizations',
  'Beautify',
  'Cloth Config',
  'Collective',
  'Comforts',
  'Controlling',
  'Cristel Lib',
  'Dynamic Lights',
  'EMI',
  'Entity Culling',
  'FerriteCore',
  'Forge Config API Port',
  'ImmediatelyFast',
  'Krypton',
  'Lithium',
  'ModernFix',
  'Mod Menu',
  'More Culling',
  'Noisium',
  'Puzzles Lib',
  'Resourceful Lib',
  'Searchables',
  'Supplementaries',
  "Traveler's Backpack",
  'YetAnotherConfigLib',
  'Ñandú Lib',
];

export const LONG_RESOURCE_PACKS = [
  'Better Leaves',
  'Bray Lofi',
  'Default Dark Mode',
  'Fancy Crops',
  'Fast Better Grass',
  'Fresh Animations',
  'Low On Fire',
  'Motschen Bedrock',
  'Simple Grass Flowers',
  'Stay True',
  'Visible Ores',
  'Wavey Capes',
  'Xali Enchanted Books',
  'Clear Glass',
];

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9ñ]+/g, '-').replace(/^-|-$/g, '');

/** A pack's own mods: every long-list name, after the pack's fixture mods. */
export const withLongPack = (contents: PackContents): PackContents => ({
  ...contents,
  managed: [...contents.managed, ...LONG_MOD_NAMES.map((name) => ({ path: `mods/${slug(name)}.jar`, name, optional: null }))].sort((a, b) =>
    a.name.localeCompare(b.name),
  ),
});

/** The player's own jars: a dozen of the names, as files in `mods/`. */
export const longLocalMods = (): LocalMod[] =>
  LONG_MOD_NAMES.slice(0, 12).map((name, i) => ({ fileName: `${slug(name)}-1.${i}.0.jar`, enabled: true, size: 400_000 + i * 37_000 }));

export const longResourcePacks = (): ContentFile[] =>
  LONG_RESOURCE_PACKS.map((name, i) => ({ fileName: `${name}.zip`, size: 800_000 + i * 120_000, folder: false, managed: false }));
