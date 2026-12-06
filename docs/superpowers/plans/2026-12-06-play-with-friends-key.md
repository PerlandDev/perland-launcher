# Play with friends key Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A key on Home, beside Mods & packs, that leads players to sharing an instance with friends.

**Architecture:** `useInstanceActions` gains a `friends` action and two dialogs (`InviteFriendsDialog`,
`PlayWithFriendsDialog`) in `features/together/`. Home renders the key. The choice dialog hands off to the existing
`FriendsServerDialog` and `ShareDialog`.

**Tech Stack:** React 19, TypeScript, react-i18next, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-06-play-with-friends-key-design.md`

## Global Constraints

- Every string in `ui/src/i18n/en.json` and `ui/src/i18n/es.json` (neutral Latin American Spanish, tú).
- The key is secondary (`Button size="lg"`, no variant); Play stays the only amber key on Home.
- The ⋯ menu's items do not change.
- Copy as approved: "Play together online" + Free tag, "Get a free server with your mods. Send friends one link: they
  click it and join you, mods and all. Nothing to install by hand."; "Just share the modpack", "Send friends a file
  that sets up the same mods in their launcher. Good if you already have a server, or they want to play on their own."

## Review Focus

- Signed out: the choice dialog opens, Play together online is disabled with "Sign in to Perland first.", the
  modpack row is picked.
- The game running: Continue is disabled with "Stop the game first."; Invite friends still works.
- A dead invite link (`server.gone`): no Invite friends key.
- A vanilla server: the invite sentence says the same Minecraft version, not mods.
- Continue opens the existing dialog, and Cancel there does not reopen the choice.

---

### Task 1: Dialogs and the `friends` action

**Files:**
- Create: `ui/src/features/together/InviteFriendsDialog.tsx`, `ui/src/features/together/PlayWithFriendsDialog.tsx`
- Modify: `ui/src/features/home/InstanceMenu.tsx`, `ui/src/i18n/en.json`, `ui/src/i18n/es.json`
- Test: `ui/src/features/together/together.test.tsx`

**Interfaces:**
- Produces: `InstanceActions.friends: { kind: 'invite' | 'play'; label: string; onSelect: () => void } | null`
- `InviteFriendsDialog({ instance, onClose })`; `PlayWithFriendsDialog({ instance, online, onPick, onClose })` where
  `online: { ok: true } | { ok: false; reason: 'signedOut' | 'hasServer' | 'unavailable' | 'checking' }` and
  `onPick(choice: 'online' | 'file')`.

- [ ] Tests (render `<Home>` and press the key by name): server instance opens "Invite friends to Survival" showing
  `https://play.example.com/AAAA…` and Copy copies it; whitelisted shows "Only players you add can join."; signed in
  with `free: 'none'` → choice → Continue → "Play Asalith Fields with friends" with "Create"; "Just share the modpack"
  → Continue → "Share Asalith Fields"; signed out shows the reason and Play together online disabled; running disables
  Continue with "Stop the game first."; Spanish label "Jugar con amigos".
- [ ] Run, see them fail. Implement. Run `pnpm --filter ui test -- together`, pass. Commit.

### Task 2: The key on Home

**Files:** Modify `ui/src/features/home/Home.tsx`; Test `ui/src/features/home/Home.test.tsx`

- [ ] Tests: key "Invite friends" on `survival` with server online; no key with `server: 'gone'`; "Play with friends"
  on `creative-flat`; order Mods & packs, friends key, More options.
- [ ] Implement: `actions.friends` as `Button size="lg"` with `<Users />`, label `sr-only` in the band just above the
  side-by-side floor (`@min-[55rem]:@max-[72rem]` without the icon plate, `@min-[64rem]:@max-[80rem]` with it),
  `title` set. Run tests, commit.

### Task 3: Records

- [ ] DESIGN.md entry under Components; release note `release-notes/play-with-friends-key.json` (`kind: new`).
- [ ] `pnpm --filter ui build`, `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test`. Commit.
