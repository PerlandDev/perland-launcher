# Notification bell

Status: draft for approval, 2026-12-06.

## Why

The launcher tells players about new things in four different places: a line in the Activity bar when an update is
ready, the What's new dialog after an update, a news line on each instance's Home, and nothing at all when a medal
is earned. A player who doesn't open the right screen at the right moment misses them. The bell gathers launcher
updates, server news and new medals in one place in the title bar, so "what's new for me" has one answer.

At the same time **Medals and achievements** leaves the title bar's places: the Profile already leads there (its
medals overview), and Quick jump still reaches it.

## Goals

- A bell in the title bar, between the account and the brush (Personalize), with a dot while something arrived since
  the player last opened it.
- One panel listing a launcher update that is ready, server news, and medals earned, newest first.
- Each row leads to the thing itself: Restart now, the server's news dialog, the medals screen.
- Read state agrees with the rest of the launcher: reading a server's news on its Home clears it in the bell, and the
  other way round.
- The Medals and achievements tab is gone; the screen and its route stay.

## Non-goals

- Desktop (OS) notifications.
- A stored inbox or history beyond what the sources already hold.
- Any other kind of notification (friends, crashes, downloads), and any engine change.

## Anti-goals

- A dot that never goes out, or that lights for things the player has already seen elsewhere.
- A flood on first use: medals earned before the bell existed are not "new".
- Background work that slows the launcher: news is read at the cadence Home already uses.

## Approaches

- **A. Derive the panel from what the launcher already tracks (chosen).** Update state from `useUpdate`, news from
  `serverNews` per instance with an invite (read every 5 minutes in the background, `staleTime` as today), medals
  from `earnedAt`. Read state reuses `news-seen.json` for news; one new marker for the bell itself. Smallest piece,
  no second truth.
- B. A Rust inbox in launcher-core that records items with per-item read state and history. Survives after the source
  forgets an item and could feed desktop notifications, but needs a new store, new commands, polling in Rust and a
  second news "seen" kept in step. Not now.
- Dropped: a bell that only shows counts and links; it adds a click and tells nothing.

## Design

**Bell key.** A `tb-btn` with the pixelarticons bell (or the nearest glyph in the set), placed after the account
button and before `BrushKey`. Not in the minimal bar. While anything in the panel is newer than the bell's marker it
carries the blue `tb-new` lamp, like the brush, and its name says so ("Notifications, new"); a number is not shown.

**Marker.** `perland.bellSeenAt` in localStorage, the time the panel was last opened, with an in-session fallback like
`personalizeSeen`. Missing on first run: it is set to now the first time the launcher reads it, so nothing earned or
posted before is "new". Opening the panel moves it to now, which puts the dot out.

**Panel.** Opens under the bell, right-aligned, about 22rem wide, closes on Escape, a click outside or choosing a
row; focus moves into it and returns to the bell. Rows, newest first, with the update pinned on top:

- *Update ready* (`update.state === 'ready'`): "Perland Launcher {version} is ready" and Restart now (off while a game
  or install runs, with the reason in text, as `UpdateNote` does today).
- *Server news*: one row per server with posts in the window, its name and the newest post's line (the same words as
  `NewsLine`), "and N more" when several; a blue square while the server has posts newer than its seen marker.
  Choosing it opens that server's `NewsDialog`, which marks it seen as today.
- *Medal earned*: one row per medal whose `earnedAt` is in the window, its name and tier from the medals words, a blue
  square while it is newer than the bell marker. Choosing it opens the medals screen.

The window is the last 14 days, so a just-seen item stays listed for a while. Empty: one quiet line ("Nothing new").
Offline or a news read that fails: that server is simply absent, never an error.

**Background news.** A small reader mounted with the bell runs `useServerNews(invite, true)` (or `useQueries`) for
every instance with an invite, sharing the query keys Home uses, so Home and the bell read one cache.

**Activity bar.** The update line moves into the bell: `UpdateNote` is removed from the Activity bar. *(Builder's call
to confirm with the owner, see below.)*

**Places.** The `achievements` entry leaves `Places.tsx`; `placeOf` no longer marks it; tests updated. The route, the
screen, the Profile link and Quick jump stay.

**Words.** Every new string in `en.json` and `es.json`. A release note in `release-notes/` (kind: new feature).

**Styling** goes through the `/impeccable` skill, in the launcher's existing title-bar and menu grammar.

## Left to the builder

The glyph, exact spacing, panel component (reuse `Menu` positioning or a small popover), test layout, and how news
rows get the instance's name and art.

## Calls made without asking

- The update line leaves the Activity bar and lives in the bell.
- The dot is "new since you last opened the bell", not "unread", so opening the bell always puts it out.
- A 14-day window; no counts on the key.
- First-run marker set to now.
