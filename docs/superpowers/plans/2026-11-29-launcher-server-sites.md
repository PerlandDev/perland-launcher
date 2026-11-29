# Server sites in the launcher: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Status: not to be executed yet.** The owner chose the final direction on
> 2026-11-29 (the Server Room, with the Companion as a preview on the Servers
> list and the Lobby on joining, linking and Home; see the spec's "Final
> direction"). Execution waits for the engine changes the spec lists.

**Goal:** Premium Perland servers get a Server Room in the launcher: their
theme carried over, a store with a safe hand-off to the system browser, events
and news, and community. Every buyer gets Your purchases.

**Architecture:**
- `launcher-core` gains `store.rs`, a client for the engine's public store
  routes. It follows the same shape as `news.rs`: found through the invite,
  token never logged, capped reads, `Ok(None)` for "no store".
- It also gains `store_page.rs`, a tolerant reader of the page document and
  the theme mapping.
- `launcher-app` wraps these as commands and DTOs.
- The UI adds a `server-room` route under the Servers place, a few components
  per tab, and entry points on cards, Home and Profile.

**Tech Stack:** Rust (reqwest, serde, wiremock tests), Tauri 2 wiring, React 19
+ TanStack Query + i18next, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-29-launcher-server-sites-design.md`
(mockups in `docs/superpowers/specs/2026-11-29-launcher-server-sites-mockups/`).

## Global Constraints

- Engine first: do not start until the engine serves `site` on
  `/api/v1/player/servers`, on the public list and on the invite view `GET /invites/{token}`,
  plus `launcher` on `/invites/{token}/store` and `returnTo: "launcher"` on
  checkout (spec, "What the engine would need" 1, 2 and 5). Events (4) and
  `page.language` (6) are optional: the code falls back without them.
- Owner text is drawn only as text. No `dangerouslySetInnerHTML`, no Markdown
  renderer for store text. Lines starting `- ` become list items.
- Checkout URLs open only if the scheme is `https` and the host is
  `checkout.stripe.com`. Anything else is refused with
  `store_checkout_url_refused`.
- Receipt polling: every 3 s for the first 2 minutes, then every 10 s, and stop
  after 30 minutes or when the dialog closes.
- Never log the invite token, the `plt_` token or the receipt token.
- Server colour: never the act hue, a status, a selection or text. It must reach
  3:1 against the room's `ground`, stepped toward `ink` until it does.
- Preset → room: beacon→stone, overworld→forest, nether→nether, end→end,
  parchment→laminate, arcade→night. Unknown → the player's room.
- Every UI string goes in `ui/src/i18n/en.json` and `es.json` (neutral Latin
  American Spanish, "tú"). Every new `ErrorCode` gets `errors.<code>.message` in
  both.
- `ui/src/ipc/contract/*.json` is regenerated with
  `UPDATE_CONTRACT=1 cargo test -p launcher-app --test contract`, never edited
  by hand.
- Before each commit: `pnpm --filter ui build`, `cargo fmt --all`,
  `cargo clippy --workspace --all-targets -- -D warnings`,
  `cargo test --workspace`, `pnpm -r lint`, `pnpm -r typecheck`,
  `pnpm -r test`.
- UI styling goes through `/impeccable`. The direction is
  `.impeccable/surfaces/ui-src-app-tsx.md` and DESIGN.md.

## Review Focus

1. **A store that closes mid-visit** (engine 404 after the plan changes or an
   admin disables it). The Room falls back to the plain server page without an
   error card. Test: `room_falls_back_when_store_404s` (Task 1) and
   `ServerRoom shows the plain page when the site is gone` (Task 5).
2. **A checkout URL that is not Stripe's**, or a non-https one. It is refused,
   nothing opens, and the player sees the error. Test:
   `refuses_non_stripe_checkout_url` (Task 2).
3. **The player closes the browser without paying, then pays 20 minutes later.**
   Polling stops on close, and the purchase appears in Your purchases. Test:
   `stops polling when the dialog closes` (Task 7).
4. **An owner accent that fails contrast** (for example `#1a0f0e` on Nether).
   It is stepped until it reads. Test: `server_colour_steps_dark_accent_to_3_to_1`
   (Task 3).
5. **Owner text with bidi or control characters, or 4 000 characters.** It is
   stripped and cut, and never breaks the layout. Test:
   `strips_bidi_and_cuts_long_text` (Task 3).

---

### Task 1: Core store read and site flag

**Files:**
- Create: `crates/launcher-core/src/store.rs`
- Modify: `crates/launcher-core/src/lib.rs` (`pub mod store;`),
  `crates/launcher-core/src/public_list.rs` and the "your servers" wire types
  (add `site: Option<SiteFlag>`), and the invite view wire type the join preview reads (`GET /invites/{token}`)
- Test: `crates/launcher-core/tests/store.rs`

**Interfaces:**
- Produces:
  - `pub struct SiteFlag { pub launcher: bool, pub preset: String, pub accent: String, pub banner_image_id: String }` (engine JSON `{launcher, preset, accent, bannerImageId}`; the crest is the server's icon, `iconVersion`)`
    (serde camelCase, default).
  - `pub struct PublicStore { name, selling: bool, launcher: bool, packages: Vec<StorePackage>, page: serde_json::Value, live: StoreLive, team: String }`.
  - `pub struct StorePackage { id, name, description, category, kind, currency, price_minor: i64, duration_days: Option<u32>, interval: Option<String>, image_version: Option<String>, bedrock: bool, featured: bool, position: i32 }`.
  - `impl InviteClient { pub async fn public_store(&self, link: &InviteLink) -> Result<Option<PublicStore>>; pub async fn store_image(&self, link: &InviteLink, image_id: &str) -> Result<Option<Vec<u8>>> }`.
  - Caps: page 512 KiB, image 4 MiB.

- [ ] **Step 1: Write failing wiremock tests** in `tests/store.rs`:
  - `reads_public_store`: the mock answers the engine's JSON, and the test
    asserts `store.launcher == true`, `packages[0].price_minor == 999` and
    `team == "Ember Collective"`.
  - `room_falls_back_when_store_404s`: a 404 gives `Ok(None)`.
  - `store_503_stores_not_configured_is_none`: a 503 gives `Ok(None)`.
  - `store_429_is_rate_limited`: a 429 gives an `Err` with
    `ErrorCode::InviteRateLimited`.
  - `error_never_contains_token`: the token string is absent from
    `format!("{err:?}")`.
  - `image_rejects_non_image_bytes`: a body without a PNG, JPEG, GIF or WebP
    signature gives `Ok(None)`.
- [ ] **Step 2:** Run `cargo test -p launcher-core --test store`. Expected:
  FAIL, unresolved `store`.
- [ ] **Step 3:** Implement `store.rs`, reusing `invite_route`, `read_capped`,
  `host_trouble` and `rate_limited` exactly as `news.rs` does. Add
  `site: Option<SiteFlag>` to the public-list and your-servers wire structs
  (`#[serde(default)]`).
- [ ] **Step 4:** Run `cargo test -p launcher-core --test store --test public_list`.
  Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): read a server's public store and site flag`.

### Task 2: Core checkout, receipt and report

**Files:**
- Modify: `crates/launcher-core/src/store.rs`, `crates/launcher-core/src/error.rs`
  (codes `StoreCheckoutUrlRefused`, `StorePackageUnavailable`,
  `StoreNotSelling`, `StoreAlreadySubscribed`, `MinecraftNameNotFound`)
- Test: `crates/launcher-core/tests/store.rs`

**Interfaces:**
- Consumes: `InviteClient`, `PublicStore` (Task 1). The Perland device token
  comes from `perland::session`.
- Produces:
  - `pub struct Checkout { pub url: url::Url, pub receipt: Secret<String> }`.
  - `pub fn checkout_url_allowed(u: &url::Url) -> bool`.
  - `impl InviteClient { pub async fn store_checkout(&self, link, package_id: &str, minecraft_name: &str, device_token: Option<&str>) -> Result<Checkout>; pub async fn store_receipt(&self, link, receipt: &str) -> Result<Receipt>; pub async fn store_report(&self, link, reason: ReportReason, note: &str) -> Result<()> }`.
  - `pub struct Receipt { package_name, player_name, status: ReceiptStatus /* Pending|Paid|Failed|Refunded|Unknown */, deliveries: Deliveries { pending: u32, done: u32, failed: u32 } }`.

- [ ] **Step 1: Write failing tests:**
  - `checkout_sends_return_to_launcher_and_bearer`: the mock matches the body
    `{"packageId":"blaze","minecraftName":"Steve","returnTo":"launcher"}` and
    the header `Authorization: Bearer plt_x`.
  - `refuses_non_stripe_checkout_url`: the engine answers
    `{"url":"https://evil.example/pay"}`, and the result is `Err` with code
    `StoreCheckoutUrlRefused`. Also covers `http://checkout.stripe.com`.
  - `maps_409_codes`: `store_package_unavailable` and
    `store_already_subscribed` map to their codes.
  - `receipt_paid_with_deliveries`: the receipt parses `status:"paid"` and
    `done: 3`.
  - `receipt_unknown_status_is_unknown`: an unknown status parses as `Unknown`.
  - `report_posts_reason_and_source`: the body has `reason: "scam"` and
    `source: "launcher"`.
  - `receipt_token_not_in_debug`: the receipt token is absent from
    `format!("{checkout:?}")`.
- [ ] **Step 2:** Run `cargo test -p launcher-core --test store`. Expected: FAIL.
- [ ] **Step 3:** Implement. `checkout_url_allowed` is true only for scheme
  `https`, host exactly `checkout.stripe.com`, no port and no userinfo. The
  receipt token is wrapped so `Debug` prints `***`.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): store checkout, receipts and reports`.

### Task 3: Core page reader, theme mapping and server colour

**Files:**
- Create: `crates/launcher-core/src/store_page.rs` (unit tests inside)
- Modify: `crates/launcher-core/src/lib.rs`

**Interfaces:**
- Produces:
  - `pub enum Room { Laminate, Stone, Night, Forest, Nether, End }` and
    `pub fn room_for_preset(preset: &str) -> Option<Room>`.
  - `pub fn server_colour(accent: &str, room: Room) -> Option<String>`: returns
    `#rrggbb` reaching 3:1 against the room's `ground`, or `None` for an
    unparseable accent.
  - `pub fn clean_text(s: &str, max_chars: usize) -> String`.
  - `pub struct RoomPage { tagline, hero_image_id, featured_package_id, announcements: Vec<Announcement>, goal: Option<Goal>, supporters: Vec<String>, recent: Vec<RecentBuy>, discord: Option<LinkOut>, faq: Vec<(String,String)>, rules: Vec<String>, while_you_wait: bool, community_tab: bool, language: Option<String> }`.
  - `pub fn read_page(page: &serde_json::Value, live: &StoreLive) -> RoomPage`.
- Room grounds (from DESIGN.md): laminate `#181410`, stone `#141619`, night
  `#10131f`, forest `#111712`, nether `#1a0f0e`, end `#121019`.

- [ ] **Step 1: Write failing unit tests:**
  - `maps_six_presets`: beacon→Stone, …, arcade→Night, and `"zzz"`→`None`.
  - `server_colour_keeps_readable_accent`: `#ff7a3d` on Nether is unchanged.
  - `server_colour_steps_dark_accent_to_3_to_1`: `#1a0f0e` on Nether comes back
    with a contrast of at least 3.0.
  - `strips_bidi_and_cuts_long_text`: `"a\u{202E}b"` becomes `"ab"`, and 4000
    `x` cut to 160 gives 160 characters.
  - `read_page_launcher_block_wins_over_hero`.
  - `read_page_skips_unknown_sections`.
  - `discord_link_requires_https_discord_host`.
  - `announcement_with_ends_at_becomes_event`.
- [ ] **Step 2:** Run `cargo test -p launcher-core store_page`. Expected: FAIL.
- [ ] **Step 3:** Implement. Contrast uses the WCAG relative luminance. The
  stepping mixes the accent toward `ink` (`#f6f1e7`) in 5 % steps.
  `read_page` reads the engine's section types (spec table) tolerantly, like
  the play site's `store-page.ts`.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): read store pages for the launcher and map themes`.

### Task 4: App commands, DTOs and contract

**Files:**
- Create: `crates/launcher-app/src/store.rs`
- Modify: `crates/launcher-app/src/{lib.rs,dto.rs,runner.rs,perland.rs}` (purchases go through the Perland session in `perland.rs`),
  `src-tauri/src/` (command wiring only),
  `ui/src/ipc/{commands.ts,schema.ts,mockServers.ts}`,
  `ui/src/i18n/{en,es}.json` (`errors.store_*`)
- Test: unit tests in `crates/launcher-app/src/store.rs`, `crates/launcher-app/tests/contract.rs`

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces (commands, camelCase over IPC):
  - `server_site(invite) -> Option<ServerSiteView>`: `{ name, team, room, serverColour, crestUrl?, bannerUrl?, page: RoomPageView, packages: PackageView[], selling, launcher }`.
    `launcher: false` means "show the plain page".
  - `store_buy(invite, packageId, minecraftName) -> BuyStarted`: `{ receiptKey }`.
    The app keeps the receipt token in memory under an opaque `receiptKey` and
    opens the URL with the opener.
  - `store_receipt(receiptKey) -> ReceiptView`.
  - `store_forget(receiptKey)`.
  - `store_report(invite, reason, note)`.
  - `my_purchases() -> PurchaseView[]` and `cancel_purchase(id)`, through the
    existing Perland session.
  - `PackageView.priceMinor` with `currency`. Formatting stays in the UI.

- [ ] **Step 1: Write failing tests:**
  - `buy_opens_only_allowed_url`: the fake runner returns a bad URL, `opened`
    stays empty, and the error code is `store_checkout_url_refused`.
  - `receipt_key_is_not_the_token`.
  - `server_site_none_when_launcher_false_keeps_plain_data`.
- [ ] **Step 2:** Run `cargo test -p launcher-app store`. Expected: FAIL.
- [ ] **Step 3:** Implement. Wire the Tauri commands. Add mock data in
  `mockServers.ts` for Emberfall (premium) and Greenhollow (store, no site).
- [ ] **Step 4:** Run `UPDATE_CONTRACT=1 cargo test -p launcher-app --test contract`,
  then `cargo test --workspace` and `pnpm --filter ui test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(app): server site, buying and purchases commands`.

### Task 5: Server Room route, header and tabs

**Files:**
- Create: `ui/src/features/server-room/{ServerRoom.tsx,RoomHeader.tsx,roomTheme.ts,ServerRoom.test.tsx}`
- Modify: `ui/src/state/route.ts` (`{ name: 'server-room'; invite: string; tab: 'home'|'store'|'events'|'community'; packageId?: string }`),
  `ui/src/App.tsx`, `ui/src/styles/app.css` (`[data-room-area]` scoping the
  room tokens), `ui/src/state/appearance.ts` (setting `serverRooms: boolean`, default true, shown in Personalize as "Use my theme everywhere" inverted), i18n

**Interfaces:**
- Consumes: `commands.serverSite`, `useServerSite(invite)` (add it in
  `state/queries.ts`, with `staleTime` 15 s).
- Produces: `<ServerRoom invite tab packageId?>` and
  `roomStyle(site): { 'data-room': string; style: { '--srv': string } }`.

- [ ] **Step 1: Write failing tests:**
  - `renders the four tabs as a tablist with arrow keys`.
  - `the selected tab has aria-selected and the lime lamp class`.
  - `owner text is rendered as text`: a tagline of `<b>x</b>` appears
    literally.
  - `ServerRoom shows the plain page when the site is gone`: with
    `launcher:false`, the Room renders `ServerPanel` with no tabs.
  - `title bar keeps the player's room`: `data-room` is set on the Room's
    region, not on `<html>`.
  - `Alt+Left goes back to Servers`.
  - `Use my theme everywhere keeps the player's room`: with the setting on, the region has no `data-room`.
  - `no banner paints the generated landscape in the room palette`.
- [ ] **Step 2:** Run `pnpm --filter ui test ServerRoom`. Expected: FAIL.
- [ ] **Step 3:** Implement with `/impeccable`, following mockups C1/C1n. The
  header is 232 px, or 150 px under 700 px of window height. The name uses
  Bungee with the `--srv` shade.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): Server Room with the server's room and header`.

### Task 6: Store tab and package page

**Files:**
- Create: `ui/src/features/server-room/{StoreTab.tsx,PackagePage.tsx,SoldBy.tsx,price.ts,price.test.ts,Store.test.tsx}`

**Interfaces:**
- Consumes: `ServerSiteView.packages` (Task 4).
- Produces: `formatPrice(minor: number, currency: string, locale: string, kind, interval?, durationDays?) => string`
  and `<SoldBy team server />`.

- [ ] **Step 1: Write failing tests:**
  - `formatPrice(999,'usd','en','recurring','month')` is `"$9.99 every month"`.
  - In `es`, `"US$9.99 cada mes"` (or whatever `Intl` gives for `es-419`;
    assert through `Intl`).
  - `category keys filter packages`.
  - `Enter on a package opens its page`.
  - `SoldBy names the team and says not Perland, in both languages`.
  - `Report this store sends the chosen reason`.
  - `Buy is the only lit key on the package page` (one `.key.lit` / amber
    button).
  - `minecraft name defaults to the active account and accepts a friend's`.
- [ ] **Step 2:** Run `pnpm --filter ui test Store price`. Expected: FAIL.
- [ ] **Step 3:** Implement per mockups C2/C3.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): store tab and package page in the Server Room`.

### Task 7: Buy hand-off and return

**Files:**
- Create: `ui/src/features/server-room/{BuyDialog.tsx,useReceiptPoll.ts,BuyDialog.test.tsx}`

**Interfaces:**
- Consumes: `commands.storeBuy`, `storeReceipt`, `storeForget`.
- Produces: `useReceiptPoll(receiptKey: string | null): { receipt?: ReceiptView; timedOut: boolean }`.

- [ ] **Step 1: Write failing tests** (fake timers):
  - `polls every 3 s for 2 minutes then every 10 s`.
  - `stops polling when the dialog closes` (and calls `storeForget`).
  - `stops after 30 minutes and says so`.
  - `paid turns into the receipt with Play lit`.
  - `failed delivery is info, not a fault` (no coral, `blue-ink` class).
  - `focus starts on the heading`.
- [ ] **Step 2:** Run `pnpm --filter ui test BuyDialog`. Expected: FAIL.
- [ ] **Step 3:** Implement per mockups C4/C5. Steps: page opened, waiting,
  delivering. "Open again" reuses the same URL through the app.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): buy in the browser and follow the receipt`.

### Task 8: Home, Events & news, and Community tabs

**Files:**
- Create: `ui/src/features/server-room/{HomeTab.tsx,EventsTab.tsx,CommunityTab.tsx,countdown.ts,countdown.test.ts,Tabs.test.tsx}`

**Interfaces:**
- Consumes: `RoomPageView`, the existing `useServerNews(invite)`, and
  `commands.serverEvents` when the engine has events (else announcements).
- Produces: `countdownWords(now: Date, at: Date, t) => string` ("in 2 h 14 min",
  "en 2 h 14 min").

- [ ] **Step 1: Write failing tests:**
  - `countdownWords` gives "in 2 h 14 min", "in 7 days" and "now" in both
    languages.
  - `Home shows Play as the only lit key`.
  - `goal meter uses blue blocks and says the percent in words`.
  - `events read their time in the local zone`.
  - `community tab hidden when the page turns it off`.
  - `Discord link shows its host`.
- [ ] **Step 2:** Run `pnpm --filter ui test Tabs countdown`. Expected: FAIL.
- [ ] **Step 3:** Implement per mockups C1/C6. Countdowns update at most once a
  minute through `aria-live="polite"`.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): home, events and community in the Server Room`.

### Task 9a: Preview panel on the Servers list, expanding into the Room

**Files:**
- Create: `ui/src/features/servers-list/{ServerPreview.tsx,ServerPreview.test.tsx}`
- Modify: `ui/src/features/servers-list/{ServersScreen.tsx,PublicServerCard.tsx,YourServers.tsx}`,
  `ui/src/state/route.ts` (`{ name: 'servers'; preview?: string }`, where
  `preview` is the canonical invite), i18n

**Interfaces:**
- Consumes: `useServerSite(invite)` (Task 5) and `ServerSiteView` (Task 4).
- Produces: `<ServerPreview invite onClose onExpand />`. `onExpand` navigates to
  `{ name: 'server-room', invite, tab: 'home', from: 'servers' }`, and Back from
  the Room restores `{ name: 'servers', preview: invite }`.

- [ ] **Step 1: Write failing tests:**
  - `selecting a card opens the preview and presses the card with the lime lamp`.
  - `arrow keys move the selection and the preview follows`.
  - `Escape closes the preview and focus returns to the card`.
  - `premium preview shows banner, next event, three packages, Open full site`.
  - `plain preview has no Open full site and offers Open the store when the server sells`.
  - `Open full site opens the Room and Back reopens the same preview`.
  - `card order is unchanged by site`.
  - `reduced motion: the grow is an instant cut` (no `data-grow` animation
    attribute).
- [ ] **Step 2:** Run `pnpm --filter ui test ServerPreview ServersScreen`.
  Expected: FAIL.
- [ ] **Step 3:** Implement per mockups D1, D1n and D2. The grow is a 180 ms
  stepped scale of the banner into the Room header (`steps(3)`), with an
  instant cut under `prefers-reduced-motion`.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): server preview on the list that opens the full site`.

### Task 9b: Lobby join and link screens

**Files:**
- Modify: `ui/src/features/join/{JoinServer.tsx,ServerCard.tsx}`, i18n
- Create: `ui/src/features/join/{LobbyBoard.tsx,LobbyBoard.test.tsx}`

**Interfaces:**
- Consumes: `useServerSite(invite)` and the join preview (`useJoinPreview`,
  unchanged).
- Produces: `<LobbyBoard site />` ("What's waiting for you": next event,
  community, latest news, one package).

- [ ] **Step 1: Write failing tests:**
  - `premium invite shows the server art and What's waiting for you`.
  - `link flow says Link an instance to and keeps the what-changes info line`.
  - `Add or Link is the only lit key`.
  - `non-premium invite shows today's join screen unchanged` (snapshot of the
    existing `JoinServer` test still passes).
  - `board names the seller`.
- [ ] **Step 2:** Run `pnpm --filter ui test JoinServer LobbyBoard`. Expected: FAIL.
- [ ] **Step 3:** Implement per mockups D4, D4n and D5.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): adding or linking a premium server opens its lobby`.

### Task 9c: Lobby Home, at rest, while you wait, and the unpaid page

**Files:**
- Create: `ui/src/features/home/{WelcomeBoard.tsx,SitePlate.tsx,WhileYouWait.tsx,LobbyHome.test.tsx}`
- Modify: `ui/src/features/home/*` (Home places the board, plate and keys),
  `ui/src/features/servers/ServerPanel.tsx` ("Support <server>"),
  `ui/src/state/appearance.ts` (settings
  `lobbyWelcome: Record<instanceId, {opens: number, dismissed: boolean, lastEventId?: string}>`
  and `hiddenWhileYouWait: string[]`), i18n

- [ ] **Step 1: Write failing tests:**
  - `welcome board shows on the first three opens after adding`.
  - `Got it hides it for good`.
  - `a new event brings back one New event line, not the board`.
  - `Store, Events and Community keys open the Room on that tab`.
  - `at rest one plate shows the next event and one site key`.
  - `Play is the only lit key with the board open`.
  - `at 960 × 600 the board drops the package row`.
  - `while-you-wait shows only while preparing`, and
    `Hide for this server persists`.
  - `store without site shows Open the store and opens the web store`.
- [ ] **Step 2:** Run `pnpm --filter ui test LobbyHome servers`. Expected: FAIL.
- [ ] **Step 3:** Implement per mockups D6, D6n, D7, C9 and C7.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): lobby Home for linked premium servers`.

### Task 10: Profile purchases and supporter medals

**Files:**
- Create: `ui/src/features/profile/{Purchases.tsx,Purchases.test.tsx}`
- Modify: the Profile screen, settings (`showSupporterMedals: false`), i18n

- [ ] **Step 1: Write failing tests:**
  - `lists purchases across servers newest first`.
  - `cancel asks first then calls cancelPurchase`.
  - `pending delivery is blue-ink with a clock`.
  - `supporter medals hidden by default`.
  - `signed out shows sign-in prompt instead of list`.
- [ ] **Step 2:** Run `pnpm --filter ui test Purchases`. Expected: FAIL.
- [ ] **Step 3:** Implement per mockup C10.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): your purchases and supporter medals in the Profile`.

### Task 11: Design system record and release note

**Files:**
- Modify: `DESIGN.md` (through `/impeccable document`: the Server Room, the
  server colour's jobs, the preset→room table)
- Create: `release-notes/server-rooms.json` (written with the `release-notes`
  skill)

- [ ] **Step 1:** Run `/impeccable document` on the finished Room and check the
  diff names only real files.
- [ ] **Step 2:** Write the release note (`kind: "new"`, en and es) with the
  release-notes skill. Run its test (`pnpm --filter ui test releaseNotes`).
  Expected: PASS.
- [ ] **Step 3:** Run the full before-commit list (Global Constraints).
  Expected: all green.
- [ ] **Step 4: Commit** `docs: record the Server Room in DESIGN.md, add release note`.
