# Server-managed modpacks: link on create, edit from the launcher

- **Date:** 2026-12-06
- **Status:** design, approved approach (A, the server's draft). The owner then asked for it to be built without further questions; every later decision is marked **our call**.
- **Builds on:**
  - `2026-10-21-play-with-friends-design.md` (Play this with friends, `friends.rs`, `team_create.rs`).
  - `2026-10-11-join-by-link-design.md` (server instances: `SourceRef::Perland`, `ServerLink`, `join_add`).
  - `2026-10-21-manage-your-server-design.md` (Manage: owner cards, team JWTs from `select-tenant`).
  - Engine: a modpack create makes a Git modpack (PerlandEngine CLAUDE.md, Key Design Decisions); Mod Studio's draft per person (`GET`/`POST …/mods/draft`, `POST …/mods/apply` with `publish: false`, `POST …/changes/:id/revert`, `POST …/changes/:id/publish`, `POST …/sources/deploy`).

## 1. Why

The owner wants their modpack to be **managed from the server**: one place holds the pack, and everyone who plays it, the owner included, gets its changes as automatic updates. Today the owner's own instance is left out of that loop:

- **Play this with friends** makes a server from an instance, but the instance stays a plain local instance. **Play now** then makes a *second* instance through the invite (`free_server_play` → `join_add`), downloading the pack again, without the owner's worlds, resource packs or shaders.
- Changing the server's mods means opening the panel's Mod Studio. The launcher, where the owner already browses and installs mods, can't touch the server's pack.

## 2. Outcome

Two pieces, built in this order (piece 2 needs to know which server an instance belongs to, which piece 1 sets up for instances made with Play this with friends).

### Piece 1: the instance becomes the server's instance

When Play this with friends creates the server, the instance it was made from is linked to it, exactly as if it had joined through the invite: `SourceRef::Perland { invite, engine }`, a `ServerLink` from the invite view, automatic updates. Its worlds, resource packs, shaders, settings and the mods the player added themselves stay. **Play now** plays that same instance; no second instance is made. From then on, when the server's pack changes, the launcher updates the instance on its next Play, as it does for friends.

### Piece 2: edit your server's modpack from the launcher

On **any linked instance of a server the player owns or helps run that runs an editable modpack**, the Mods tab and Browse change what they do:

- **Adding a mod:**
  - a mod the server can't use (Modrinth's `server_side` is `unsupported`: Sodium, shaders, minimaps) installs on this computer only, as today;
  - any other mod (Create, JEI, a library) is **staged for the server**. It is not installed on this computer yet: the owner keeps joining their own server with the same mods it runs;
  - a staged mod has a **Keep it on my computer only** switch for when Modrinth's sides are wrong: it leaves the server's list and installs locally.
- **Removing a mod the server's pack holds** stages its removal for the server.
- **Undo** takes a staged change back.
- **Apply N changes to server** shows the changes, then asks **Apply now** (only while the server runs: players get a warning and the server restarts) or **At next restart** (a free server sleeps, so usually the next time someone joins). Nothing reaches the server before Apply.
- **After Apply**, the server's pack changes, and every launcher with a linked instance (the owner's and every friend's) updates on its next Play. The owner's instance is checked for an update right away.

Friends (a linked instance of a server they don't own or help run) see no Apply: what they add stays on their computer, as today.

A sketch of the Mods tab on an owned server's instance:

```
Mods · Survival with friends            [ Apply 2 changes to server ]
  Waiting to apply
   + Create 6.0.4          for everyone      Keep it on my computer only · Undo
   − Waystones             for everyone      Undo
  On the server
     Farmer's Delight 1.2                     Remove
  Only on your computer
     Sodium 0.6                               Remove
```

## 3. Goals, non-goals, anti-goals

- **Goals:**
  - one instance per server for the owner, linked at create;
  - the server is the one place the modpack lives; everyone's instance follows it;
  - adding and removing the server's mods from the launcher, staged until Apply;
  - staged changes are the server's own draft, so the panel's Mod Studio and the launcher show the same thing;
  - any server the player owns or helps run that runs an editable modpack, however it was made.
- **Non-goals (v1):**
  - updating a server mod to a newer version from the launcher (the panel's Mod Studio does it; a later piece can add it from the Engine's `mods/updates`);
  - jars that aren't from a catalog (a file dropped on the Mods tab stays local on a server instance);
  - CurseForge in the launcher's Browse;
  - editing mod config files, resource packs or shaders on the server;
  - unlinking an instance from its server;
  - servers whose modpack the Engine can't edit (older free servers made from a Modrinth version id, which run `TYPE: MODRINTH`).
- **Anti-goals:**
  - a change reaching the server, or the owner's own game, before Apply;
  - the owner's instance holding a server mod the server doesn't run (they couldn't join their own server);
  - a second instance of the same server on the owner's computer;
  - the player's own files (worlds, resource packs, shaders, their own additions) removed by linking;
  - the launcher keeping its own list of pending changes that the panel can't see.

## 4. Constraints

- **Staging needs the Engine.** Each staged change is a write to the draft; offline, the controls say so and are off.
- **Who can edit** is the Engine's business: a team JWT with `git:write` (owners and members, not viewers; the free plan allows it). The launcher reads it from the session's scopes and the Engine's refusals, never guesses.
- **Which servers can be edited:** those whose `GET …/mods` answers (a Git modpack). A 404 means no modpack the Engine can edit: the tab says so once and adds stay local.
- **Ownership:** an instance is the owner's when its invite matches a Your servers entry with relation `owner` and a `manage {tenantId, stack}` (`your_servers.rs`). That is the only way the launcher learns the team and stack behind an invite.
- **The Engine's rules decide** compatibility, dependencies and what a plan warns about. The launcher shows its answers and words its codes (`pack_changed`, `change_closed`, `base_branch_changed`, `review_required`, `publish_blocked`, `mod_incompatible`, `mod_not_found`, `distribution_disabled`, `plan_feature_locked`, …).
- **Sync keeps player files:** only files the lockfile says a pack placed are removed by an update, so linking never deletes the player's own files.

## 5. Approaches

- **A. The server's own draft (picked).** Each staged change goes into the player's Mod Studio draft on the Engine (`mods/apply` with `publish: false`); Undo reverts paths; Apply publishes the draft and deploys. Pending changes survive a reinstall or a second computer, the panel shows them, teammates see the draft. Every stage is a round trip and needs the Engine. No Engine change.
- **B. A waiting list in the launcher**, sent as one `mods/apply` at Apply. Instant and offline, but invisible to the panel and teammates and tied to one computer. Rejected: it works against "managed from the server".
- **C. Re-upload the whole instance as the server's pack.** Rejected: it overwrites edits made in the panel, and the Engine doesn't replace an existing server's pack.

The owner picked A.

## 6. Design

### 6.1 Piece 1: link at create

- **Where:** in the app layer, right after a create that succeeded, inside `friends_create` (free server) and `team_create_from_instance` (team server), so the UI needs nothing beyond the ready step. A link failure never fails the create: the server exists, so the error is logged and the ready step's Play falls back to today's `join_add`.
- **How:** reload the instance, set `source = SourceRef::Perland { invite, engine }`, `server = ServerLink::from_view(…)`, `update_policy = Auto`, record trust as automatic (`crate::trust::trust(…, true)`: the owner made this pack), save. Reuse `join_add`'s view read; never call `add_pack` (nothing new installs). Then `instance_for_invite` finds this instance, so `free_server_play` and every later join use it.
- **The free server:** the create answers `FreeServerCard` with its invite. No invite (an Engine without `INVITE_BASE_URL`): no link, as today.
- **The team server:** the create answers no invite. A server made through *Play this with friends* is made to share, so the launcher turns its invite on (`PUT /stacks/:n/invite {enabled: true}` with the team JWT), reads the invite and links the instance; the ready step gains **Play now** beside **Manage**. **(Our call: the dialog's whole purpose is playing with friends, who need the invite anyway.)**
- **What was the instance's source** (a Modrinth modpack version, or Browse installs) is replaced: updates now come from the server only. The lockfile is kept; the first sync from the server's pack finds the same files and changes nothing, and anything the server's pack doesn't hold that the lockfile placed is removed as for any pack update. A Modrinth modpack's own additions by the player stay (they are not in the lockfile).
- **Play this with friends** no longer shows on the linked instance (`friends_instance` already refuses linked instances).

### 6.2 Piece 2: what an owned modpack instance is

`owned_pack(instance_id) -> Option<OwnedPack { tenant_id, stack, editable }>` in the app layer: the instance is `SourceRef::Perland`; its canonical invite matches an owner card of Your servers with `manage`; then `GET /stacks/:stack/mods` (team JWT) answers 200 (`editable: true`), or 404 (`editable: false`). Cached for the Mods tab's life; read again when the tab opens.

### 6.3 Reading the state

On opening the Mods tab of an owned pack (and after every write):

- `GET …/mods/draft`: my draft (`draft`, `items` with `op` and `paths`, `warnings`, `baseMoved`, `stale`) and `others` (teammates' drafts: one quiet line, "Ana has changes waiting", no actions).
- `GET …/mods` at my draft's head: the server's mods with `file` (the metafile path), `filename`, `side`, Modrinth ids. This maps each "From the pack" jar to the server's mod so Remove can name its `file`.

Rows (UI):
- **Waiting to apply:** the draft's items: `add` (with the dependencies the Engine added, under the mod that needs them), `remove`.
- **On the server:** the server's mods, from the pack contents the launcher already lists, matched by file name.
- **Only on your computer:** the player's own jars, as "Your additions" today.

### 6.4 Writes

All through the team JWT, on the Engine's Mod Studio routes, one at a time per instance (a queue, like the panel's draft session but without autosave delays: each click is one write):

- **Stage an add:** Browse's install on an owned pack splits the request: projects whose `server_side` is `unsupported` go through today's local install; the rest are sent as `{op: "add", source: "modrinth", projectId, versionId}` in `mods/apply` with `publish: false` and `base` = my draft's head (none: the Engine starts the draft). The Engine resolves their dependencies; the launcher's local plan is not used for them.
- **Keep it on my computer only:** revert the add's `paths` (and those of dependencies only it needed), then install it locally as today.
- **Stage a remove:** `{op: "remove", file}` the same way. A "From the pack" mod the server's list doesn't name (a plain file of the pack) can't be removed here; its row says so.
- **Undo:** `POST …/changes/:id/revert {paths, expectedHead}`.
- **`pack_changed` / `change_moved`** (another tab, the panel): read the draft again and send once more on its head; a second refusal stops and says so.
- **A draft behind the server's branch** (`baseMoved`): Apply is held with one line, "The server's modpack changed since. Bring your changes up to date", whose button calls `POST …/changes/:id/restack`; a `change_conflict` there says to finish it in the panel (link through `manage_open_panel`). **(Our call: conflicts on a pack are rare and the panel already resolves them.)**

### 6.5 Apply

The Apply sheet lists the draft's items and warnings, then:

1. `POST …/changes/:id/publish {expectedHead}` → the commit.
2. `POST …/sources/deploy` with that modpack commit and `?apply=next-restart` unless the owner chose Apply now (shown only while the server runs; the Engine warns players and restarts).
3. On success, the owner's instance is checked for an update at once (the sync's existing check), so the change is visible before the next Play.

Answers in words: applied, waiting for the next restart, held (`publish_blocked`, `review_required` under a team's review policy: "Waiting for a review in the panel"), refused with the Engine's code. A deploy the Engine wants confirmed (a version change, which adding a mod never makes) is said and sent to the panel.

### 6.6 Not editable

`editable: false` (older free servers, servers without a modpack): one line on the Mods tab, "This server runs its modpack as published, so mods you add stay on your computer." Everything behaves as today.

### 6.7 Mods already in the instance at create

Client-only mods already in the instance when the server is made (Sodium, a minimap) keep going into the server's pack marked client-only, as Play this with friends does today, so friends get the same setup. The "stays on your computer" rule is for mods added after the link. **(Our call: the owner asked for the server to be the one place the pack lives; changing what create uploads is out of scope.)**

## 7. Left to the builder

- The IPC commands and DTOs (generated contract), the queue's shape, the React hooks, and where in the Mods tab and Browse the controls sit, following `DESIGN.md` and the `/impeccable` skill.
- Words in `en.json` and `es.json`; new `ErrorCode`s if the Engine's codes need launcher-side messages.
- Tests: pure rules (`server_side` split, row grouping, error mapping) as unit tests; Engine calls as wiremock tests in `crates/launcher-app` / `launcher-core`; UI with Vitest.
- Release notes (`release-notes/<slug>.json`) for both pieces.
