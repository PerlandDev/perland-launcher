---
name: release-notes
description: Use when opening, finishing or updating a pull request in perland-launcher, when a change alters what players see or can do in the launcher, when asked for release notes, patch notes, a changelog or "what's new", or when the release-notes test fails.
---

# Release notes

After each update the launcher shows players a **What's new** dialog, in the player's language: English, Spanish, Catalan, French, German, Russian, Portuguese or Italian. Its lines come from `release-notes/`, one small file per note. Many players are 12–25, casual and Spanish-speaking: they know "skin", "instance" and "mods", and nothing about the code.

Every pull request settles this before it is ready. It either adds a note, or its description carries the line `Release notes: none (reason)`.

## Does this change get a note?

One question decides it: **after this update, will a player see, do or stop putting up with something?** Judge by what the player experiences, not by the kind of change.

| The change | What to do |
|---|---|
| Players can do or get something they couldn't, more of an existing thing included (new medals, a new theme) | A note, `new` |
| Something they already have looks, works or runs better | A note, `improved` |
| Something broken in a release now works | A note, `fixed` |
| A dependency bump, build change or refactor that changes what players experience | A note for what they experience |
| A fix for a bug that never reached a release | None. No player saw it |
| A security fix for something that shipped | A note, `fixed`: what is safer now, in plain words, and nothing about how it could be abused |
| A change only some players notice (one language, one system) | A note in every language that says who it is for: "In Spanish, …", "On Windows, …" |
| A change to something whose note is not released yet | Edit that note if it is no longer true. If it still is: `Release notes: none (covered by <slug>, not released yet)`. Never a second note |
| A step of a feature players can't reach yet (behind a flag, not wired in) | None. The pull request that makes it reachable carries the feature's one note |
| Refactors, tests, CI, docs, release tooling, the dev harness | None |
| Polish a player wouldn't notice or miss, or a speed-up only a stopwatch would show | None |

To tell what is released, compare with the latest release tag:

```bash
git fetch origin --tags
latest=$(git tag --list 'v20*' --sort=-v:refname | head -1)
git diff "$latest" -- <the file with the bug>     # did the bug ship?
git ls-tree --name-only "$latest" release-notes/  # notes missing here are not released yet
```

## The file

`release-notes/<slug>.json`. The slug is lowercase words with hyphens that name the change for players (`skin-editor`, `blank-window-after-sleep`), not the branch.

```json
{
  "kind": "fixed",
  "en": "A skin's history no longer keeps the same version twice.",
  "es": "El historial de una skin ya no guarda la misma versión dos veces.",
  "ca": "L'historial d'una skin ja no desa la mateixa versió dues vegades.",
  "fr": "L'historique d'une skin ne garde plus la même version deux fois.",
  "de": "Der Verlauf eines Skins speichert dieselbe Version nicht mehr doppelt.",
  "ru": "История скина больше не сохраняет одну и ту же версию дважды.",
  "pt": "O histórico de uma skin não guarda mais a mesma versão duas vezes.",
  "it": "La cronologia di una skin non salva più la stessa versione due volte."
}
```

- One note is one thing a player would notice. A pull request with two unrelated ones adds two files. A feature gets one note, not one per part.
- A typo is fixed in the same file. Never rename a released note: a new slug shows up as a new note. Deleting a file removes the note from history.

## The sentence

Each language (`en`, `es`, `ca`, `fr`, `de`, `ru`, `pt`, `it`) is **one sentence, at most 140 characters, plain text**, that says what changed for the player:

1. Start from what the player does or sees: "You can now…", "Saving a skin…", "The memory slider…".
2. Say the one change. For a feature, name it and where to find it. Leave the list of its tools to the feature itself.
3. Use the launcher's own words for screens and buttons, as each `ui/src/i18n/<lang>.json` spells them (Skins, Play / Jugar / Juga, Settings / Configuración / Paramètres). English is British, as the UI is ("colour").
4. For `fixed`, say what works now, from their side: "…no longer…" or "…now…". The cause stays in the commit.
5. When a change helps only some players, say who in their terms: "On Windows, …", "On slow disks, …".

Nothing a player wouldn't say: names from the code, error codes, libraries, version and pull request numbers, lab figures ("40% faster"), links, emoji, markup or exclamation marks. A number the player can count in the launcher is fine ("6 new medals").

| Instead of | Write |
|---|---|
| Fixed XSTS error 2148916238 mapping to AccountChild. | Signing in with a child's Microsoft account now tells you what to do. |
| Parallelised asset verification (40% faster on HDDs). | The game starts sooner the first time you play a new Minecraft version. |
| Skin editor with pencil, eraser, fill, picker, mirror, undo, layers and 3D preview. | You can now draw your own skin: open Skins and choose Edit. |
| Bumped tauri to 2.12.3. | On Windows, the launcher's window no longer goes blank after your computer wakes up. |

**Spanish is written, not translated.** Say the same thing the way a player in Latin America would: informal "tú", neutral words ("computadora", "presiona", "archivo"), and the terms the UI already uses ("launcher", "skin", "instancia"). It has its own 140 characters, and Spanish runs longer, so write it shorter rather than trimming a translation.

**The other six follow the UI's own voice.** Catalan, French, German, Italian and Portuguese speak to the player as the UI does (Catalan, French, German and Italian "tu"/"du", Portuguese "você"); Russian uses "вы" and calls instances "сборки". Take each screen and button name from that language's i18n file, word for word. Every language has its own 140 characters: say less rather than cut a sentence short. A note missing a language fails the test, so What's new never falls back to English.

## Before the pull request is ready

- `pnpm --filter release-scripts test` passes: it checks every note's slug, kind, all eight languages and their length.
- Read the note as a player would see it: `pnpm --filter ui dev:mock`, then Settings → Launcher updates → What's new, under "Next update" (or open `http://localhost:1420/?whatsNew`). Switch the language in Settings and read it in the others too. Restart the dev server after adding a note: the notes are read when it starts.
- The description says which it is: the note's text, or `Release notes: none (reason)` with a reason someone can check ("refactor, no behaviour change", "fixes a crash in the skin editor, which is not released yet").
