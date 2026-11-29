# Ask before sharing anonymous data (design, 2026-11-28)

Supersedes the "on by default" decisions of `2026-11-11-anonymous-usage-and-errors-design.md` (decision 2, approach 2, and its "the player is told before anything is sent" addition). The wire contract, the payloads, the scrubbing and the counters there are unchanged.

## Why

The launcher has shared anonymous error reports and usage counts since mid-November, on by default: a fresh install saw one line on the welcome screen, an updated one saw a release note, and either way sharing started at the next launch unless the player went to Settings. Most of the players sharing today never said yes.

The owner wants telemetry that always respects players' privacy: **nothing is collected or sent until a player has consented**, and the first thing a new player sees is a clear explanation and the choice. Players who already use the launcher are asked once too. The owner also wants players to say yes for good reasons, so the screen makes a humble, honest case for sharing, and never pressures.

The 2026-11-11 design rejected opt-in because the counts would only describe the players who opt in. That cost is accepted: the counts become "players who chose to share", and the Insights figures must be read that way.

## Goals

- One setting holds the player's answer: **ask** (never answered), **share**, or **don't share**. Only **share** collects or sends anything.
- New players answer on the first run, before signing in or creating anything.
- Existing players who never said no are switched to **ask** and see the same choice once, on Home.
- The screen explains what is sent, why it helps, what is never sent, and that the launcher works the same either way, in English and Spanish.
- Saying yes starts sharing right away; saying no (or turning it off later) stops it at once and deletes what was not sent.

## Non-goals

- No change to what is sent, where, or how it is scrubbed.
- No change to the Engine or the Insights pages (they keep working; the numbers just shrink).
- The privacy policy text lives outside this repository. Its change is the owner's to coordinate with the release that ships this (Dosu: "coordinate the privacy-policy change with that release").
- No release: shipping needs the owner's go-ahead (`docs/releasing.md`).

## Anti-goals (a failure even if it works)

- Anything collected or sent for a player whose answer is not **share**, including reports or counters queued under the old default.
- Dark patterns: a pre-selected answer, a primary-coloured Yes next to a faint No, guilt ("you're hurting the launcher"), nagging after a No, or hiding No behind "Later".
- Promises the scrubber can't keep. Dosu: "Do not promise that reports can never contain a name" (a mod's message or a bare file name can survive). The copy says what we remove, not that nothing could ever slip through.
- A player who said no being opted back in: by a damaged file, a migration, or an older launcher reading a newer settings file.

## Approaches considered

1. **The setting itself records the answer (chosen).** Replace the boolean `share_anonymous_data` with a three-value setting (`ask` / `share` / `dontShare`). Migration is one rule at load. The `noticeShown` date and the "only from the next start" rule go away, because a Yes is the consent. Costs: a settings format change and a regenerated IPC contract, plus care for older launchers reading the new file.
2. **Keep the boolean, add a consent record in `telemetry.json`.** Flip the default to off, store the day of the Yes, and migrate everyone without a record to off. Rejected: the answer would live in two files that can disagree (damaged settings, a damaged state file), which is exactly what the current `distrust` / `noticeShown` machinery already struggles with.

## The design

### The setting (`launcher-core`)

- `Settings.anonymous_data: DataSharing`, an enum serialized as `"ask" | "share" | "dontShare"` under the key `anonymousData`. Default `Ask`. An unknown value from a newer launcher reads as `Ask` (`serde(other)`, as the other enums do).
- `share_anonymous_data` and `telemetry::SHARE_BY_DEFAULT` are removed from the Rust and UI types.
- **Reading an existing file** (no `anonymousData` key): the old key `shareAnonymousData: false` → `DontShare`; `true` or missing → `Ask`. A file that has `anonymousData` ignores the old key.
- **Writing:** the file also keeps the old key `shareAnonymousData`, set to `true` only for `Share`. An older launcher (a downgrade, a beta switched back) then reads "off" for anyone who hasn't said yes, and its own default (on) can never apply.
- Damaged settings still mean defaults, so the answer is `Ask` and the player is asked again. Asking again is safe. Sharing without an answer is not.
- **The migration is written at the first start** of this version (when the file was read without damage and had no `anonymousData`), not only at the next save. So a player who updates and then downgrades before any save has `shareAnonymousData: false` on disk and the older launcher shares nothing.
- **Round trip through an older launcher** (my call): an older launcher that saves the file drops `anonymousData` and keeps only the legacy key. Coming back, `Ask` therefore reads as `DontShare` (the player isn't asked again) and `Share` reads as `Ask` (asked again). Both outcomes fail towards not sharing, which is the side this design must fail on. A marker an older launcher can't erase would need a second file, and that is the problem approach 1 avoids.

### Collecting (`launcher-app::telemetry`)

- Collecting is on when the build can send (`Mode` is not `Off`) and the answer is `Share`. Nothing else gates it. `noticeShown`, `notice_due`, `notice_shown`, `arm_from_disk`'s notice check, `distrust`'s notice reset and the `telemetry_notice_due` / `telemetry_notice_shown` commands are removed. An old `noticeShown` in `telemetry.json` is ignored and dropped on the next save.
- **At start**, if the answer is not `Share`, the reports and counters already in `telemetry.json` are deleted (`clear_collected`, as turning the switch off does today). This throws away what was queued under the old default, which the player never agreed to. `installWeek` and `lastPing` stay, so a later Yes doesn't count the install as new.
- **A Yes during a run** (first run, the Home dialog, or the Settings switch) starts collecting at once. It also runs, in the background, what a start would have run: learning the names on disk (so reports can be recorded) and today's ping. It sets `installWeek` if there is none.
- **A No or switching off** stops at once and deletes what was not sent, as today.
- **Decided while building:** the background start (learning names + today's ping) runs at most once per launcher run, so a Yes, then a No, then a Yes again in the same run collects again but sends today's ping only at the next start.
- Dev builds, `PERLAND_LAUNCHER_TELEMETRY=0` and scratch roots still never send, whatever the answer. **They still ask** (my call): the answer is an ordinary setting, kept and honoured if the build or variable later allows sending. The first run is the same 5 steps everywhere, and developers see the real screens in `pnpm tauri dev`. The cost is that a player who set the variable to 0 is asked, and their Yes sends nothing while the variable is set.

### The consent screen (UI)

One component, `DataSharingChoice`, used in two places, with the copy below. Layout: a heading, three short paragraphs, the "See everything that's sent" link (the README section, as today), and two buttons. The buttons have **equal weight**: the same variant and size, side by side, Share first. Neither is focused or pre-selected beyond the browser's normal tab order. Styling goes through `/impeccable` against `DESIGN.md`.

**First run (new players).** A new step right after the language pick (welcome → language → **data sharing** → account → instance; the step count becomes 5). My call: after language, so the player reads it in the language they just chose. It is still before signing in or creating anything, the first thing they *do* in the launcher. The one-line mention on the welcome screen is removed. The answer is saved to the settings at once (not at the end of the first run), so the first sign-in and first instance count if they said yes. Going back to this step isn't needed (the first run has no Back today).

**Home (existing players).** When the first run is done and the answer is `Ask`, a modal dialog opens on Home with the same content plus one opening line saying what changed. It follows What's new's timing (wait for the first screen to settle, only on Home, no other dialog open, no game starting). If the moment is wrong, it tries again on the next launch. The two never stack: the choice opens first, and once it is answered, What's new opens right after in the same launch if it has something to show (my call, so the player sees this release's note about the change while it is fresh). In practice this means one launch-time owner decides the order (choice, then What's new), rather than two components racing on a timer. It has only the two buttons: no close button, and Escape does nothing (`role="alertdialog"`). My call: it is one click either way, and a dismiss would either nag next launch or be a silent No.

The forced `anonymous-data` What's new note (`PRIVACY_NOTE`, `withNote` for it, `telemetryNoticeDue`) is removed. The old note's text ("now sends… turn it off in Settings") is no longer true, so it **never opens on launch** any more, even for a player who skipped its release. It stays in the full list (Settings → Launcher updates → What's new), as an accurate record of what that release did.

**Settings → Privacy.** The switch stays. On = `Share`, off = `DontShare`, and `Ask` shows as off. Flipping it sets the answer. The hint gets the short version of the why.

### Copy

English (`en.json`):

- Heading: **Help us make Perland better?**
- Existing players only, first line: *We've changed how this works: the launcher now shares anonymous data only if you say yes. Until you choose, nothing is sent.*
- *When something goes wrong on your computer, we usually never find out. If you share anonymous data, the launcher sends us error reports and a few usage counts, like how many games were started. That helps us find and fix problems sooner, and see which features people actually use.*
- *Before anything leaves your computer, the launcher removes names, accounts, addresses and file paths, and there's no ID that could lead back to you. Our server keeps only totals.*
- *It's up to you, and the launcher works the same either way. You can change your mind anytime in Settings → Privacy.*
- Link: **See everything that's sent**
- Buttons: **Share anonymous data** · **Don't share**
- Settings hint: *Error reports and usage counts help us fix problems sooner. They never say who you are.*

Spanish (`es.json`, neutral Latin American, "tú"):

- **¿Nos ayudas a mejorar Perland?**
- *Cambiamos cómo funciona esto: ahora el launcher comparte datos anónimos solo si tú dices que sí. Hasta que elijas, no se envía nada.*
- *Cuando algo falla en tu computadora, casi nunca nos enteramos. Si compartes datos anónimos, el launcher nos envía informes de errores y algunos conteos de uso, como cuántas partidas se iniciaron. Así encontramos y arreglamos problemas antes, y vemos qué funciones se usan de verdad.*
- *Antes de que algo salga de tu computadora, el launcher quita nombres, cuentas, direcciones y rutas de archivos, y no hay ningún ID que pueda llevar hasta ti. Nuestro servidor guarda solo totales.*
- *Tú decides, y el launcher funciona igual de cualquier forma. Puedes cambiar de opinión cuando quieras en Configuración → Privacidad.*
- **Ver todo lo que se envía** · **Compartir datos anónimos** · **No compartir**
- *Los informes de errores y los conteos de uso nos ayudan a arreglar problemas antes. Nunca dicen quién eres.*

### Elsewhere

- README "What the launcher sends": "It is on by default" and "You are told first" become "Off until you say yes": where you're asked, that nothing is collected before, and that a No is never asked again.
- The 2026-11-11 spec gets a one-line pointer to this one at the top.
- `ui/src/ipc/contract/*.json` is regenerated (`UPDATE_CONTRACT=1 cargo test -p launcher-app --test contract`). The mock backend gains the setting and a way to start at `ask` for both flows.
- A release note (`release-notes/<slug>.json`, kind `improved`), written with the `release-notes` skill.
- Dosu's "Perland Insights Telemetry" page describes the old default. Update it once this merges.

## Tests (TDD)

- `launcher-core` settings: the migration table (old true / false / missing, new key wins, unknown value → ask), the legacy key written only for share, damaged → ask, the migration written at first start but never over a damaged file, and the round trip through a file with only the legacy key.
- What's new: `anonymous-data` never opens on launch but is in the full list; after the choice is answered, What's new opens in the same launch.
- `launcher-app` telemetry: nothing recorded or sent under ask or dontShare; queued data under the old default is deleted at start when not share; a Yes mid-run records at once, learns names and pings once; a No deletes; dev mode never sends whatever the answer.
- UI (Vitest + Testing Library): the first-run step appears after language, saves the answer at once, and both buttons have the same variant; the Home dialog opens only for first-run-done + ask, can't be dismissed without an answer, and What's new doesn't open over it; the Settings switch maps to share / dontShare and shows ask as off; both locales have every key.

## Left to the builder

- Exact component structure, file names, and how the "start now" path reuses `telemetry_start` / `telemetry_learn_names`.
- How the custom deserialization for the migration is written (a raw read of the two keys, or a serde shim).
- Visual details within `DESIGN.md`, via `/impeccable`.
- The release note's slug and wording (via the skill).
