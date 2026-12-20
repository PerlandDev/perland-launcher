# Settings: an index of keys, the updates readout, the account in use first

Date: 2026-12-20. Status: approved by the owner (prototype, screenshots and GIFs reviewed in chat on 2026-12-20).

## Intent

The owner asked for Settings and Instance settings to look good with and without Glass at every window size, found the
Launcher updates card hard to read, and asked for the account put in use to come to the first page of the Profile's
Accounts, under the Perland account.

## Index of keys (Settings and Instance settings)

- `SettingsStack` lays the cards beside an index (`JumpLinks`) instead of under a row of underlined links.
- One key per part: a raised segment key with the part's glyph in a recessed slot and its name, truncated inside the key.
- From 64rem of page the index is a sticky 15rem column 2rem from the cards (up to 78rem together, centred, the title row
  aligned with it); narrower, a row of small keys over the cards.
- The part in view stands pressed (`aria-current="location"`), with no lime lamp: the last part whose start has reached
  6rem under the scroller's top, or the last part at the very end of the page.
- Settings' index calls Launcher updates "Updates" (`settings.groups.updates`); the card keeps its full title.
- Instance settings' save bar is the cards' column's foot (`SettingsStack`'s `footer`), not a band across the index.

## Launcher updates

- The state is a recessed screen in the card: the state's glyph on a raised slot (blue while an update is on its way,
  coral when it failed), the state in words (the live region), "You have version X." under it except when up to date, and
  Restart now and Check now at its end.
- The channel is a smaller row under a seam: its name and hint, and Stable and Beta at their own width.
- What's new stays a raised key under it.

## Accounts

- The account in use is listed first, under the Perland account, so it is always on the first page; the others keep their
  order. Use on a later page moves that account to the top of the first page.

## Copy

`settings.updates.current` ("You have version {{version}}." / "Tienes la versión {{version}}.") and
`settings.groups.updates` ("Updates" / "Actualizaciones"), in all eight languages.

## Tests

`JumpLinks.test.tsx` (keys, glyphs, the part in view), `settingsStack.test.ts` (layout rules; jsdom lays nothing out, and
the layout was checked in a real browser from 960 × 600 to 1920 × 1080 with and without Glass, and in Russian for long
names), `LauncherUpdates.test.tsx` (the readout), `Settings.test.tsx` (the index's names), `AccountsPanel.test.tsx`
(the account in use first).
