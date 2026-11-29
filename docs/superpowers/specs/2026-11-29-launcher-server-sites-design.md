# Server sites in the launcher: a proposal

Date: 2026-11-29. Status: **proposal for the owner's review, nothing built.** The
mockups in `2026-11-29-launcher-server-sites-mockups/` are static pictures
(`mockups.html` and its `screenshots/`), not wired into `ui/`.

The owner asked for designs, not production code, and said not to ask questions
this round. Every call below is the designer's. Calls are marked **(call)** and
collected in "Calls I made" so they are easy to overrule.

## Final direction (owner's choice, 2026-11-29)

The owner reviewed the three directions and chose **a mix of all three, led by
the Server Room**. In the owner's words: the Server Room is the favourite. People
should "be able to see more when they add a server or link an instance to a
server like seen in the lobby". The Companion's preview of servers with a site
is "really good", and expanding it to the full-screen Server Room is "perfect".

The final direction keeps everything under "The recommended design" below and
changes where the server's space appears. Each piece has one job:

| Piece | Where | What it does | Mockup |
|---|---|---|---|
| **Preview** (from B) | The Servers place: Your servers and Public servers | Selecting a card opens a 400 px preview on the right (340 px at 960 × 600). For a server with the launcher site it shows the banner, crest, player count, tagline, the next event (ringed in the server colour), three store packages, the latest news, and **Open full site** with Play. Arrow keys move between cards and the preview follows. Escape closes it. | `D1`, `D1n` |
| **Plain preview** | Same, for a server without the site | The same panel in the launcher's own look: crest, status, address, about, news, "Support … → Open the store" (web) and Play. No banner and no Open full site. It is complete, not locked. | `D2` |
| **Server Room** (C) | Full screen under Servers | **Open full site** expands the preview into the Room: the preview's banner grows into the Room's header, the same art in the same place, so the move reads as one object getting bigger (call: a 180 ms stepped grow, and an instant cut under reduced motion). Back, or Escape, returns to the list with the preview still open on that server. | `C1`–`C6` |
| **Lobby join** (from A) | Adding a server from an invite, and linking an instance | The join screen becomes the server's lobby. The marquee shows the server's art and name ("You were invited to" or "Link an instance to"). "What's waiting for you" shows the next event, community, latest news and one package. The plate on the right keeps today's join facts (game, mods, download size, auto-update, and for a link what changes) with **Add Emberfall** or **Link instance** as the one lit key. | `D4`, `D4n`, `D5` |
| **Lobby Home** (from A) | The linked instance's Home, right after adding or linking | A **Welcome to Emberfall** board on the marquee: next event, latest news, one package with its seller, **Open site** and **Got it**. Store, Events and Community keys sit top right and open the Room on that tab. Play stays the only lit key. | `D6`, `D6n` |
| **Home at rest** | Later visits | The board folds away. One plate under the name carries the next event ("Nether siege in 2 h 14 min"), and one **Emberfall site** key sits top right. | `D7` |
| **While you wait** | Home, while Play prepares | Unchanged (C9). | `C9` |

Rules for the Lobby moments (calls):

- The welcome board shows on the first three opens of the instance after adding
  or linking, or until **Got it**. It comes back once when the server publishes a
  new event, as a single "New event" line, not the full board.
- Only servers with the launcher site get the art, the board and the Room keys.
  Adding or linking any other server shows today's join screen. Its Home is
  today's Home with the server's news line.
- Nothing in a Lobby moment is lit except Add, Link or Play. The board is a
  panel, never a second lit key.
- The welcome board never covers the name or Play. At 960 × 600 it narrows to
  300 px and drops the package row (`D6n`).

What this changes in the plan: Task 9 (entry points) splits into the preview
panel on the Servers list, the expand into the Room, the lobby join and link
screens, and the Lobby Home board and plate. Nothing changes in the engine
needs.

## Intent

Perland server owners can now build a store page on the play site (engine
`docs/superpowers/specs/2026-11-29-store-page-builder-design.md`, PerlandEngine#696,
PerlandPanel#387). A parallel effort is turning those pages into full **server
websites** (events, news, staff, patch notes) and putting premium themes and
features behind paid plans.

This proposal asks what that site becomes **inside Perland Launcher**, for the
servers whose team unlocked it: a server's own branded space, carrying its theme
over, with its events and news, its ranks, a safe way to buy, its supporters and
a call to join. The launcher is where players already are just before they play,
so it is the highest-intent place a server can meet them, and the place a
server's identity can matter most.

## Goals

1. A premium server gets a **branded space** in the launcher that feels like its
   own place, and every server, paid or not, still feels at home.
2. **Buying is safe** from a desktop app: Stripe Checkout in the system browser,
   never an embedded webview, with the receipt coming back to the launcher.
3. The server's **theme carries over** from the play site without breaking the
   launcher's own look (DESIGN.md, "The Arcade Cabinet").
4. **Trust** is built in: owner content is only text and Perland-processed
   images, the seller is always named, and refunds and reports are one step away.
5. Works with the **keyboard**, a **screen reader**, and in **English and Spanish**.

## Non-goals

- Owner HTML, CSS, JavaScript, fonts, embeds or webviews of any kind.
- A launcher-only page builder. The launcher reads the engine's page document and
  a few launcher fields, and the panel keeps editing them.
- Paid ranking. A premium server never moves up the public server list for paying.
- A basket, coupons or gift cards (the store design leaves them out too).
- Selling Perland's own plans in the launcher.

## Anti-goals (a failure even if it works)

- A server page that could pass for Perland, Stripe or Mojang, or that hides who
  is selling.
- An unpaid server that looks broken, greyed out or "lesser" next to a premium one.
- Anything that lights a second thing next to Play, or puts amber on a heading or
  a selection (The One Lit Button Rule).
- Buyer protections (receipts, purchases, cancelling, reporting) behind a paywall.

## Research

The full notes are in "Research notes" at the end. In short:

- **Steam** keeps the store page chrome fixed and gives developers one subdued
  background slot. Steam processes that image itself, and sale pages get more
  room only for approved events. Purchases happen in Steam's own overlay, never
  in a UI the game draws. Events are typed, dated and moderated, and they surface
  in the Library.
- **Modrinth** (server projects, 2026) shows uniform listings: icon, gallery,
  body, a live count, "verified plays" counted from real launcher joins, and a
  one-click join that installs content. It has no custom theming and no paid
  placement.
- **CurseForge** has a Servers tab built around hosting and a "sponsored" pilot
  for projects whose label players can miss.
- **Lunar / Badlion** feature partner servers in Quickplay with a logo, a banner
  and a colour, on criteria they do not publish. Lunar's open "server mappings"
  registry is the auditable part.
- **Minecraft server lists** sell starred "sponsored" top slots, and free entries
  rank by votes. Bedrock's featured servers are partners only.
- **Tebex / CraftingStore** let servers theme their stores completely. Tebex is
  merchant of record, so its name is on the receipt. Fully themed stores are
  exactly what makes lookalikes possible.
- **Roblox** experience pages use fixed tabs (About, Store, Servers, Events), so
  every game's page navigates the same way.
- **Discord** server shops give a server one accent colour and one hero asset as
  its whole branding, and they state who sells.

What to take: fixed chrome with a few branding slots (colour, art, icon), the
same tabs everywhere, typed and dated events, "sold by" next to every buy, and
payment in a surface the seller cannot style. What to avoid: paid ranking, full
theming, refund rules that change by product with no word at the point of sale,
and a purchase UI the seller styles.

## The launcher today (what this builds on)

- **Servers** (title-bar place): Your servers (`/api/v1/player/servers`) and Public
  servers, as cards with an icon, the game line, a player count, the next news
  line, and Play. Joining goes through an invite (`JoinServer`), and the instance
  then stays linked to the server.
- **Home** is the linked instance's marquee, with Play lit.
- **Server news** already shows on cards and in a dialog.
- **Medals and achievements** include Perland account and server medals.
- **Profile** holds accounts and the Perland sign-in. A launcher device token
  (`plt_…`) is accepted by the store checkout and by `/player/purchases`.

## Approaches (three directions)

I listed seven ways to structure the space, ordered them, and used Impeccable's
surface roll to pick three to compare. The roll ran **degraded** (offline, no
challengers): it dealt my own candidates 7, 3 and 1. The four I did not mock up:
a store dialog only, store rows that expand inside the server list, the site
shown only during loading, and the Home marquee alone.

### A. The Lobby: the linked instance's Home becomes the server's lobby

Screenshots: `A1.png` (1280 × 800), `A2.png` (960 × 600).

The Home of an instance linked to a premium server paints the server's art on
the marquee, framed in the server's colour. Store, Events and Community keys sit
top right, and a "Tonight on Emberfall" board shows the next event, the latest
news and one package. Play stays lit at lower right.

- **For:** zero navigation. The server is right where the player presses Play,
  and it is the most "game client" option.
- **Against:** Home is the launcher's calmest screen and the instance's own. A
  board on the marquee competes with Play and the name: at 960 × 600 the board
  and the name collide, and the plates wrap. It only works for players who
  already joined, and a store needs more room than a board, so it needs another
  surface anyway.

### B. The Companion: a side panel docked to any server surface

Screenshots: `B1.png`, `B2.png`.

A 380 px panel opens from the server's card ("Site"), from Home and from the
join flow. It has a small banner and three tabs (Store, Events, Community) with
a compact package list.

- **For:** reachable from everywhere, and the page underneath stays in place.
- **Against:** 380 px is a phone column inside a desktop app. Package pages,
  rank comparisons and the buy step are cramped, and at 960 × 600 the panel
  takes a third of the window. The theme becomes a sticker on the panel's top
  edge, and "premium" feels like a widget rather than a place.

### C. The Server Room: a full screen of the server's own, in its own room (recommended)

Screenshots: `C1.png`–`C10.png`, narrow `C1n.png`, `C2n.png`, `C3n.png`,
Spanish `C1es.png`, `C1nes.png`.

Opening a premium server (from its card, Your servers, an invite or Home's "…"
menu) opens the **Server Room**: a screen under the Servers place. On top is a
marquee header with the server's art, framed by a T-molding in the server's
colour, the server's crest, its name in Bungee with the server's colour in the
shade, its tagline and the live player count. Under it are four fixed tabs:
**Home, Store, Events & news, Community**. The Room's own area takes the
**launcher room nearest the server's play-site theme**, while the title bar and
the rail keep the player's room. The server is a guest cabinet inside the
player's arcade.

- **For:** room for a real store (grid, package page, comparison), events and
  news. The same tabs on every server, so players learn them once. A clean place
  for trust framing. It reuses the launcher's screen frame, tabs and panels. It
  degrades into today's server page for unpaid servers.
- **Against:** one more screen to build. Players who never open a server's page
  miss it, which the Lobby borrowing below fixes.

### Recommendation

**C, the Server Room, plus two borrowings:** A's "while you wait" card on Home
(only while Play prepares, dismissible per server: `C9.png`), and B's quick
"Site" key on the server cards. This puts the server's space where its content
fits, keeps Home's marquee and the One Lit Button Rule intact at rest, and still
meets players in the waiting moments.

## The recommended design

### Where it lives

| Moment | What the player sees | Mockup |
|---|---|---|
| Servers place | A premium server's card shows its banner art in the card's icon slot and a raised **Site** key beside Play. Order and size are unchanged: no paid ranking. | B1 (the card treatment) |
| Server Room, Home tab | Featured package, coming events, latest news, the community goal, and Play (lit, the screen's one lit key, opening the linked instance or starting the join) | C1, C1n, C1es |
| Store tab | Category keys (All, Ranks, Cosmetics, Boosts), a 3-column package grid, Compare ranks, the "sold by" line, the price-currency line, Report this store | C2, C2n |
| Package | Art, name, tags (kind, renewal, Java/Bedrock), description, "What you get", and an action plate: price, Minecraft name (prefilled from the active account; type a friend's name to gift), **Buy for $9.99** lit (Play is not on this screen), renewal and cancel words, "sold by" | C3, C3n |
| Buy hand-off | A dialog: "Finish paying in your browser", three steps (page opened, waiting for payment, delivering), the Stripe host shown with "Open again", "sold by", and a ghost "I'm not paying now" | C4 |
| Return | The dialog turns into the receipt: paid, renewal date, delivered (3 of 3), Stripe emailed the receipt, "See my purchases", and **Play Emberfall** lit | C5 |
| Events & news tab | News articles (newest first) and events with their time in the player's time zone, "in 2 h 14 min" as words, and "Remind me" on the next one | C6 |
| Home, while Play prepares | A card from the server: the next event and one featured package, "Sold by …, not Perland", and "Hide for this server". Only while preparing, never at rest. | C9 |
| Profile | **Your purchases** (every server; cancel a subscription; receipts; deliveries still pending), and opt-in **supporter medals** (hidden unless the player turns on "Show on my profile") | C10 |
| Unpaid server | Today's server page: status, address, about, news, Play, and a quiet "Support Greenhollow" panel whose **Open the store** opens the play-site store in the browser | C7 |

### Theme carry-over

The play site has six themes (`theme.preset`). The launcher never draws them
literally (no owner fonts, no chamfers, no glass). It **translates** them:

| Play-site preset | Launcher room for the Room's area | Server colour (`--srv`) |
|---|---|---|
| Beacon | Stone | the page accent, else the team accent |
| Overworld | Forest | `theme.accent`, else the preset's own |
| Nether | Nether | same rule |
| End | End | same rule |
| Parchment | Laminate (the launcher is dark-only, so a paper theme becomes warm laminate) | same rule |
| Arcade | Night | same rule |

See `C8.png` for all six side by side.

- **What the server's colour may touch (call):** the marquee's T-molding line,
  the first layer of the name's hard shade (in place of `dirt`), the crest plate,
  the featured package's 2 px ring, the next event's ring, and the pixel rule.
  It is **never** the act hue (Play and Buy stay the player's own button colour),
  never a status, never a selection (selected tabs keep the lime lamp), and never
  text. "The Hue Has One Job" holds unchanged.
- **Contrast:** the launcher puts the server colour through the same `readableOn`
  idea the play site uses. It must reach 3:1 against the room's `ground` as a
  non-text mark. If it does not, the launcher steps it toward `ink` until it does,
  so an owner cannot pick a colour that makes the Room unreadable.
- **Art:** the marquee shows the page's hero or background image (engine
  re-encoded), cropped to the header and dimmed with a stepped scrim, never
  blurred. With no image, the launcher's own generated landscape is painted with
  the room's landscape palette and the server colour as the glow (as in the
  mockups).
- **Type:** Bungee and Atkinson only **(call)**. The server's display font from
  the play site is not loaded: identity comes from art, colour and crest, and the
  launcher stays one product. (Open question 4.)
- **Rooms and the player's choice:** the title bar, rail and activity drawer keep
  the player's room. The Room's area switches back to the player's room when the
  player turns on "Use my theme everywhere" in Personalize (call), for players
  who need a steady look.

### What the premium unlock gives (and what an unpaid server keeps)

| | No store | Store on, launcher site **not** unlocked | Launcher site unlocked |
|---|---|---|---|
| Server page in the launcher | today's page | today's page + "Support <server>" → web store | **Server Room** |
| Theme carry-over, banner art, crest | – | – | yes |
| Store in the launcher (grid, package page, compare) | – | – (web store in browser) | yes |
| Buy hand-off and receipt in the launcher | – | – | yes |
| Events & news tab | news lines (today) | news lines (today) | full tab, events with reminders |
| Community tab (goal, top supporters, recent purchases, Discord, rules, FAQ) | – | – | yes |
| "While you wait" card on Home | – | – | yes (player can hide) |
| Banner in the card's icon slot, "Site" key | – | – | yes |
| **Your purchases, receipts, cancel, report, refund words** | n/a | **yes, always** | **yes, always** |
| Place in the public server list | by its usual order | by its usual order | **by its usual order** |

The unpaid page (`C7.png`) is the page players have today, and it is complete:
status, address, about, news and Play. Nothing on it is greyed, locked or
padlocked. Players never see the word "premium". Only owners see it, in the panel.

### Buying safely from a desktop app

1. The player presses **Buy** on a package (C3). The Minecraft name defaults to
   the active account's name. Bedrock names (leading `.`) are allowed where the
   package says Java and Bedrock.
2. `launcher-core` POSTs `/api/v1/invites/{token}/store/checkout` with
   `{packageId, minecraftName}` and the device token as `Authorization: Bearer
   plt_…`, so the purchase is recorded to the player's Perland account. It gets
   `{url, receipt}`.
3. The launcher checks that `url` is `https://checkout.stripe.com/…` (an
   allowlist, refusing anything else) and opens it in the **system browser**
   through the opener plugin. There is no webview, and the launcher never sees
   card details.
4. The launcher shows the hand-off dialog (C4) and polls
   `GET /api/v1/invites/{token}/store/receipts/{receipt}`, every 3 s for the first
   2 minutes, then every 10 s, for at most 30 minutes, and only while the dialog
   is open. "Open again" reopens the same URL.
5. **Return:** Stripe's success URL is the play-site receipt page (today
   `<INVITE_BASE_URL>/<token>/store/receipt/<receipt>`). With the engine change
   below, that page says "Payment done. Go back to Perland Launcher", and may
   offer a `perland://receipt/<receipt>` link that focuses the launcher. The
   launcher never relies on the deep link: polling alone completes the flow.
6. When the status is `paid`, the dialog becomes the receipt (C5) and follows the
   deliveries (`pending / done / failed`). A failed delivery says "The server
   hasn't delivered it yet. Its team can resend it.", in `blue-ink`, as info,
   not as a fault.
7. Closing the dialog early ("I'm not paying now") stops polling. If the payment
   completes later, it shows in Profile → Your purchases. A checkout never paid
   leaves no trace (the engine already leaves it out).

Tokens are never logged. The receipt token is a capability, so it is kept in
memory only and redacted in logs. Errors are `LauncherError`s with new stable
codes (`store_package_unavailable`, `store_checkout_url_refused`,
`store_receipt_timeout`, …) translated in both languages.

### Trust and safety

- **Owner content is text.** Every owner string is drawn as text (React text
  nodes, never `dangerouslySetInnerHTML`, no Markdown for store text). A line
  starting `- ` becomes a list item, the store's existing rule. Bidi and control
  characters are stripped, as the play site does.
- **Images** are only the engine's re-encoded store images, fetched by
  `launcher-core` with a size cap and cached by id (the ids are immutable).
- **Links** (Discord, the page's links section) show their host beside the
  label and open in the system browser, as project-page links already do.
  Perland, Stripe, Mojang, Minecraft and Microsoft hosts are refused (the
  engine's allowlist).
- **"Sold by <team>, not Perland"** appears on the store, on every package page,
  on the hand-off, in the while-you-wait card and in Profile, always in the
  launcher's voice (`blue-ink` info line), never owner-styled.
- **Fixed chrome:** the owner cannot change the tabs, the hand-off, the receipt,
  the sold-by line or the report link. The Room's header always shows the
  launcher's back key and the player's own title bar.
- **Report this store** (Store tab and package page) posts the existing
  `/store/report` with the same reasons as the play site (pay to win, scam,
  inappropriate, other), plus `source: launcher` once the engine adds it.
- **Refunds:** the words "Refunds come from the team" sit next to every buy.
  Profile says "A problem with a purchase? Ask the server's team first." Stripe's
  emailed receipt names the seller.
- **Kids and spending:** many players are 12–25. Prices are always shown with
  what renews and when, a subscription says "Cancel any time from your Profile",
  and Buy is never a one-press action from a list (the package page comes first).
  Whether to add a spending confirmation for younger players is open question 6.
- **Supporters:** top supporters and recent purchases are public on the play site
  today. The launcher shows them only on the Community tab, the same names the
  web shows. Profile supporter medals are private by default.

### Accessibility, keyboard and languages

- The tabs are a `tablist` with arrow keys, Home and End. The package grid is a
  list of links, and Enter opens a package. The hand-off is a modal dialog with
  focus on its heading, and Escape means "I'm not paying now" only after it
  confirms. The Room keeps Alt+← back.
- Status never relies on colour alone: the player count has its lamp and words,
  deliveries have a check, clock or diamond with words, and countdowns are text
  ("in 2 h 14 min") with an `aria-live="polite"` update at most once a minute.
- Reduced motion: no marquee parallax in the Room, and the hand-off's waiting
  lamp is steady.
- Every launcher string is in `en.json` and `es.json` (neutral Latin American
  Spanish, "tú"): "Lo vende Ember Collective, el equipo de Emberfall, no Perland."
  Owner text stays in the owner's language and is tagged with `lang` from the
  page's language field (engine need 6). Prices are formatted with `Intl` in the
  player's locale and the store's currency.
- Narrow window (960 × 600): the header drops to 150 px and the name to 36 px
  (C1n, C1nes), the package page's art shrinks (C3n), and tags never wrap
  inside themselves.

## What the engine would need (engine first)

Nothing here is built. In order:

1. **Entitlement.** Add a plan feature for the launcher site (for example
   `launcherSiteAllowed` on `ResourcePlan`, with a per-team override like
   `storeFeeBasisPointsOverride`), checked at read time like stores
   (`plan_feature_locked` for owner writes). It should be its own switch, not
   implied by any theme, so the plans can bundle it however the pricing work
   decides.
2. **A flag where the launcher looks first.** Add
   `site: {launcher: bool, preset, accent, crestVersion, bannerImageId}` to the
   invite's pack read that the join preview uses (`GET /api/v1/invites/{token}/pack`),
   to `/api/v1/player/servers`
   entries and to the public server list entries, so cards can show the "Site"
   key and banner without fetching every store. Add `launcher: true|false` to
   `GET /invites/{token}/store`, and have the public store read answer the same
   for players either way.
3. **Launcher fields on the page document** (a `launcher` block, validated like
   the rest; editable in the panel's editor):
   `{bannerImageId (wide, at least 1920 × 480), tagline (line 120), featuredPackageId, whileYouWait (bool, default true), tabs: {community: bool}}`.
   Without it, the launcher falls back to the hero section's image, title and
   tagline.
4. **Events.** The server-website work should give events a typed, dated
   resource: `GET /api/v1/invites/{token}/events` with
   `{id, title, startsAt, endsAt, kind, text, imageId}`, the same text rules and
   public filtering. Until then the launcher shows `announcement` sections with
   `endsAt` as events, plus server news.
5. **Checkout return for the launcher.** Add `returnTo: "launcher"` on checkout:
   the success page reads "Payment done. Go back to Perland Launcher" with an
   optional `perland://receipt/<receipt>` link. Also record `source: launcher` on
   the purchase and the report, for the owner's numbers and moderation.
6. **Content language.** Add `page.language` (`en`, `es`, …) so the launcher can
   tag owner text and say "Written in English by the server" to a Spanish player.
7. **Image sizes.** Optionally add `?w=` variants (320, 640, 1280) on public store
   images, so cards and thumbnails do not download 2400 px originals.
8. **Reminders (later).** "Remind me" can be local first (the launcher schedules
   an OS notification). Cross-device reminders would need a player events
   subscription.

Already in the engine and reused as is: the public store read, package images,
checkout with `plt_` tokens, receipts, reports, `/player/purchases` and its
cancel, and the 15 s cache on the public read.

## Premium split I suggest

- **The launcher site is a premium feature of its own**, included in the top
  paid plan and offered as an add-on to Medium. Small and Free do not get it.
  Stores already need a paid plan, and the launcher Room is where a store earns
  more, so it belongs with the plans that sell.
- **Not premium, ever:** buyer protections (receipts, Your purchases,
  cancelling, reporting, refund words), the unpaid server page, server news
  lines, the public list order, and joining.
- **Premium themes from the play site carry over by mapping** (the table above).
  A premium-only play-site theme maps to the nearest room. It does not unlock
  extra launcher theming.

## Calls I made (overrule freely)

1. Direction C with A's while-you-wait card and B's "Site" key.
2. The Room takes the nearest launcher **room**. The title bar and rail keep the
   player's.
3. The server colour gets a short list of jobs (molding, name shade, crest,
   featured ring, pixel rule) and is never the act hue, a status or text.
4. No owner fonts. Bungee and Atkinson only.
5. Buy is the act hue on the package page (the screen's one lit key). On the
   Room's Home, Play is the lit key and packages are raised.
6. Polling the receipt is the return path. The deep link is a convenience only.
7. Tabs are fixed (Home, Store, Events & news, Community). The owner can turn
   Community off, nothing else.
8. Supporter medals are private by default.
9. The while-you-wait card shows only while Play prepares, once per launch,
   and the player can hide it per server.
10. The words "premium" and "locked" never appear to players.

## Open questions for the owner

1. **Price and packaging** of the launcher site: in the top plan, an add-on, or
   with the premium theme tier the parallel session is defining?
2. **Should a store without the launcher site still be buyable in the launcher**
   (a plain, unbranded Store tab), or only through the web as proposed? Plain
   in-launcher buying would sell more for every store, at the cost of making the
   premium unlock mostly about looks.
3. **Featured placement.** I proposed none. Is a clearly labelled "Featured"
   row in Servers, chosen by Perland rather than bought, wanted?
4. **Owner display fonts** in the Room's server name only? It would be more
   identity, but more downloads and a second signage voice.
5. **Rooms:** does the Room switch to the server's room (proposed), or keep the
   player's room and use only art and colour?
6. **Young players and spending:** add a "Ask before buying" setting (a PIN or a
   second confirmation) or a spend notice?
7. **Revenue reporting:** should owners see "sold in the launcher" vs "sold on
   the web"?

## Left to the builder

- Exact component structure in `ui/`, the cache policy for store reads (respect
  the engine's 15 s), and the sizes of art crops per window width.
- The exact Spanish wording, checked against the glossary used by existing strings.

## Research notes

Gathered on 2026-11-29 from web search summaries. Several sites could not be
opened from the research environment, so the notes rely on the cited pages'
search summaries. Items marked "memory" are unverified background.

- Steam store assets and background rules:
  partner.steamgames.com/doc/store/assets/standard and `/assets/rules`. Events:
  `/doc/marketing/event_tools`. In-game purchases go through the Steam overlay:
  `/doc/features/microtransactions/implementation`.
- Modrinth server projects and in-app hosting (2026):
  modrinth.com/news/article/introducing-server-projects,
  modrinth.com/news/article/modrinth-hosting-in-app.
- CurseForge servers and featured content: blog.curseforge.com (servers
  announcement, featured content).
- Lunar partner program and server mappings: lunarclient.com/news. Lunar
  acquired Badlion (lunarclient.com/news).
- Server lists: minecraft-mp.com premium subscriptions, findmcserver.com FAQ.
  Bedrock featured servers: minecraft.net/servers.
- Tebex merchant of record: docs.tebex.io (checkout FAQ). Hypixel store FAQ:
  store.hypixel.net/faq.
- Roblox passes and the Store tab: create.roblox.com/docs/production/monetization/passes.
- Discord Server Subscriptions and Server Shop:
  creator-support.discord.com, support.discord.com, discord.com/terms/paid-services-terms.
