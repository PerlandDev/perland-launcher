# Ask Before Sharing Anonymous Data: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Anonymous error reports and usage counts become opt-in. A three-value setting (`ask` / `share` / `dontShare`) records the player's answer. New players answer on the first run, and existing players answer once on Home.

**Architecture:** `launcher-core::settings` gains `DataSharing` and the migration from the old boolean. `SettingsStore` applies the migration at load and writes the legacy key at save. `launcher-app::telemetry` collects only on `Share`, and all of the "notice shown" machinery is deleted. A Yes during a run starts collecting at once, through a once-per-run `take_start`. The UI adds one shared consent body (`DataSharingChoice`), a first-run step, and a Home dialog that `WhatsNewOnLaunch` opens before What's new.

**Tech Stack:** Rust (serde, tokio, wiremock), Tauri 2, React + TypeScript, zod, Vitest + Testing Library, i18next.

**Spec:** `docs/superpowers/specs/2026-11-28-telemetry-consent-design.md`

## Global Constraints

- Setting key `anonymousData`, values exactly `"ask" | "share" | "dontShare"`. Default `ask`. Unknown value reads as `ask`.
- Legacy key `shareAnonymousData` is always written, `true` only for `share`. It is read only when `anonymousData` is absent: `false` → `dontShare`, `true` or missing → `ask`.
- Nothing is recorded or sent unless the answer is `share` and the build's `Mode` is not `Off`.
- The two buttons have the same `Button` variant and size, Share first. Neither is pre-selected.
- Every UI string goes in both `ui/src/i18n/en.json` and `es.json`, using the exact copy from the spec's "Copy" section (neutral Latin American Spanish, "tú").
- Never hand-edit `ui/src/ipc/contract/*.json`. Regenerate with `UPDATE_CONTRACT=1 cargo test -p launcher-app --test contract`.
- UI styling goes through the `/impeccable` skill, against `DESIGN.md` and `.impeccable/surfaces/ui-src-app-tsx.md`.
- Before each commit, run the checks for what the task touched. Before the last commit, run all of them: `pnpm --filter ui build`, `cargo fmt --all`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`, `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test`.
- Never run fuzzing, stress or load tests locally.

## Review Focus

1. **A first-run "Share" followed by Finish.** `finish()` and `browse()` spread `settings.data`. If that copy were stale, the final save would quietly put the answer back to `ask`. Expected: the last `settings_set` still has `anonymousData: 'share'`. (Task 3 test.)
2. **Saving the answer fails** (disk error), in the first run or in the Home dialog. Expected: the step or dialog stays open with the error shown, the answer is still `ask`, and nothing is shared. (Task 3 and Task 4 tests.)
3. **Double click on Share.** Expected: exactly one `settings_set`. (Task 3 and Task 4 tests.)
4. **Fresh install with no settings file.** Starting must not create `settings.json` or `telemetry.json` just to migrate. (Task 1 and Task 2 tests.)
5. **Yes, then No in the same run before the background start has finished.** Expected: no ping and no error batch reaches the Engine after the No. The existing `is_on()` check before sending covers this; pin it with a test. (Task 2 test.)

---

### Task 1: The three-value setting and its migration

**Files:**
- Modify: `crates/launcher-core/src/settings.rs` (the `Settings` struct, `Default`, `SettingsStore::load` / `save`, and the tests; replace `sharing_anonymous_data_follows_the_one_default_and_round_trips`)
- Modify: `crates/launcher-core/src/telemetry/mod.rs` (remove `SHARE_BY_DEFAULT`)
- Modify: `crates/launcher-app/src/app.rs:439,444,485` (minimal: `settings.anonymous_data.shares()` where `share_anonymous_data` was read; leave the notice calls for Task 2)
- Modify: `crates/launcher-app/tests/contract.rs` (the `"settings"` fixture sets `anonymous_data: DataSharing::DontShare`)
- Regenerate: `ui/src/ipc/contract/settings.json`
- Modify: `ui/src/ipc/schema.ts` (`dataSharing` enum; `settings.anonymousData` replaces `shareAnonymousData`)
- Modify: `ui/src/ipc/mock.ts` (option `dataSharing?: DataSharing`, default `'share'`)
- Modify: `ui/src/features/settings/Settings.tsx:179-183` and `Settings.test.tsx:214-225`

**Interfaces:**
- Produces (Rust, `launcher_core::settings`):
  - `#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)] #[serde(rename_all = "camelCase")] pub enum DataSharing { Share, DontShare, #[default] #[serde(other)] Ask }`. `serde(other)` must be the last variant, as the file's other enums note.
  - `impl DataSharing { pub fn shares(self) -> bool }`, true only for `Share`.
  - `Settings.anonymous_data: DataSharing` (replaces `share_anonymous_data`).
  - `SettingsStore::load(&self) -> (Settings, Option<LauncherError>)`, same signature, applies the legacy rule.
  - `SettingsStore::save(&self, &Settings) -> Result<()>`, same signature, also writes `shareAnonymousData`.
  - `SettingsStore::migrate(&self) -> Result<bool>`, new. If the file exists, parses, and has no `anonymousData`, it saves the loaded settings (now carrying both keys) and returns `true`. A missing file, or one that won't parse, is left alone and returns `Ok(false)`.
- Produces (TS, `ui/src/ipc/schema.ts`): `export const dataSharing = z.enum(['ask', 'share', 'dontShare'])`, `export type DataSharing = z.infer<typeof dataSharing>`, and `settings.anonymousData: dataSharing`.
- Produces (mock): `createMockBackend({ dataSharing })`, default `'share'`, so existing mock flows open no consent dialog.

How: apply the legacy rule in the store, not in serde. `load` parses the bytes once as `serde_json::Value`, deserializes `Settings` from it, then sets `anonymous_data` from `shareAnonymousData` when `anonymousData` is absent. `save` serializes to a `Value` and inserts `"shareAnonymousData": settings.anonymous_data.shares()`. The `Settings` type, and therefore the IPC contract, never carries the legacy key.

- [ ] **Step 1: Write the failing tests** in `settings.rs`'s test module:
  - `data_sharing_defaults_to_ask_and_round_trips`: `Settings::default().anonymous_data == DataSharing::Ask`. For each of `Ask`, `Share`, `DontShare`: save, then the raw file contains `"anonymousData": "ask"|"share"|"dontShare"` and `"shareAnonymousData": false|true|false`, and `load` returns the same settings with no warning.
  - `an_older_file_migrates_by_the_legacy_switch`: the table `{"shareAnonymousData": true}` → `Ask`, `{"shareAnonymousData": false}` → `DontShare`, `{"firstRunDone": true}` → `Ask`, and `{"anonymousData": "share", "shareAnonymousData": false}` → `Share` (the new key wins). An unknown value, `{"anonymousData": "maybe"}`, gives `Ask` with no warning.
  - `damaged_settings_ask_again`: the bytes `{not json` give `Ask` plus the `SettingsDamaged` warning.
  - `migrate_writes_an_older_file_once_and_never_a_missing_or_damaged_one`: `{"shareAnonymousData": true, "firstRunDone": true}` → `migrate()` is `Ok(true)`, and the raw file now has `"anonymousData": "ask"`, `"shareAnonymousData": false` and `"firstRunDone": true`. A second `migrate()` is `Ok(false)`. On a missing file, `migrate()` is `Ok(false)` and the file still doesn't exist. On a damaged file, `migrate()` is `Ok(false)` and the bytes are unchanged.
  - `an_older_launcher_round_trip_never_shares`: save `Ask`, then rewrite the file keeping only `shareAnonymousData` (what an older launcher writes back); it loads as `DontShare`. Save `Share`, do the same; it loads as `Ask`.
- [ ] **Step 2: Run them to see them fail.** `cargo test -p launcher-core settings::` → compile error (`DataSharing` not found).
- [ ] **Step 3: Implement** `DataSharing`, the field, `load` / `save` / `migrate` as above. Remove `SHARE_BY_DEFAULT` and its doc line in `telemetry/mod.rs`. Delete `sharing_anonymous_data_follows_the_one_default_and_round_trips`.
- [ ] **Step 4: Run them to see them pass.** `cargo test -p launcher-core settings::` → PASS.
- [ ] **Step 5: Make launcher-app compile.** Replace each read of `share_anonymous_data` in `app.rs` with `anonymous_data.shares()`, and set `anonymous_data` in tests that built `Settings { share_anonymous_data: … }` (`grep -rn share_anonymous_data crates src-tauri`). Then run `cargo build --workspace` → OK.
- [ ] **Step 6: Regenerate the contract.** Set the fixture in `contract.rs`, then run `UPDATE_CONTRACT=1 cargo test -p launcher-app --test contract` and then `cargo test -p launcher-app --test contract` → PASS. `ui/src/ipc/contract/settings.json` now has `anonymousData` and no `shareAnonymousData`.
- [ ] **Step 7: Write the failing UI test.** Replace `shares anonymous data by default, and the switch turns it off` in `Settings.test.tsx` with `the privacy switch records share or don't share, and shows ask as off`. Render with `dataSharing: 'ask'`: the switch is not checked. Click it: the last `settings_set` has `settings: { anonymousData: 'share' }` and the switch is checked. Click again: `anonymousData: 'dontShare'`, not checked.
- [ ] **Step 8: Run it to see it fail.** `pnpm --filter ui test Settings` → FAIL.
- [ ] **Step 9: Implement** the schema, the mock option and the toggle: `checked={data.anonymousData === 'share'}`, `onChange={(on) => edit({ anonymousData: on ? 'share' : 'dontShare' })}`.
- [ ] **Step 10: Check.** `pnpm --filter ui test`, `pnpm -r typecheck`, `cargo test --workspace` → PASS.
- [ ] **Step 11: Commit** with the message "Record the anonymous data answer as ask, share or don't share".

### Task 2: Collect only on Share; delete the notice

**Files:**
- Modify: `crates/launcher-core/src/telemetry/state.rs`: remove `notice_shown` (the field, getter and load), `note_notice` and `forget_notice`, and their tests. An old `noticeShown` in the file is ignored and isn't written back.
- Modify: `crates/launcher-app/src/telemetry.rs`: remove `armed`, `begun`, `arm_from_disk`, `notice_due`, `notice_shown` and `distrust`; add `take_start`; rewrite the notice tests (below).
- Modify: `crates/launcher-app/src/app.rs`: `settings_set`, `telemetry_begin`, `telemetry_start`; remove `telemetry_notice_due` / `telemetry_notice_shown`; rewrite the tests at about lines 1187-1380 (`finish_first_run_and_restart` and the five sharing tests).
- Modify: `src-tauri/src/commands.rs`: remove the two notice commands; `settings_set` spawns `telemetry_start`.
- Modify: `src-tauri/src/main.rs:282-283` (unregister the two notice commands).
- Modify: `ui/src/ipc/commands.ts:106-108`, `ui/src/ipc/mock.ts` (remove `telemetryNoticeDue` and its handlers).
- Modify: `ui/src/features/whats-new/WhatsNewOnLaunch.tsx`: remove the `telemetryNoticeDue` / `telemetryNoticeShown` / `withNote` path, so `show(result.groups, result.groups.length > 0)` runs directly.
- Modify: `ui/src/features/whats-new/whatsNewRules.ts`: remove `withNote`, `PRIVACY_NOTE`, and `showsNote` if nothing else uses it. Task 4 adds `RETIRED_ON_LAUNCH` in their place.
- Modify: `ui/src/features/whats-new/WhatsNewOnLaunch.test.tsx`: delete the four notice tests (lines 105-180), and `whatsNewRules.test.ts`'s `withNote` tests.

**Interfaces:**
- Consumes: `DataSharing::shares()` and `SettingsStore::migrate()` (Task 1).
- Produces (`launcher_app::telemetry::Telemetry`):
  - `is_on(&self) -> bool` = `mode != Mode::Off && sharing`. Nothing else.
  - `set_sharing(&self, share: bool)`, unchanged signature and off-behaviour: deletes collected reports and counters when the file exists.
  - `take_start(&self) -> bool`, new. Returns `true` at most once per run, and only while `is_on()`. A call while off doesn't use up the run's one start.
  - `#[cfg(test)] restart(&self)` now resets what `take_start` uses.
- Produces (`AppCore`):
  - `telemetry_begin(&self)`: loads settings; if there's no damage warning, calls `store.migrate()` (failure only logged at debug); then `set_sharing(settings.anonymous_data.shares())`, whether or not the file was damaged (damaged means defaults, which means `Ask`); then sets the locale as now.
  - `telemetry_start(&self)`: returns at once unless `telemetry.take_start()`; otherwise learns names and runs `telemetry.start(signed_in, channel)` as now.
  - `settings_set(&self, Settings) -> Result<Settings>`: calls `set_sharing(settings.anonymous_data.shares())`; the notice logic is deleted.
- Produces (src-tauri `settings_set`): after a successful save, `let core = core.inner().clone(); tauri::async_runtime::spawn(async move { core.telemetry_start().await });`. It's a no-op unless this save just gave the run its first Yes.

- [ ] **Step 1: Write the failing tests** in `telemetry.rs`. Change the `started` helper to `set_sharing(share)` plus `names_ready()`, with no arming.
  - `nothing_is_collected_without_a_yes`: `started(…, false)`, then `use_everything` sends no requests and writes no file.
  - `a_yes_collects_at_once_and_starts_once_per_run`: `with_mode(Engine)`, then `set_sharing(true)`; `take_start()` is true, a second call is false; `use_everything` sends one ping with `firstEver: true`, and errors are sent. After `restart()`, `take_start()` is true again.
  - `take_start_while_off_keeps_the_runs_start`: `set_sharing(false)`, then `take_start()` is false; `set_sharing(true)`, then `take_start()` is true.
  - `a_no_during_a_background_start_sends_nothing_after_it` (Review Focus 5): an Engine whose `config.json` lookup is delayed (wiremock `set_delay`). Spawn `start(…)`, call `set_sharing(false)` while it waits, then await it. The ping and error endpoints received nothing.
  - `an_old_notice_date_is_ignored_and_dropped`: a `telemetry.json` with `"noticeShown": "2026-11-11"` and `share = true`: it collects; after a save, the file has no `noticeShown` key.
  - Keep `sharing_turned_off_before_this_run_clears_what_an_earlier_run_left`. It is the "queued under the old default is deleted at start" rule.
  - Delete `nothing_is_collected_until_the_player_was_shown_the_notice_in_an_earlier_run`, `reading_the_notice_and_turning_the_switch_off_sends_nothing_ever`, `arming_is_decided_once_per_run` and `settings_that_cannot_be_trusted_make_the_notice_due_again`.
- [ ] **Step 2: Write the failing tests** in `app.rs`, replacing the five sharing tests and `finish_first_run_and_restart`:
  - `an_install_that_never_answered_shares_nothing`: `Release` build, no settings file; `telemetry_begin`; create an instance and report a UI error; `is_on()` is false; neither `telemetry.json` nor `settings.json` exists (Review Focus 4).
  - `a_yes_starts_sharing_in_the_same_run`: `settings_set` with `Share`; `is_on()` is true; then `telemetry_start()` learns names (a reported UI error is recorded with the instance name masked) and a second `telemetry_start()` does nothing.
  - `an_older_settings_file_is_asked_and_its_old_data_deleted`: `settings.json` = `{"firstRunDone": true, "shareAnonymousData": true}` and a `telemetry.json` holding a report and a counter. After `telemetry_begin`: `is_on()` is false; the settings file has `"anonymousData": "ask"` and `"shareAnonymousData": false`; `telemetry.json` has `reports: []` and `counters: {}`, and still has its `installWeek`.
  - `an_older_file_that_said_no_stays_no`: `{"shareAnonymousData": false}` → `anonymousData: "dontShare"` after `telemetry_begin`.
  - `damaged_settings_never_turn_sharing_on`: the bytes `{not json` → `is_on()` is false, and the file is unchanged after `telemetry_begin`.
  - `a_no_stops_at_once_and_deletes`: Share, record something, `settings_set` with `DontShare` → `is_on()` is false and `reports` and `counters` are empty.
- [ ] **Step 3: Run them to see them fail.** `cargo test -p launcher-app telemetry` → FAIL or compile errors.
- [ ] **Step 4: Implement** the Rust changes in the Files list. Remove the src-tauri commands and registrations.
- [ ] **Step 5: Run them to see them pass.** `cargo test --workspace`, then `cargo clippy --workspace --all-targets -- -D warnings` → PASS.
- [ ] **Step 6: Remove the UI notice path** (commands, mock, `WhatsNewOnLaunch`, `withNote` and its tests). Run `pnpm --filter ui test whats-new` and `pnpm -r typecheck` → PASS.
- [ ] **Step 7: Commit** with the message "Share anonymous data only after a yes; drop the notice".

### Task 3: The consent body and the first-run step

**Files:**
- Create: `ui/src/features/data-sharing/DataSharingChoice.tsx`
- Create: `ui/src/features/data-sharing/DataSharingChoice.test.tsx`
- Modify: `ui/src/features/first-run/FirstRun.tsx` (`STEPS = 5`; new step 2; account becomes 3 and instance 4; `chooseLang` goes to 2; remove the welcome-screen privacy paragraph)
- Modify: `ui/src/features/first-run/FirstRun.test.tsx` (a `passSharing(user, answer = 'dontShare')` helper used by every test that walks past language; replace `says on the welcome step that anonymous data is shared…`)
- Modify: `ui/src/i18n/en.json`, `ui/src/i18n/es.json` (add `dataSharing.*`; remove `firstRun.privacy`; update `settings.privacy.shareHint`)

**Interfaces:**
- Consumes: `DataSharing` type and `settings.anonymousData` (Task 1).
- Produces:
  - `export function DataSharingChoice({ changed = false, busy = false, onChoose }: { changed?: boolean; busy?: boolean; onChoose: (answer: 'share' | 'dontShare') => void })`. It renders the body only (the optional "changed" line, the why, removed and choice paragraphs, the "See everything that's sent" link via `openUrl(WHAT_IS_SENT)`, and the two buttons). The caller renders the heading `t('dataSharing.title')`. Both buttons are the same `Button` variant and size, with `disabled={busy}`.
  - i18n keys, exact copy from the spec: `dataSharing.title`, `dataSharing.changed`, `dataSharing.why`, `dataSharing.removed`, `dataSharing.choice`, `dataSharing.whatIsSent`, `dataSharing.share`, `dataSharing.dontShare`; `settings.privacy.shareHint` is the spec's Settings hint.

- [ ] **Step 1: Write the failing tests.**
  - `DataSharingChoice.test.tsx`:
    - `offers share and don't share with equal weight`: both buttons exist with the English labels, have the same `className`, and neither has `aria-pressed` or focus on render.
    - `says what changed only when asked to`: `changed` shows `dataSharing.changed`'s text, the default doesn't.
    - `calls back with the answer`: clicking each button calls `onChoose('share')` and `onChoose('dontShare')`.
    - `links to everything that is sent`: the link calls `openUrl` with `WHAT_IS_SENT`.
  - `FirstRun.test.tsx`:
    - `asks about anonymous data right after the language, and saves the answer at once`: welcome → Let's go → English → the heading "Help us make Perland better?" and "Step 3 of 5". Click Share: a `settings_set` with `anonymousData: 'share'` and `firstRunDone: false`, then the account step.
    - `keeps the answer through to the end` (Review Focus 1): Share, then finish with the newest Minecraft; the last `settings_set` has `{ firstRunDone: true, anonymousData: 'share' }`. Repeat with "Browse modpacks".
    - `stays on the question and shows why when saving the answer fails` (Review Focus 2): mock `settings_set` fails once, so the error card shows, the heading stays, and no account step appears.
    - `saves one answer for a double click` (Review Focus 3): `dblClick` on Share gives one `settings_set`.
    - `no longer mentions anonymous data on the welcome screen`: step 0 has no "anonymous" text.
    - Existing walkthrough tests call `passSharing` after the language click.
  - Locale completeness is already covered by `ui/src/i18n/i18n.test.ts` ("have the same keys in English and Spanish").
- [ ] **Step 2: Run them to see them fail.** `pnpm --filter ui test first-run data-sharing` → FAIL.
- [ ] **Step 3: Implement** `DataSharingChoice` and the step. The step saves `{ ...settings.data, anonymousData: answer }` through `saveSettings.mutate` inside a `useSingleFlight`, and goes to step 3 on success. `useSaveSettings` already writes the saved settings into the query cache, so `finish` and `browse` spread the new answer.
- [ ] **Step 4: Style it with the `/impeccable` skill.** It's a first-run card like the welcome step's, at 960 × 600 and at the narrow width. Two equal buttons side by side; they stack on narrow widths.
- [ ] **Step 5: Run them to see them pass.** `pnpm --filter ui test`, `pnpm -r lint`, `pnpm -r typecheck` → PASS.
- [ ] **Step 6: Commit** with the message "Ask new players about anonymous data on the first run".

### Task 4: The Home dialog for existing players, then What's new

**Files:**
- Create: `ui/src/features/data-sharing/DataSharingDialog.tsx`
- Create: `ui/src/features/data-sharing/DataSharingDialog.test.tsx`
- Modify: `ui/src/ui/Dialog.tsx` (optional `role?: 'dialog' | 'alertdialog'`, passed to `<dialog>`)
- Modify: `ui/src/features/whats-new/WhatsNewOnLaunch.tsx` (prop `anonymousData`; asks first, then What's new)
- Modify: `ui/src/features/whats-new/whatsNewRules.ts` (hide retired notes on launch)
- Modify: `ui/src/features/whats-new/WhatsNewOnLaunch.test.tsx`, `whatsNewRules.test.ts`
- Modify: `ui/src/App.tsx:209` (pass `anonymousData={settings.data.anonymousData}`)
- Modify: `ui/src/main.tsx:38` (`dataSharing: params.get('dataSharing') ?? undefined`, validated against the enum, so `pnpm --filter ui dev:mock` with `?dataSharing=ask` shows the dialog)

**Interfaces:**
- Consumes: `DataSharingChoice` (Task 3), `useSettings` / `useSaveSettings`, `useSingleFlight`.
- Produces:
  - `export function DataSharingDialog({ open, onAnswered }: { open: boolean; onAnswered: () => void })`. It's a `Dialog` with `role="alertdialog"`, `title={t('dataSharing.title')}`, a no-op `onClose` (so Escape does nothing) and no actions. Its body is `<DataSharingChoice changed … />`. An answer saves `{ ...settings.data, anonymousData }` and calls `onAnswered` on success. A failed save keeps it open, with the error shown inline (`useSaveSettings({ inline: true })` and an `ErrorCard`, as the first run does).
  - `WhatsNewOnLaunch({ firstRunDone, anonymousData, notes?, settleMs? })`. After the existing settle timeout and its checks (on Home, no open dialog, no active run): if `firstRunDone && anonymousData === 'ask'`, it opens `DataSharingDialog` and holds the computed What's new groups. When answered, it opens What's new with them right away (and marks the notes) if there are any. Otherwise it behaves as today. The ask also happens in dev builds, where `whatsNew()` returns no groups.
  - `whatsNewRules.ts`: `export const RETIRED_ON_LAUNCH: readonly string[] = ['anonymous-data']`. `whatsNew()` drops those note ids from the groups it returns. The full list (`notes.groups`, passed as `all`) is unchanged.

- [ ] **Step 1: Write the failing tests.**
  - `whatsNewRules.test.ts`, `never opens a retired note on launch`: a player who skipped the release carrying `anonymous-data` gets that release's other notes but not it. With it as the only note, there are no groups and `mark` is `'now'`.
  - `DataSharingDialog.test.tsx`:
    - `asks with the changed line, and Escape does not close it`: role `alertdialog` named "Help us make Perland better?", with the changed line visible; Escape leaves it open.
    - `saves the answer and says so`: Don't share gives `settings_set` with `anonymousData: 'dontShare'`, then `onAnswered` is called.
    - `stays open and shows why when saving fails` (Review Focus 2).
    - `saves once for a double click` (Review Focus 3).
  - `WhatsNewOnLaunch.test.tsx`:
    - `asks an existing player first, then shows What's new in the same launch`: `firstRunDone`, `anonymousData: 'ask'`, an unseen release. After settle, the alertdialog opens and the What's new dialog doesn't. Click Share, and What's new opens, with `whats_new_mark` sent.
    - `does not ask a player who already answered`: `'share'` and `'dontShare'` get no alertdialog.
    - `does not ask during the first run`: `firstRunDone: false` gets no alertdialog.
    - `waits for the next launch when the moment is wrong`: a dialog already open or a link screen means no alertdialog and no `settings_set`.
    - `asks in a dev build too`: a dev build with `'ask'` gets the alertdialog and no What's new afterwards.
    - Existing tests pass `anonymousData="share"`.
- [ ] **Step 2: Run them to see them fail.** `pnpm --filter ui test whats-new data-sharing` → FAIL.
- [ ] **Step 3: Implement** the `Dialog` role prop, `DataSharingDialog`, the `WhatsNewOnLaunch` ordering, `RETIRED_ON_LAUNCH`, and the App and main wiring.
- [ ] **Step 4: Style the dialog with the `/impeccable` skill.** Same body as the first-run step, sized like the other dialogs.
- [ ] **Step 5: Run them to see them pass.** `pnpm --filter ui test`, `pnpm -r lint`, `pnpm -r typecheck` → PASS.
- [ ] **Step 6: Look at it in the mock.** Run `pnpm --filter ui dev:mock` and open `/?dataSharing=ask` and `/?firstRun`. Take a screenshot of each in Playwright, and check both languages and the narrow width.
- [ ] **Step 7: Commit** with the message "Ask existing players once on Home, before What's new".

### Task 5: Docs, release note, full check

**Files:**
- Modify: `README.md`, section "What the launcher sends": "It is on by default" and "You are told first" become "Off until you say yes". Say where you're asked (the first run, or once on Home after updating), that nothing is collected before you answer, that a No is never asked again, and that the switch changes it at any time.
- Modify: `docs/superpowers/specs/2026-11-28-telemetry-consent-design.md` only if building changed a decision.
- Modify: `docs/superpowers/specs/2026-11-11-anonymous-usage-and-errors-design.md`: one line at the top, "Superseded in part by `2026-11-28-telemetry-consent-design.md`: sharing is now opt-in."
- Create: `release-notes/<slug>.json`, kind `improved`, written with the `release-notes` skill (`.claude/skills/release-notes/SKILL.md`).

- [ ] **Step 1: Write the README, the spec pointer and the release note.** Run the release-notes test the skill names → PASS.
- [ ] **Step 2: Full check.** `pnpm --filter ui build`, `cargo fmt --all`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`, `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test` → all PASS.
- [ ] **Step 3: Commit** with the message "Say sharing is opt-in in the README, and add the release note". Then push, and update PR #238's description: what changed, the release note, and that Dosu's "Perland Insights Telemetry" page needs updating after merge.
