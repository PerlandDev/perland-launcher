# Server-managed modpacks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Link the instance Play this with friends was made from to the server it made, and let the owner add and remove the server's mods from the launcher, staged in the server's Mod Studio draft until Apply.

**Architecture:** `launcher-core` gains the Engine's Mod Studio, change, deploy and invite routes on `StackClient` (`perland/studio.rs`). `launcher-app` reaches them through one new `StackApi` method (`studio`, an enum call), keeps which team and stack a server instance belongs to on its `ServerLink` (`manage`), links instances at create (`server_link.rs`), and exposes the server-pack commands (`server_pack.rs`). The UI shows the server's pack on the Mods tab, offers Add to server in Browse, and Play now after a team create.

**Tech Stack:** Rust (tokio, serde, reqwest, wiremock), Tauri 2, React 19 + TanStack Query + zod, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-06-server-managed-modpacks-design.md`

## Global Constraints

- `crates/launcher-core` and `crates/launcher-app` never depend on Tauri or UI crates; `src-tauri` is wiring only and has no tests.
- TDD: pure logic gets `#[cfg(test)]` unit tests; HTTP behaviour gets `crates/launcher-core/tests/*.rs` with wiremock; UI gets Vitest + Testing Library.
- Errors shown to players are `LauncherError` (category + stable `code` + plain message). Never put a JWT or an invite token in logs.
- Every UI string in both `ui/src/i18n/en.json` and `ui/src/i18n/es.json` (neutral Latin American Spanish, "tú"). A new `ErrorCode` needs `errors.<code>.message` in both.
- `ui/src/ipc/contract/*.json` is generated: `UPDATE_CONTRACT=1 cargo test -p launcher-app --test contract`.
- Engine routes (all under `/api/v1/stacks/{stack}` with the team JWT): `GET mods` (ListDTO: `commit`, `mods[] {file, name, filename, side, origin, projectId?, versionId?, versionNumber?, iconUrl?}`), `GET mods/draft` (DraftViewDTO: `draft {id, head, saved, baseMoved, stale} | null`, `items[] {op, file, projectId?, name, versionId?, versionNumber?, requested, requiredBy?, paths}`, `warnings[] {code, file?, projectId?}`, `others[] {author {username}, itemCount}`), `POST mods/apply {base, operations, publish:false}` (`result`, `head`, `code`), `POST changes/{id}/revert {paths, expectedHead}`, `POST changes/{id}/publish {expectedHead}` (`commit`), `POST changes/{id}/restack {}` (`head`), `POST sources/deploy[?apply=next-restart] {modpack:{commit}}` (`result` applied|pending), `GET invite`, `PUT invite {enabled:true}` (`url`).
- `base` must be a full 40-character commit: the mods list's `commit` (the caller's draft head when one is open, else the tracked branch).
- A mod whose Modrinth `server_side` is `unsupported` never goes to the server.
- Before committing: `pnpm --filter ui build`, `cargo fmt --all`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`, `pnpm -r lint`, `pnpm -r typecheck`, `pnpm -r test`.
- Release notes: `release-notes/<slug>.json` (`kind`, `en`, `es`) via the `release-notes` skill.

## Review Focus

- **Not the owner any more** (removed from the team, a 403 from the Engine): the Mods tab must fall back to the plain pack view, not an error page. Test in Task 4 (`server_pack_forgets_a_lost_owner`).
- **Engine without the Mod Studio routes, or a server without a Git modpack** (`GET mods` 404): `editable: false`, adds stay local. Test in Task 4 (`server_pack_not_editable_on_404`).
- **Another tab or the panel moved the draft** (`pack_changed` / `change_moved` on a write): read again and retry once, then refuse. Test in Task 4 (`stage_retries_once_on_pack_changed`).
- **A create that worked but whose link failed** (view read fails): the create still answers its card; Play now falls back to join. Test in Task 3 (`friends_create_keeps_the_card_when_the_link_fails`).
- **Signed out while the Mods tab is open**: `server_pack` answers `None`, nothing throws. Test in Task 4 (`server_pack_none_when_signed_out`).

---

### Task 1: Engine routes in launcher-core

**Files:**
- Create: `crates/launcher-core/src/perland/studio.rs`
- Modify: `crates/launcher-core/src/perland/mod.rs` (module, re-exports), `crates/launcher-core/src/perland/stacks.rs` (make `route` `pub(super)`)
- Test: `crates/launcher-core/tests/perland_studio.rs`

**Interfaces:**
- Produces (in `launcher_core::perland`): `PackMods {commit: String, mods: Vec<PackMod>}`, `PackMod {file, name, filename, side, origin, project_id: Option<String>, version_id: Option<String>, version_number: Option<String>, icon_url: Option<String>}`, `PackDraft {draft: Option<DraftRef>, items: Vec<DraftItem>, warnings: Vec<DraftWarning>, others: Vec<OtherDraft>}`, `DraftRef {id, head, saved: bool, base_moved: bool, stale: bool}`, `DraftItem {op, file, project_id: Option<String>, name, version_id: Option<String>, version_number: Option<String>, requested: bool, required_by: Vec<String>, paths: Vec<String>}`, `DraftWarning {code, file: Option<String>, project_id: Option<String>}`, `OtherDraft {author: String, item_count: u32}`, `PackOp` (`Add {project_id, version_id: Option<String>}`, `Remove {file}`), `Saved {result: String, head: Option<String>, code: Option<String>}`, `InviteState {enabled: bool, url: Option<String>}`.
- `StackClient` methods: `pack_mods(jwt, stack) -> Result<PackMods>`, `pack_draft(jwt, stack) -> Result<PackDraft>`, `pack_stage(jwt, stack, base: &str, ops: &[PackOp]) -> Result<Saved>`, `change_revert(jwt, stack, change, paths: &[String], expected_head) -> Result<String /*head*/>`, `change_publish(jwt, stack, change, expected_head) -> Result<String /*commit*/>`, `change_restack(jwt, stack, change) -> Result<String /*head*/>`, `deploy_modpack(jwt, stack, commit, apply: Apply) -> Result<String /*result*/>`, `invite(jwt, stack) -> Result<InviteState>`, `enable_invite(jwt, stack) -> Result<InviteState>`.

- [ ] **Step 1: wiremock tests** in `perland_studio.rs`, one per method, asserting path, method, body and parse: `pack_stage` sends `{"base":"<40 hex>","operations":[{"op":"add","source":"modrinth","projectId":"P"},{"op":"remove","file":"mods/x.pw.toml"}],"publish":false}`; `deploy_modpack(.., Apply::NextRestart)` hits `/sources/deploy?apply=next-restart` with `{"modpack":{"commit":"c"}}`; a 409 `{data:{code:"pack_changed"}}` maps to a `LauncherError` whose `code` is `ErrorCode::ServerPackChanged`; a 404 maps to `ErrorCode::ServerNotFound` (as other stack routes do); a stack name with `/` stays one segment.
- [ ] **Step 2:** run `cargo test -p launcher-core --test perland_studio` → fails to compile.
- [ ] **Step 3:** implement in `studio.rs` with the existing `call`/`get`/`post` helpers; lenient serde (`#[serde(default)]`) on every answer type. Add `ErrorCode::ServerPackChanged` (`server_pack_changed`) and map the Engine codes `pack_changed` and `change_moved` to it in `StackClient::refusal`; other codes keep today's mapping.
- [ ] **Step 4:** tests pass; `cargo clippy -p launcher-core --all-targets -- -D warnings`.
- [ ] **Step 5:** commit.

### Task 2: StackApi `studio` and ServerLink `manage`

**Files:**
- Modify: `crates/launcher-app/src/manage.rs` (trait + `CoreStack`), `crates/launcher-app/src/testing.rs` (`FakeStack`), `crates/launcher-core/src/instances.rs` (`ServerLink.manage: Option<ServerManage>`, `ServerManage {tenant_id, stack}`)
- Test: unit tests in `crates/launcher-core/src/instances.rs` (old JSON without `manage` loads)

**Interfaces:**
- Produces: `enum StudioCall { Mods, Draft, Stage {base, ops: Vec<PackOp>}, Revert {change, paths, expected_head}, Publish {change, expected_head}, Restack {change}, Deploy {commit, apply: Apply}, Invite, EnableInvite }` and `enum StudioAnswer { Mods(PackMods), Draft(PackDraft), Saved(Saved), Head(String), Commit(String), Deployed(String), Invite(InviteState) }` in `crates/launcher-app/src/manage.rs`; `StackApi::studio(&self, engine: Url, jwt: SessionJwt, stack: String, call: StudioCall) -> BoxFuture<Result<StudioAnswer>>`.
- `FakeStack.studio: Mutex<VecDeque<Result<StudioAnswer>>>` answered in order (empty queue: `ServerNotFound`), and every call recorded in `FakeStack.studio_calls: Mutex<Vec<(String /*stack*/, StudioCall)>>`.

- [ ] **Step 1:** test that a `ServerLink` JSON without `manage` deserializes with `manage: None`, and one with it round-trips.
- [ ] **Step 2:** run, see it fail; implement the field (`#[serde(default)]`); `ServerLink::from_view` leaves it `None`; `apply_view` keeps it.
- [ ] **Step 3:** add the trait method, `CoreStack` dispatch, `FakeStack` queue. `cargo test -p launcher-app` passes.
- [ ] **Step 4:** commit.

### Task 3: Link the instance at create (piece 1)

**Files:**
- Create: `crates/launcher-app/src/server_link.rs`
- Modify: `crates/launcher-app/src/friends.rs` (`friends_create`), `crates/launcher-app/src/team_create.rs` (`team_create_from_instance`), `crates/launcher-app/src/dto.rs` (`TeamServerCreated.invite: Option<String>`, `TeamServerCreated.instance_id: Option<String>`), `crates/launcher-app/src/lib.rs`

**Interfaces:**
- Produces: `AppCore::link_instance(&self, id: &str, invite: &str, manage: Option<ServerManage>) -> Result<Instance>`: reads the view (`runner.invite_view`), sets `source = Perland {invite: canonical, engine}`, `server = ServerLink::from_view` with `manage`, `update_policy = Auto`, trust automatic (`crate::trust::trust(&mut i, &ev, true)`), saves. Refuses (`friends_instance`'s error) when the instance is already a server's, or another instance already joins that invite.
- `friends_create`: after the create, when the card has `invite_url`, `link_instance(id, invite, card.manage → ServerManage)`; an error is logged with its code and the card is answered anyway; the answered card's `instance` is the linked instance's id.
- `team_create_from_instance`: after a create, `studio(Invite)`; when not enabled, `studio(EnableInvite)`; link with `manage = {tenant, stack}`; fill `invite` and `instance_id`. Any failure there is logged; the create is answered.

- [ ] **Step 1: tests** in `friends.rs` / `team_create.rs` test modules: `friends_create_links_the_instance` (after create, the instance's source is `Perland` with the card's invite, `server.manage` is the card's team and stack, `update_policy` `Auto`, and `free_server_play` answers the same id without `add_pack`); `friends_create_keeps_the_card_when_the_link_fails` (view read errors: card answered, instance unchanged); `team_create_turns_the_invite_on_and_links` (FakeStack studio queue `[Invite{enabled:false}, Invite{enabled:true,url}]`; answer carries `invite` and `instance_id`).
- [ ] **Step 2:** fail; implement; pass.
- [ ] **Step 3:** commit.

### Task 4: Server-pack commands (piece 2, app layer)

**Files:**
- Create: `crates/launcher-app/src/server_pack.rs`
- Modify: `crates/launcher-app/src/dto.rs`, `crates/launcher-app/src/lib.rs`, `crates/launcher-app/src/app.rs` (a per-instance `tokio::sync::Mutex` map for writes and an ownership cache)

**Interfaces:**
- DTOs (camelCase): `ServerPackView {editable: bool, tenantId, stack, waiting: Vec<ServerPackChange>, onServer: Vec<ServerPackMod>, others: Vec<ServerPackOther>, warnings: Vec<String /*codes*/>, behind: bool, stale: bool}`, `ServerPackChange {op: "add"|"remove"|..., name, file, projectId: Option, versionId: Option, versionNumber: Option, dependency: bool, requiredBy: Vec<String>, paths: Vec<String>}`, `ServerPackMod {file, name, filename, side, projectId: Option, versionNumber: Option, iconUrl: Option, removable: bool}` (removable: a metafile `*.pw.toml` or an uploaded jar), `ServerPackOther {author, itemCount}`, `ServerPackApplied {result: "applied"|"pending"}`.
- Commands on `AppCore`: `server_pack(id) -> Result<Option<ServerPackView>>` (None: not a server instance, signed out, or not the player's server); `server_pack_add(id, project_id, version_id: Option<String>) -> Result<ServerPackView>`; `server_pack_remove(id, file) -> Result<ServerPackView>`; `server_pack_undo(id, paths: Vec<String>) -> Result<ServerPackView>`; `server_pack_catch_up(id) -> Result<ServerPackView>`; `server_pack_apply(id, when: "now"|"next_restart") -> Result<ServerPackApplied>`.
- Ownership: `ServerLink.manage` when set; else `your_servers()` owner card whose canonical invite matches, saved onto the link. A 403 or `ServerNotFound` from `with_jwt` clears `manage` and answers `None`; a 404 from `GET mods` answers `editable: false`. The "not the player's" answer is cached in memory per invite for 10 minutes so the Mods tab doesn't ask Your servers on every open.
- Writes hold the instance's write lock, read `pack_mods` for `base`, send, and on `ServerPackChanged` read again and resend once. Apply: `pack_draft` → `Publish {change, expected_head: draft.head}` → `Deploy {commit, apply}` → `check_update(id)` (the instance's existing update check), errors from the last step logged only.

- [ ] **Step 1: tests** (FakeStack queue): `server_pack_none_when_signed_out`, `server_pack_none_for_a_plain_instance`, `server_pack_finds_the_owner_through_your_servers` (and saves `manage`), `server_pack_forgets_a_lost_owner` (403 → `None`, `manage` cleared), `server_pack_not_editable_on_404`, `server_pack_groups_draft_and_pack` (dependency items flagged, `paths` kept), `stage_sends_base_and_publish_false`, `stage_retries_once_on_pack_changed`, `undo_sends_draft_head`, `apply_publishes_then_deploys_next_restart`, `apply_refuses_without_a_draft` (`ErrorCode::ServerPackEmpty`, new code).
- [ ] **Step 2:** fail; implement; pass; clippy.
- [ ] **Step 3:** commit.

### Task 5: Tauri commands and the IPC contract

**Files:**
- Modify: `src-tauri/src/commands.rs`, `src-tauri/src/main.rs`, `crates/launcher-app/tests/contract.rs`, `ui/src/ipc/schema.ts`, `ui/src/ipc/commands.ts`, `ui/src/ipc/commands.test.ts`, `ui/src/ipc/contract.test.ts`, generated `ui/src/ipc/contract/*.json`, `ui/src/i18n/{en,es}.json` (`errors.server_pack_changed.message`, `errors.server_pack_empty.message`)

**Interfaces:**
- Commands `server_pack`, `server_pack_add`, `server_pack_remove`, `server_pack_undo`, `server_pack_catch_up`, `server_pack_apply`; TS `commands.serverPack(id)`, `serverPackAdd(id, projectId, versionId)`, `serverPackRemove(id, file)`, `serverPackUndo(id, paths)`, `serverPackCatchUp(id)`, `serverPackApply(id, when)`; zod `serverPackView`, `serverPackApplied`; `teamServerCreated` gains `invite`, `instanceId` (nullable).

- [ ] Steps: contract test entries, `UPDATE_CONTRACT=1 cargo test -p launcher-app --test contract`, schema and commands, `pnpm --filter ui test -- ipc` passes; commit.

### Task 6: Mock backend

**Files:** Modify `ui/src/ipc/mock.ts` (or a new `ui/src/ipc/mockServerPack.ts` wired from it), test `ui/src/ipc/mockServerPack.test.ts`.

- Seed: one server instance (`SourceRef` perland, `server.manage` set) owned by the signed-in player, its pack holding 6 mods, a draft with one add (with one dependency) and one remove; another server instance not owned (`server_pack` → null). The six commands behave like the app layer (stage adds a waiting line, undo drops it, apply empties the draft and moves adds into `onServer`). `friends_create` and `team_create_from_instance` in the mock link the instance (source perland).
- [ ] Steps: test, implement, `pnpm --filter ui test -- mockServerPack`, commit.

### Task 7: Mods tab and Browse (UI)

**Files:**
- Create: `ui/src/features/mods/ServerPack.tsx`, `ui/src/features/mods/ApplyDialog.tsx`, `ui/src/features/mods/serverPack.ts` (pure helpers), tests `ServerPack.test.tsx`, `serverPack.test.ts`
- Modify: `ui/src/features/mods/Mods.tsx`, `ui/src/features/browse/ActionPlate.tsx`, `ui/src/state/queries.ts` (`qk.serverPack(id)`, `useServerPack`, `useServerPackMutations`), `ui/src/i18n/{en,es}.json` (`serverPack.*`)

**Interfaces:** `goesToServer(project: {kind, serverSide}): boolean` (`kind === 'mod' && serverSide !== 'unsupported'`) in `serverPack.ts`.

- Mods tab on an owned pack (`useServerPack(id).data?.editable`): **Waiting to apply** (adds and removes; Undo; "Keep it on my computer only" on a requested add: undo then the Browse install flow for that project and version), **On the server** (`onServer`, Remove on `removable` rows), **Only on your computer** (the existing additions list), teammates' line, warnings line, `behind` → "Bring your changes up to date" button, and the bar's **Apply N changes to server** opening `ApplyDialog` (list, **Apply now** when the instance's server is running per `server_status`, **At next restart**). `editable: false` → one info line above the usual view. The existing view is unchanged when `serverPack` is `null`.
- Browse `ContentPlate`: target is an owned editable pack and `goesToServer(project)` → primary button **Add to server** (`serverPackAdd(target, projectId, version)`), hint "Waits on the Mods tab until you apply it", and a toast with Open Mods.
- [ ] Steps: tests (`ServerPack.test.tsx`: renders the three sections from a mocked view; Undo calls `serverPackUndo` with the line's paths; Apply dialog sends `next_restart` by default; `serverPack.test.ts`: `goesToServer` table), implement, `pnpm --filter ui test`, commit.

### Task 8: Team create's Play now (UI)

**Files:** Modify `ui/src/features/free-server/teamSteps.tsx`, `FriendsServerDialog.tsx`, test `FriendsServerDialog.test.tsx`.
- `teamReadyStep` gains `onPlay?: () => void`; when `server.instanceId` is set, the primary is **Play now** (`commands.play(instanceId, true)`, navigate home), Manage secondary.
- [ ] Steps: test, implement, commit.

### Task 9: Release notes, docs, full checks, screenshots

- `release-notes/server-managed-modpacks.json` (kind `new`) via the `release-notes` skill.
- Run every check in Global Constraints. Screenshots of the mock (`pnpm --filter ui dev:mock`) with Playwright: Mods tab with waiting changes, Apply dialog, Browse Add to server, Friends ready step with Play now; desktop size.
