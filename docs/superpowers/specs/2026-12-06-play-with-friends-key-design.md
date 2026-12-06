# Play with friends, on Home

## Why

Players don't find out that an instance, mods included, can be shared to play together. Every way to do it (Copy
invite link, Play this with friends…, Share…) sits in the ⋯ menu. Home's action row shows Mods & packs, ⋯ and Play,
and nothing about friends.

## Goals

- One key on Home, beside Mods & packs, that says friends are possible: **Invite friends** on a server instance,
  **Play with friends** on any other instance.
- Words a Minecraft player already uses: link, mods, modpack, server, join. Not engine words (invite token, pack upload,
  .mrpack).

## Non-goals

- No new server or sharing behaviour: the key leads to what exists (the invite link, `FriendsServerDialog`,
  `ShareDialog`).
- The ⋯ menu keeps its items as they are, as it keeps Change image and Instance settings.

## Anti-goals

- A second lit key on Home. The new key is secondary (raised); Play stays the one amber key.
- An option that looks available and then fails: what cannot be done is said in the dialog, before Continue.

## Approaches

1. **One adaptive key opening a short dialog (picked).** Server instance: a dialog with the invite link to copy.
   Other instance: a choice dialog, Play together online or Just share the modpack, which then opens the existing
   dialog. The player sees one obvious door; the two existing flows stay as built.
2. Two keys (Share and Play with friends) on the row. The row already holds three keys and the name competes for its
   width; two more would squeeze it, and the player has to learn the difference between them before clicking.
3. A plate under the version line ("Play this with friends →"). Quieter, but plates on Home carry state (status,
   address, news), not actions.

The owner approved approach 1 from the mockups (canvas "Play with friends on Home — mockups", 2026-12-06), with the copy
rewritten for players.

## Design

**The key.** `Button size="lg"` with the Users glyph, between Mods & packs and ⋯.
- `isServer(instance)` with an invite and a link that still works (`!gone`): "Invite friends". A dead link has its own
  plate, so no key then.
- Any other instance: "Play with friends".
- Just above the side-by-side floor the label goes `sr-only` (icon only, title and accessible name kept), the way the
  mod count's tag gives way, so the name keeps its size.

**Invite friends dialog** (`InviteFriendsDialog`). Title "Invite friends to {name}". One sentence: friends open the
link, the launcher gets them the same mods (or the same Minecraft version, on a vanilla server) and joins them to this
server. Then the invite link in a `CopyRow`. "Only players you add can join." when the server is whitelisted. One
`ink-dim` line for friends on another launcher: the link's page shows the address. Close is the only key. Works while
the game runs.

**Play with friends dialog** (`PlayWithFriendsDialog`). Title "Play {name} with friends", "How do you want to play?",
then two `seg seg-row` radio rows (the Apply dialog's pattern: lime lamp, no amber):
- **Play together online**: "Get a server with your mods. Send friends one link: they click it and join you, mods and
  all. Nothing to install by hand." A flat Free tag shows only while the player can still make a free server: a team's
  server is the other online way, and it isn't free (the next dialog asks Where). Offered when the menu's Play this with
  friends… would be (`friendsLimits` or creatable teams). Otherwise it is disabled and its second line says why, most
  telling first (`onlineOffer`): this instance already plays on a server; checking your Perland account; sign in to
  Perland first; you already have a free server; Perland can't make a server for this one right now. When it can't be
  picked as the dialog opens, Just share the modpack is picked and stays picked if the answer changes later.
- **Just share the modpack**: "Send friends a file that sets up the same mods in their launcher. Good if you already have
  a server, or they want to play on their own."

Cancel and the lit Continue. While the game runs Continue is off with "Stop the game first." beside it, as both flows
need the instance idle. Continue closes this dialog and opens `FriendsServerDialog` (with the limits and teams it was
opened with) or `ShareDialog`.

**Where the code lives.** `useInstanceActions` already holds every action's rules and dialogs; it gains a `friends`
action (label, kind, `onSelect`) and the two dialogs. Home renders the key from it.

## Left to the builder

Exact class names, test names, the release note's wording within the rules of the `release-notes` skill, and the
DESIGN.md entry.

## Addendum: the first-time hint (2026-12-06, after release 2026.12.1)

The team compared seven placements (canvas "Play with friends — placement options") and kept the key where it
shipped, adding option 6's one-time hint. The first time Home shows the friends key, a panel stands over it, centred,
with a notch pointing at it: "New: play with friends", one line (play: "Get a server with your mods, or share the
modpack. Friends get the same mods."; invite: "Send friends one link: they get the same mods and join this server."),
Not now (ghost) and Show me (raised, opens the key's dialog). Either answer, or using the key, puts it away for good:
`perland.friendsHintSeen` in localStorage, the pattern of Personalize's lamp (storage that can't be read means seen).
Not shown while the game runs. It takes no focus; it is a labelled group read before the key.
