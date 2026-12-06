# Notification bell Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A bell in the title bar that lists a ready launcher update, server news and newly earned medals, and the removal of the Medals and achievements tab.

**Architecture:** Everything is derived in the UI from queries that already exist (`useUpdate`, `serverNews` per instance invite, `useMedals`). Pure rules in `bellRules.ts` turn them into rows; a small localStorage store remembers when the bell was last opened; `NotificationBell` draws the key and the panel. No Rust or IPC change.

**Tech Stack:** React 19, TanStack Query, i18next, Vitest + Testing Library, pixelarticons.

**Spec:** `docs/superpowers/specs/2026-12-06-notification-bell-design.md`

## Global Constraints

- The bell sits after the account button and before the brush (`BrushKey`); never in the `minimal` bar.
- The dot is the blue `tb-new` lamp, lit while something in the panel is newer than the bell's marker; no number on the key.
- Window: the last 14 days (`BELL_WINDOW_MS = 14 * 24 * 60 * 60 * 1000`).
- Marker key `perland.bellSeen` in localStorage, JSON `{ at: number, update: string | null }`; first read with nothing stored stores now.
- News reads share `qk.news(invite)` with Home, 5-minute `staleTime` and `refetchInterval`, `retry: false`.
- Every string in `ui/src/i18n/en.json` and `es.json` (neutral Latin American Spanish, informal "tú").
- UI styling goes through the `/impeccable` skill; visual direction `.impeccable/surfaces/ui-src-app-tsx.md`, design system `DESIGN.md`.
- A release note `release-notes/notification-bell.json` (`kind: "new"`).
- Before committing: `pnpm --filter ui build`, `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test` (no Rust changes, so cargo checks only if a Rust file changes).

## Review Focus

- A news or medal time that doesn't parse, or is in the future by a wrong clock: the row is skipped (no time) or still listed, never a crash or a dot that can't go out. Test in Task 2.
- Two instances made from the same invite: one news row, not two. Test in Task 2.
- localStorage blocked: the bell still works for the session, and the dot goes out when opened. Test in Task 3.
- An update ready while a game or install runs: Restart now off, reason in visible text. Test in Task 5.
- News off, offline or a failed read for a server: that server is absent; the bell still opens. Test in Task 5.

---

### Task 1: Take Medals and achievements out of the places

**Files:**
- Modify: `ui/src/features/titlebar/Places.tsx`
- Test: `ui/src/features/titlebar/Places.test.tsx`, `ui/src/features/titlebar/TitleBar.test.tsx`

- [ ] **Step 1:** Update the tests first: the places are `['Skins', 'Servers', 'Mods & more']`; drop the clicks on 'Medals and achievements' (TitleBar.test lines ~58-82 and Places.test line ~26), and add `it('leaves Medals and achievements to the Profile and Quick jump', …)` asserting no place button named 'Medals and achievements' and that navigating to `{ name: 'achievements' }` marks no place `aria-current`.
- [ ] **Step 2:** Run `pnpm --filter ui exec vitest run src/features/titlebar` → FAIL (four places).
- [ ] **Step 3:** Remove the `achievements` place and its `placeOf` case; drop the `Trophy` import; update the doc comment. `titlebar.achievements` stays in the dictionaries (Profile and Quick jump use it).
- [ ] **Step 4:** Run the same command → PASS.
- [ ] **Step 5:** Commit `Title bar: leave Medals and achievements to the Profile`.

### Task 2: The bell's rules

**Files:**
- Create: `ui/src/features/notifications/bellRules.ts`, `ui/src/features/notifications/bellRules.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const BELL_WINDOW_MS: number;
  export interface NewsSource { invite: string; name: string; page: ServerNews | null }
  export type BellItem =
    | { kind: 'update'; version: string }
    | { kind: 'news'; invite: string; name: string; post: NewsPostView; more: number; unread: boolean; at: number }
    | { kind: 'medal'; medal: MedalView; at: number };
  export function bellItems(input: { update: UpdateState | undefined; news: NewsSource[]; medals: MedalView[]; now: Date }): BellItem[];
  export function hasNew(items: BellItem[], seen: { at: number; update: string | null }): boolean;
  ```

- [ ] **Step 1: Write the tests** (`now = new Date('2026-12-06T12:00:00Z')`):
  - `pins a ready update first`: update `{state:'ready', version:'1.2.0'}` plus a news and a medal → `items[0]` is `{kind:'update', version:'1.2.0'}`; any other update state gives no update row.
  - `lists news and medals newest first within 14 days`: a medal earned 1 day ago, a news post 3 days ago, a medal 20 days ago → kinds `['medal','news']`.
  - `one row per server with the line's post and the count of the rest`: a page with 3 posts in the window → one row, `post` = `latestLine(posts, now)`, `more: 2`, `at` = newest `createdAt` in ms.
  - `marks news unread as the line does`: `unread` equals `isNew(posts, page.seen, now)`.
  - `dedupes servers by invite`: two sources with the same invite → one row (first name kept).
  - `skips what it can't read`: `page: null`, a post with `createdAt: 'nope'`, a medal with `earnedAt: null` or unreadable → no row, no throw.
  - `hasNew`: true for an update whose version ≠ `seen.update`; false once equal; true for a row with `at > seen.at`, false for `at <= seen.at`.
- [ ] **Step 2:** `pnpm --filter ui exec vitest run src/features/notifications/bellRules.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement with `parseNewsTime`, `latestLine`, `isNew` from `../news/newsRules`; medal time via `Date.parse`. Window test is `now - at <= BELL_WINDOW_MS` (a future time is kept).
- [ ] **Step 4:** Run → PASS. Commit `Notifications: the bell's rules`.

### Task 3: The bell's marker

**Files:**
- Create: `ui/src/state/bellSeen.ts`, `ui/src/state/bellSeen.test.ts`

**Interfaces:**
- Produces: `useBellSeen(): { at: number; update: string | null }`, `markBellSeen(now: number, update: string | null): void`, `resetBellSeen(): void` (tests), following `personalizeSeen.ts`'s `useSyncExternalStore` pattern with a session copy.

- [ ] **Step 1: Tests:** first read with an empty storage stores and returns `{at: <now>, update: null}` (fake timers); `markBellSeen(5, '1.2.0')` is read back by a fresh snapshot after `resetBellSeen` clears the session copy only; with `localStorage.getItem`/`setItem` throwing, the first read returns now and `markBellSeen` still changes what the hook returns; a stored value that isn't the JSON shape is treated as missing.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. Commit `Notifications: remember when the bell was opened`.

### Task 4: The feed

**Files:**
- Modify: `ui/src/state/queries.ts` (extract `serverNewsQuery(invite: string)` returning the options `useServerNews` uses; `useServerNews` spreads it)
- Create: `ui/src/features/notifications/useBellFeed.ts`
- Test: `ui/src/features/notifications/useBellFeed.test.tsx`

**Interfaces:**
- Consumes: `bellItems`, `NewsSource` (Task 2).
- Produces: `useBellFeed(): BellItem[]` — `useQueries` over the instances whose `source.kind === 'perland'` (invite deduped), names from `instance.name`; `useUpdate().data`; `useMedals().data?.medals ?? []`; `now` taken once per render.

- [ ] **Step 1: Test** with `renderApp` and `server: 'online'`: a probe component rendering the kinds shows a `news` row for the seeded server; with `update: {state:'ready', version:'0.2.0-beta.2'}` the first kind is `update`; a `server_news` call is made with the seeded invite (`sent(calls, 'server_news')`).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement (existing `useServerNews` tests must stay green). **Step 4:** Run `src/features/notifications src/features/news` → PASS. Commit `Notifications: gather the bell's feed`.

### Task 5: The bell key and panel

**Files:**
- Create: `ui/src/features/notifications/NotificationBell.tsx`, `NotificationBell.test.tsx`, `ui/src/features/notifications/RestartNow.tsx` (the Restart now key and its busy line, moved out of `UpdateNote.tsx`)
- Modify: `ui/src/features/titlebar/TitleBar.tsx` (render `<NotificationBell />` between the account and `<BrushKey />`), `ui/src/ui/Icon.ts` (export the pixelarticons bell; check the package for `Notification` or `Bell`), `ui/src/styles/app.css` (panel), `ui/src/i18n/en.json`, `es.json`
- Test: `ui/src/features/titlebar/TitleBar.test.tsx` (order: account, Notifications, Personalize, Settings)

**Interfaces:**
- Consumes: `useBellFeed`, `hasNew`, `useBellSeen`, `markBellSeen`, `NewsDialog`, `navigate`, `stateLine`/`tierName` from `medals/words`.

**Words (en):** `notifications.open` "Notifications", `notifications.openNew` "Notifications, new", `notifications.title` "Notifications", `notifications.empty` "Nothing new", `notifications.update` "Perland Launcher {{version}} is ready", `notifications.updateHint` "Installs when you close", `notifications.updateBusy` "Wait for games and installs to finish", `notifications.newsMore_one`/`_other` "and {{count}} more", `notifications.medal` "You earned {{medal}} · {{tier}}". Medal name from `medals.<id>.name`. Spanish in `es.json`.

- [ ] **Step 1: Tests** (`renderApp(<TitleBar />, …)`, `resetBellSeen` in `afterEach`, marker preset to the past through `markBellSeen(0, null)` before render):
  - `lights the bell while something is new and puts it out when opened`: with a ready update, the key is named 'Notifications, new'; after clicking it, it is 'Notifications' and a dialog/region named 'Notifications' shows "Perland Launcher 0.2.0-beta.2 is ready".
  - `restarts once from the bell` (double click → one `update_restart`), and `disables Restart now while a game runs` with the reason visible (moved from `UpdateNote.test.tsx`).
  - `opens a server's news from its row` (`server: 'online'`): clicking the news row opens the news dialog for that server.
  - `opens the medals from a medal row`: `routeSnapshot()` is `{ name: 'achievements' }` and the panel closes.
  - `closes on Escape and gives focus back to the bell`.
  - `says Nothing new when there is nothing` (default options, no news, marker now).
  - `leaves out a server whose news can't be read` (`server: 'news-off'`): the panel opens without a news row.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Key: `tb-btn` with the bell glyph and `tb-new` lamp like `BrushKey`, `aria-expanded`, `aria-controls`. Panel: portal, positioned under the key right-aligned (reuse `Menu.tsx`'s anchor math or a fixed position from `getBoundingClientRect`), `role="dialog"` named by its title, focus to the first row on open, Escape / outside click / choosing a row closes and refocuses the key. Opening calls `markBellSeen(Date.now(), readyVersion)`. News row mounts `NewsDialog` (the dialog stays mounted after first open, as `NewsLine` does). Design and styling through `/impeccable`.
- [ ] **Step 4:** Run `src/features/notifications src/features/titlebar` → PASS. Commit `Notifications: the bell in the title bar`.

### Task 6: The update leaves the Activity bar

**Files:**
- Modify: `ui/src/features/activity/ActivityDrawer.tsx` (drop `<UpdateNote />`), `ui/src/styles/app.css` (drop `.update-note` rules if unused)
- Delete: `ui/src/features/activity/UpdateNote.tsx`, `UpdateNote.test.tsx` (tests moved in Task 5)
- Modify: `ui/src/i18n/en.json`, `es.json` (drop `activity.updateReady*`, `activity.restart` if nothing else reads them)

- [ ] **Step 1:** Add to `ActivityDrawer.test.tsx`: `it('leaves the ready update to the bell', …)` → with a ready update, no 'Restart now' in the drawer.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Remove. **Step 4:** `pnpm -r test`, `pnpm -r typecheck`, `pnpm -r lint` → PASS. Commit `Activity: the ready update moves to the bell`.

### Task 7: Release note and checks

- [ ] **Step 1:** Write `release-notes/notification-bell.json` with the `release-notes` skill (`kind: "new"`, en and es: the bell gathers updates, server news and medals; Medals and achievements opens from your profile).
- [ ] **Step 2:** Run `pnpm --filter ui build`, `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test` → all pass (the release-notes test included).
- [ ] **Step 3:** Commit, push, update the PR body (release note named, screenshots of the bell lit, open, empty and with a disabled Restart now, from `pnpm --filter ui dev:mock`).
