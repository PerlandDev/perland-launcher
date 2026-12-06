---
version: 1
slug: "ui-src-app-tsx"
primary_target: "ui/src/App.tsx"
related_targets: ["ui/src"]
---

# Launcher app shell (all screens)

- **Scope:** the whole desktop app in `ui/`: title bar, instance rail, home/instance, activity drawer, new instance, instance settings, mods, accounts, settings, first run, Browse (search, project page, install confirm).
- **Mode:** Operate. The player's task is to get into the game. Expression never hides Play, state or a familiar affordance.
- **Audience and job:** Perland/Asalith players, often 12–25, casual, many Spanish-speaking. Their job is to open the launcher, press Play and be in the game. Secondary jobs: create an instance, add mods, switch accounts, read an error and fix it.
- **Constraints:** the pinned layout from the owner's brief (full-bleed art, big Play, left instance rail, custom title bar, dark only). Generated art and avatars only: no Mojang assets, no Modrinth branding. Unbuilt features are "coming soon" or absent. Every string exists in en and es; es runs about 30% longer. Minimum window 960 × 600.
- **Memorable moment:** pressing Play. The amber button physically drops onto its brown step, the segmented meter fills block by block through plain-language phases, and the marquee dims as the game takes over.
- **Server surfaces (join by link), decided 2026-10-12:**
  - *Invite only is not amber.* The spec asked for an "amber" line, but amber only means act here. Invite only is advice, so it is info: `blue-ink` text led by a pixel lock, on a laminate plate over marquee art. Amber stays on the one lit button.
  - *The rail's server mark is not a lamp.* It is three pixel signal bars in a ground socket at the cabinet's top-right, never lime. The bar count carries the state (online 3 ink, starting 2 blue, sleeping 1 dim, offline 0 plus a coral flatline, unknown 0), and the hover title adds the word. The lime Playing LED stays a solid square at bottom-right, so shape, corner and hue all differ.
  - *One lit button per view.* Home: Play only; the server plates' actions (Copy, Use a new link) are ghost or raised. Join server: "Check link" is lit only until a server card shows, then the action row's Add server / Open / Use this link is the only amber. Instance settings: Save.
  - *Status in words.* The LED (lime OK, blue starting, coral offline, hollow sleeping/unknown) always rides its word.
- **Servers screen (public server list, #50), decided 2026-10-17:**
  - *Cards, not rows.* The spec asks for a card grid, so this is the one place servers are boxed: flat `panel` tiles, nothing lit at rest.
  - *Play lights per card.* Each card's Play is raised at rest and turns amber only while its card is hovered or focused; the grid never shows two lit buttons.
  - *Filters are keys, not a form.* Sort and the filters are small select keys and a pressed-key toggle in one wrapping row, so at 960 × 600 the first row of cards stays in view; a set filter sinks with the lime lamp.
  - *Closed is calm.* An Engine with the list off reads "isn't open yet" in the flat empty slot: no coral, no alert, no Retry.
- **Server news (#51), decided 2026-10-17:**
  - *A line, not a feed.* One quiet flat key under the card's head and under Home's status plates; Play stays the only lit button and the card's Play still lights on card hover only.
  - *Unseen is info.* The new mark is the blue square lamp of the update plate, never amber, with "New" in the accessible name and on the post in the dialog.
  - *Nothing when there's nothing.* News off, no posts, offline or rate limited render no line, no empty box and no error; only the dialog's Show more may say it failed.
- **Create a server for friends (#49), decided 2026-10-17:**
  - *The entry is a slot, not a banner.* The flat empty slot with one line and a raised key; the reason line takes the same slot when creating isn't possible. Nothing lit.
  - *Three steps, one dialog.* The heading names the step; no stepper or numbers. Each step has one lit button (Create, then Play now); the link sits in a well with a ghost Copy.
  - *The owner card is the same tile.* Warnings are coral-diamond sentences under the head, not a banner; the status words replace the readout's word; Delete server is a danger item in the card's ⋯ menu behind the standard confirm. Play stays the only amber.
- **Minecraft link (#52), decided 2026-10-17:**
  - *A row, not a screen.* A second `panel` under the profile in the signed-in Perland card, built like it: a 40px `raised` plate (a pixel link icon in `ink-dim`), the 700-weight title over one `ink-dim` line, and the action at right. Absent when signed out or the stats add-on is off.
  - *Nothing lit.* Link, Copy command and Get a new code are raised; Unlink and Cancel are ghost. Accounts' one primary is Add Microsoft account.
  - *The code is a readout.* Bungee 1.5rem in a recessed `well`, tabular, with the countdown ("Expires in 9:41") in `ink-dim` tabular beside it; the command sits in the sentence as a mono `inline-code` chip. The code block lines up with the text column, its buttons on their own row below.
  - *Linked is a fact.* "Linked to **Steve**" with the name in 700 `ink`: no lime lamp or badge.
- **Server stats (#52), decided 2026-10-17:**
  - *A fact, not a stat.* On a server card, "12 achievements · 1 day 6 h played" is one plain 0.875rem `ink-dim` tabular line under the news line, the game line's voice: no icon, number styling, lamp or badge. Play stays the card's only key that lights.
  - *Home counts, the card times.* Home's plate says only "7 achievements": the news line's laminate plate with a 1rem `ink-dim` pixel trophy and `ink` text, never amber or lime. The version line keeps the local time played, so Home never shows two different playtimes.
  - *Nothing when there's nothing.* Signed out, not linked, the add-on off, or no achievements (and under a minute on the card): no line, no plate.
- **Medals and achievements (#32), decided 2026-10-21:**
  - *Medals are pictures.* A pixel octagon on a dirt ribbon in an art palette of four metals (copper, iron, gold, diamond), never the role hues; the tier is also a word. Locked is a sunk `ground` slot with a dim emblem.
  - *One case, not cards.* All medals share one `panel` in two columns (on Accounts then, on the Profile since 2026-11-12); progress is the blue block meter. Nothing lit; Add Microsoft account stays the primary.
  - *The facts open the list.* The card's stats line and Home's plate stay flat facts that raise on hover and open the achievements dialog; Accounts lists the servers as flat rows. Earned is a lime check (OK) and not yet is a dim lock, each also in words.
  - *Calm when off.* Without Perland's stats only the local time medal shows; not linked, the server medals show locked under one line.
- **Instance actions without right-click (#62), decided 2026-10-17:**
  - *One list.* Home's ⋯ key, a right-click on Home or a rail cabinet, and the wide rail's ⋯ key all show the same list; nothing lives only behind a right-click.
  - *The first two in the open.* Change image and Instance settings are raised keys at Home's top right, never lit; Play stays the only amber.
  - *Quiet on the rail.* Wide rows get a ghost ⋯ on hover, focus or selection (always on touch); compact cabinets keep only the right-click, since Home's keys cover them.
- **Manage server link (#63), decided 2026-10-17:**
  - *One dialog, nothing lit.* The join card set bare on the dialog's panel, the invite and the address as well copy rows, a ghost Unlink and raised Change link and Close. Play keeps the room's amber.
  - *Unlink says what stays.* The standard confirm with the coral Unlink; its body names what is kept (worlds, mods, settings) before what stops.
- **Crash doctor (#87), decided 2026-10-21:**
  - *The cause is the title.* A recognised crash names itself and the mods in one 700-weight sentence, with the next step under it in `ink-dim`; an unknown crash keeps the old card word for word.
  - *Fixes are a row, one raised.* The core orders the fixes; the first shown is a raised key, the rest ghost, then Copy for support and Details as ghosts. Nothing is amber, so Play is still the next step after a fix. Room is left for more kinds (undo last update's "Go back to how it was").
  - *Absent, not disabled.* A fix the launcher can't do here (a mod not on Modrinth, a pack's own mod) isn't shown, and the missing mod is named as Modrinth names it once found.
- **Share an instance (#83), decided 2026-10-21:**
  - *Choices are rows, not a form.* The mods page's file rows with a toggle each; the name is the toggle's name. Worlds start off.
  - *Embedded is a fact.* What isn't on Modrinth is a plain sentence in the Mods row, seen before saving; never coral, never a warning.
  - *One lit key.* Save file… is the dialog's only amber; only the body scrolls, so it and the size beside it stay in view at 960 × 600.
- **Play this with friends (#83), decided 2026-10-21:**
  - *Share's rows, without toggles.* What the server gets (Mods with the memory line, Settings) as the same file rows; a server takes what it can and nothing is chosen.
  - *A refusal is seen first.* Mods not on Modrinth, or mods heavier than a free server, are one coral line right under the intro, and Create is the flat disabled key: here it is a fault, unlike Share's embedded mods.
  - *Same ending as Create a server for friends.* The creating and ready steps are the shared ones, so Play now stays that step's one amber.
- **Free server settings, decided 2026-10-21:**
  - *Options is a fact until opened.* A seam row under the name that reads what the server gets ("Survival, Easy, up to 10 players"); untouched sends nothing. No lamp, no badge, nothing lit: Create stays the dialog's one amber.
  - *Existing parts only.* The New instance version select, the kind's segments, the Settings switch rows and the standard fields; a locked choice is a disabled select with a one-line reason, not a hidden one.
  - *Every instance, one item.* Vanilla says its version in a sentence (old alphas and betas get one coral line and no Create); a Modrinth pack says it runs as published; other modded instances keep the mods check.
- **Create a server on a team, decided 2026-10-21:**
  - *Where is the first segments row.* "Your free server" (while the player can make it) then each team by name, the kind's pressed key with the lime lamp; nothing shows when the free server is the only place. The team path never says "free".
  - *Existing parts only.* Server type as segments, the New instance Minecraft version select with Show snapshots, a loader version select, Memory as a short tabular select, then the name and the same Options (20 players by default). Create stays the one amber.
  - *A plan lock is advice.* Manage's blue lock line with a raised Upgrade under the field; the field stays changeable, since another choice may be in the plan.
  - *The end is Manage.* No invite step: "Your server is ready" with Manage lit; made without room, one plain line says so and how to start it.
- **Back to Home (#79), decided 2026-10-21:**
  - *Every screen frame has a way back.* Settings, Accounts, Servers, Join server and Browse from the rail get the ghost back key that Mods, Instance settings and New instance already had, in the same place before the title. Nothing new is lit.
  - *Alt+Left, not Escape.* Alt+Left is the browser's and other launchers' back. Escape already closes dialogs and menus and cancels a rail drag, so one press too many would throw the player off the screen. Alt+Left does nothing in a text field (the caret's) or under an open dialog.
- **Continue where you left off (#86), decided 2026-10-21:**
  - *A key, not a hero.* A standard raised key (md, never lit) in Play's column, directly above Play and right-aligned to it; Play stays the room's only amber.
  - *The verb stays, the name gives.* "Continue" in 400 `ink-dim`, then the world or server name in 650 `ink`, truncating inside a key no wider than Play (17.5rem). The full "Continue: name" is the accessible name and tooltip. A pixel map marks a world, the server glyph a server.
  - *Nothing when there's nowhere.* No place, a deleted world, a server off the list, a gone Perland server or a version that can't open a world: no key, no message. It steps aside while the instance runs, and is disabled with Play when there's no account.
- **No-account link above Play (#116), decided 2026-11-02:**
  - *The reason before the keys.* With no account, the sign-in key ("Sign in to play", or "Add an account to play" in dev builds) heads Play's column: above the Continue key when it shows, otherwise directly above Play. It reads before the keys it explains, and Play's foot lines up with Mods & packs. It is a standard raised key like Continue (md, never lit, `ink` words, no underline), led by a pixel door (dev builds: a user-plus); Play keeps the only amber.
- **Microsoft sign-in, decided 2026-10-27:**
  - *One shared key.* First run, the Profile and the sign-in prompt draw the same `MicrosoftSignIn`: why line, one amber key, then Perland's browser step (status line, ghost Cancel). It replaces the "coming soon" tile; no Microsoft logo.
  - *Approval is advice, after a real attempt.* Every press runs the whole chain and lists its five steps; Minecraft's "not approved yet" shows on its step as `blue-ink` with a pixel clock and a `blue-ink` line, never coral, and the key keeps its name. Nothing about approval shows before a sign-in. A real failure is the coral diamond on its step and the coral line under the key, never a toast.
  - *One amber per surface.* Sign in with Microsoft is the Profile's one lit key and Add Microsoft account the Add an account dialog's; Add offline account is raised.
- **Account kind in the list (#157), decided 2026-11-07:**
  - *Every row says its kind in words.* Under the name, one 0.875rem `ink-dim` line, "Microsoft account" or "Offline account", like the Perland card's second line. It replaces the offline-only badge, so a Microsoft row never reads as the bare one.
  - *No Microsoft logo, no grouping.* The words carry the kind; the list keeps one order. A Microsoft account's skin face helps, but a default skin or a failed fetch keeps the generated face, so the face never carries the kind alone.
- **Places and the Profile (owner's choices), decided 2026-11-11 and 2026-11-12:**
  - *Every place has a name.* Skins, Servers, Browse and Achievements were bare icons (the title bar, the rail's foot). They are named tabs in the title bar, after the mark: Skins, Servers, Mods & more, Medals and achievements. The first build put them at the top of the rail; the owner moved them on 2026-11-12, because the rail's room belongs to the instances.
  - *Browse is Mods & more.* The owner asked for a name and a glyph players recognise: the tab and the screen's title read "Mods & more" under the box that already means mods on Home. The magnifier is left to mean "find".
  - *A finder only when the list is long.* From seven instances the rail offers a search by name (a field wide, a key narrow). Fewer, and it isn't there.
  - *Tabs are title-bar text, not keys.* Flat at rest, never lit, no step. The open one is pressed into its slot with the lime lamp, like a chosen segment; on an instance's own screens none is open and the rail marks the instance.
  - *The Profile, not a second home.* The first build had a Lobby ("Home") showing the skin, the busiest servers, the Browse kinds and the medals. The owner found it repeated the tabs, so on 2026-11-12 it became the Profile: everything about the player on one page (their figure and skin, their accounts with the Perland account first, a look at their medals), opened from the account in the title bar. It took in the Accounts screen. Medals and achievements keeps its own screen and tab, so the Profile is not overloaded: the Profile shows the latest medals and what is next, with a key to the rest (the owner's choice from three options).
  - *What is missing is said first.* Signed out of Microsoft or Perland, the Profile is headed by Finish setting up: a done line for who is playing, then a step each for what is still to connect, with its reason and its key. Sign in with Microsoft is the page's one lit key; Continue with Perland is raised. A step goes when done and the panel goes with the last (the owner chose this over prompt rows in the account list and over prompts beside the skin and the medals).
  - *Arrivals glide, and the player may choose.* A move to a place plays a short entrance and nothing is built again. The owner saw both and chose Smooth (eased fades and slides) as the default: the one eased chrome, while controls still press in snapped steps. Settings also offers Arcade (an instance powers on, a screen drops like a shutter, all in snapped frames) and Off.
- **Unresolved:** final faces (candidates: Bungee-family signage display for marquee names; Atkinson Hyperlegible Next for body, chosen for legibility with young and non-native readers); exact neutrals; the vector redraw of the land-plot mark.

## Direction contract

THESIS: Every instance is an arcade cabinet. Its generated landscape is a backlit marquee, and Play is the one lit button you press. The app refuses the category default of a navy gradient, rounded cards and a glowing blue button.

OWN-WORLD: A warm laminate-black ground. The four land-plot hues have roles: amber means act (Play), lime means running or OK, coral means stop or fault, blue means info or progress. Dirt brown is the step under every raised control: hard offset under-layers, never blurred shadows. Corners are pixel-stepped from the mark. Five control states: raised, pressed, lit, recessed, fault. At rest only Play is lit.

STORY: The player sees their instance lit up, understands it's ready, presses Play, watches honest progress with real MB figures, and is in the game. Errors tell them what to do in their own language.

FIRST VIEWPORT: The custom title bar is a thin strip on top, carrying the launcher's places as named tabs (Skins, Servers, Mods & more, Medals and achievements), with the account at its right end opening the Profile. A rail of authored plot icons runs down the left in the player's chosen width: compact 72 px of icons, or wide 240 px where each cabinet is a plate with its name and status word; the rail key at its top switches them and settings remember it. The marquee art fills the rest. The instance name is huge at lower left, with version and loader beneath it (when Home is under 55rem wide, as with the wide rail at 960 px, the name takes its own row and the controls sit beneath it at the right). The amber Play button, about 280 × 88, sits on its step at lower right, with Mods and ⋯ beside it as secondary controls. The activity drawer handle sits on the bottom edge.

SIGNATURE / MOTION: Play's press travel lands in 2 steps of 90 ms. The segmented meter fills by blocks with tabular readouts. In attract mode the marquee drifts in slow parallax and stops under reduced motion. State changes snap; they never ease. The one exception, since 2026-11-11, is how a place arrives: Smooth by default, Arcade (stepped) or Off in Settings.

FORM: Arcade Cabinet, position 3 of the ordered grounded list; seed key c94af540.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
- **All instances (many instances), decided 2026-12-06:**
  - *The rail keeps what you play.* Only once the cabinets would overflow the rail (measured, never to hide nothing): pinned (first four by default), then up to three last played as room allows, then one quiet All instances key. The key is a ringed slot, never lit; open, it takes the lime lamp like a place tab.
  - *Tiles, because instances are cabinets.* All instances shows each instance's own marquee on a flat tile; nothing lit at rest, Play lights per tile under the pointer only.
  - *Pinning is a chosen state.* The bookmark key sinks with the bookmark in lime; amber stays on Play.
  - *Absent, not faked.* No groups or bulk delete: the mockup's groups don't exist in the launcher, so they aren't drawn.
