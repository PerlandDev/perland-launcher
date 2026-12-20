# New instance: one cabinet

Date: 2026-12-20. Status: approved by the owner (prototype and GIFs reviewed in chat on 2026-12-20).

## Intent

New instance looked like loose blocks: four source keys two by two over a separate card, in a 51rem column that left
large windows empty and, with Glass, floated five bricks over the blur. At 960 × 600 Create sat below the window's edge.
The owner asked for a screen that looks good with and without Glass and fits every window size.

## Design

- **One card.** The sources and the form share one settings card, split by a 1px `line` seam, in the wide frame up to
  74rem (the title row 79rem with its gutters). Glass tints and rings it as one card.
- **Source keys.** Each source is a segment key with its glyph in a recessed `ground` slot (2.5rem, `ink-dim`; `ink`
  once chosen) and the lime lamp in the key's corner.
- **Narrow** (page under 56rem): the four keys across the card's top, slot over name, names only.
- **Wide** (page 56rem or more): a sticky 24rem column at the card's left, slot beside name, with one `ink-dim` line
  saying what the source does. The line is the radio's description (`aria-describedby`), so the key keeps its name.
- **Short windows** (under 760px tall): the slot sits beside the name at every width and the gaps tighten, so Create
  shows at 960 × 600.
- **Pick a version:** the name and the Minecraft version share the first row; the loader and the closing row span it.

Rejected: a preview of the new instance (its landscape, icon and name) over the form. The owner found it unnecessary,
and its landscape could not match the instance's without the core pinning the art seed at creation.

## Copy

| Source | en | es |
|---|---|---|
| Pick a version | Vanilla, or with a mod loader. | Vanilla, o con un loader de mods. |
| Paste a pack link | From Modrinth, a server or a pack.toml. | De Modrinth, de un servidor o un pack.toml. |
| Import a .mrpack file | A modpack you already downloaded. | Un modpack que ya descargaste. |
| From another launcher | Copy an instance from another launcher. | Copia una instancia de otro launcher. |

The other six languages carry the same lines (`newInstance.*Hint`).

## Tests

`NewInstance.test.tsx` checks each source's name and description; `newInstanceCss.test.ts` pins the layout rules
(jsdom lays nothing out; the layout was checked in a real browser from 960 × 600 to 1920 × 1080, with and without Glass).
