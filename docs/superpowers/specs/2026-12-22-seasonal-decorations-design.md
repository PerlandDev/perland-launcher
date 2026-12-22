# Seasonal decorations

**Intent.** The launcher looks festive at Christmas and Halloween, on top of whatever theme, transparency and background picture the player chose. Asked for by the owner, who approved the look from recorded prototypes on 2026-12-22.

**Goals**
- Halloween 24 to 31 October, Christmas 20 December to 6 January, by the computer's own date (it gives no advantage, so it needs no trusted clock).
- Works over any theme, with Transparency on or off, and over any background picture.
- Never over words, keys, notices, menus, dialogs or Activity.
- One switch in Personalize, on by default and shown only while a season is on. Settings → Performance → Animations off makes it still.
- Costs nothing while a game is getting ready or running.

**Non-goals.** Other holidays, dates per country, seasonal themes that replace the player's own, sounds.

**Approaches**
1. A decoration layer over the player's theme. **Picked:** it is the only one that keeps the player's choices.
2. Two seasonal themes that take over on those days. Simple, but overrides the player's theme.
3. Only new generated scenery on Home. Hardly seen by players with their own picture.

**How.** One canvas (`ui/src/features/season`): `season.ts` (dates), `stage.ts` (what to keep clear of, how bright the picture is), `sprites.ts` (the pixel art) and `scene.ts` (the drawing). The look is recorded in DESIGN.md, "Seasonal decorations".
