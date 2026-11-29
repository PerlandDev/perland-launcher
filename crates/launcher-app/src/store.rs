//! A server's space in the launcher and its store (launcher server sites spec): the Server
//! Room's data, buying through Stripe's page in the browser, following the receipt, reports,
//! and the account's purchases. The invite, the `plt_` token and the receipt token are
//! credentials: none of them reaches a log, an error or the UI (the UI holds an opaque key in
//! place of the receipt token).
use std::collections::VecDeque;

use base64::{engine::general_purpose::STANDARD, Engine};
use launcher_core::{
    invite::{InviteLink, Url},
    perland::Purchase,
    store::{
        checkout_url_allowed, new_receipt_key, Deliveries, PublicStore, Receipt, ReceiptStatus,
        ReportReason, Secret, StorePackage,
    },
    store_page::{
        clean_multiline, clean_text, read_page, room_for_preset, server_colour, Room, RoomPage,
    },
    ErrorCode, LauncherError, Result,
};

use crate::{
    app::AppCore,
    dto::{
        AnnouncementView, BuyStarted, DeliveriesView, FaqView, GoalView, LinkOutView, PackageView,
        PurchaseView, ReceiptView, RecentBuyView, RoomPageView, ServerSiteView,
    },
    events::Host,
    runner::Runner,
};

/// The most checkouts followed at once; the oldest is forgotten first.
const MAX_FOLLOWED: usize = 16;
/// The most images kept in memory.
const MAX_IMAGES: usize = 48;
/// The longest report note sent.
const NOTE_MAX: usize = 1000;

/// A checkout being followed: where it was bought, its receipt token and the page it opened.
struct Followed {
    key: String,
    link: InviteLink,
    receipt: Secret<String>,
    url: Url,
}

/// The checkouts being followed. No `Debug`: it holds receipt tokens.
#[derive(Default)]
pub(crate) struct Receipts(VecDeque<Followed>);

impl Receipts {
    fn add(&mut self, followed: Followed) {
        if self.0.len() >= MAX_FOLLOWED {
            self.0.pop_front();
        }
        self.0.push_back(followed);
    }
    fn get(&self, key: &str) -> Option<(InviteLink, Secret<String>, Url)> {
        self.0
            .iter()
            .find(|f| f.key == key)
            .map(|f| (f.link.clone(), f.receipt.clone(), f.url.clone()))
    }
    fn forget(&mut self, key: &str) {
        self.0.retain(|f| f.key != key);
    }
}

/// Images by (canonical invite, image id or `icon:<version>`), as `data:` URLs. Store image
/// ids are immutable, and an icon is keyed by its version.
#[derive(Default)]
pub(crate) struct ImageCache(VecDeque<((String, String), String)>);

impl ImageCache {
    fn get(&self, key: &(String, String)) -> Option<String> {
        self.0
            .iter()
            .find(|(k, _)| k == key)
            .map(|(_, v)| v.clone())
    }
    fn put(&mut self, key: (String, String), value: String) {
        if self.0.len() >= MAX_IMAGES {
            self.0.pop_front();
        }
        self.0.push_back((key, value));
    }
}

fn receipt_gone() -> LauncherError {
    LauncherError::network(
        ErrorCode::StoreReceiptGone,
        "The launcher isn't following this purchase anymore. Check your Profile.",
    )
}

fn url_refused() -> LauncherError {
    LauncherError::network(
        ErrorCode::StoreCheckoutUrlRefused,
        "The payment page isn't one the launcher will open.",
    )
}

impl<R: Runner, H: Host> AppCore<R, H> {
    /// The server's space: `None` when the server has no store (or `invite` isn't an invite).
    /// Without the launcher site (the flag off, an Engine without it, or a store that says
    /// no) the view still holds the plain data, with `launcher: false`, no banner and no colour.
    pub async fn server_site(&self, invite: &str) -> Result<Option<ServerSiteView>> {
        let Ok(link) = InviteLink::parse(invite) else {
            return Ok(None);
        };
        let (view, store) = tokio::join!(
            self.runner.invite_view(link.clone(), None),
            self.runner.public_store(link.clone()),
        );
        let Some(store) = store? else {
            return Ok(None);
        };
        let view = view?.view;
        let flag = view.site.clone().unwrap_or_default();
        let launcher = flag.launcher && store.launcher;
        // An unknown preset, or no site, keeps the player's own room (`None`).
        let room = launcher.then(|| room_for_preset(&flag.preset)).flatten();
        let page = read_page(&store.page, &store.live);
        let banner_id = launcher
            .then(|| {
                Some(flag.banner_image_id.clone())
                    .filter(|id| !id.is_empty())
                    .or_else(|| page.hero_image_id.clone())
            })
            .flatten();
        let (crest_url, banner_url) = tokio::join!(
            self.crest(&link, view.icon_version.as_deref()),
            self.store_image(&link, banner_id.as_deref()),
        );
        let name = Some(clean_text(&store.name, 64))
            .filter(|n| !n.is_empty())
            .unwrap_or_else(|| view.shown_name());
        let team = Some(clean_text(&store.team, 64))
            .filter(|t| !t.is_empty())
            .unwrap_or_else(|| clean_text(&view.team.display_name, 64));
        Ok(Some(ServerSiteView {
            name,
            team,
            room: room.map(|r| room_name(r).to_string()),
            // Only against a known room's ground: the 3:1 check needs the room drawn.
            server_colour: room.and_then(|r| server_colour(&flag.accent, r)),
            crest_url,
            banner_url,
            page: page_view(page),
            packages: packages(&store),
            selling: store.selling,
            launcher,
        }))
    }

    /// The server's icon as a `data:` URL, cached by its version.
    async fn crest(&self, link: &InviteLink, version: Option<&str>) -> Option<String> {
        let version = version.filter(|v| !v.is_empty())?;
        let key = (link.canonical(), format!("icon:{version}"));
        if let Some(hit) = self.store_images.lock().unwrap().get(&key) {
            return Some(hit);
        }
        let url = data_url(&self.runner.invite_icon(link.clone()).await?)?;
        self.store_images.lock().unwrap().put(key, url.clone());
        Some(url)
    }

    /// A store image as a `data:` URL, cached by its id (ids are immutable).
    async fn store_image(&self, link: &InviteLink, id: Option<&str>) -> Option<String> {
        let id = id?;
        let key = (link.canonical(), id.to_string());
        if let Some(hit) = self.store_images.lock().unwrap().get(&key) {
            return Some(hit);
        }
        let bytes = self
            .runner
            .store_image(link.clone(), id.to_string())
            .await?;
        let url = data_url(&bytes)?;
        self.store_images.lock().unwrap().put(key, url.clone());
        Some(url)
    }

    /// A package's picture as a `data:` URL, or `None` (no picture, or `invite` isn't an
    /// invite). Cached by package and `image_version`, which changes with the picture.
    pub async fn package_image(
        &self,
        invite: &str,
        package_id: &str,
        image_version: &str,
    ) -> Option<String> {
        let link = InviteLink::parse(invite).ok()?;
        if image_version.is_empty() {
            return None;
        }
        let key = (
            link.canonical(),
            format!("pkg:{package_id}:{image_version}"),
        );
        if let Some(hit) = self.store_images.lock().unwrap().get(&key) {
            return Some(hit);
        }
        let bytes = self
            .runner
            .package_image(link, package_id.to_string())
            .await?;
        let url = data_url(&bytes)?;
        self.store_images.lock().unwrap().put(key, url.clone());
        Some(url)
    }

    /// Open a checkout for a package in the player's browser: only Stripe's hosted page
    /// opens (`store_checkout_url_refused` otherwise, and nothing opens). The signed-in
    /// account's device token records the buyer, and goes only to the Engine that issued it.
    pub async fn store_buy(
        &self,
        invite: &str,
        package_id: &str,
        minecraft_name: &str,
    ) -> Result<BuyStarted> {
        let link = InviteLink::parse(invite)?;
        let session = self.perland_session().await;
        let mut token = None;
        if let Some(session) = &session {
            let engine = self.runner.player().engine_for(link.clone()).await;
            if engine.is_ok_and(|e| e.origin() == session.engine.origin()) {
                token = Some(session.token.clone());
            }
        }
        let sent = token.clone();
        let answer = self
            .runner
            .store_checkout(
                link.clone(),
                package_id.trim().to_string(),
                minecraft_name.trim().to_string(),
                token,
            )
            .await;
        let checkout = match (answer, &session, sent) {
            (Err(e), Some(session), Some(_)) if e.code == ErrorCode::PerlandSignedOut => {
                self.drop_session(&session.token).await;
                return Err(e);
            }
            (answer, _, _) => answer?,
        };
        if !checkout_url_allowed(&checkout.url) {
            return Err(url_refused());
        }
        let key = new_receipt_key();
        self.receipts.lock().unwrap().add(Followed {
            key: key.clone(),
            link,
            receipt: checkout.receipt,
            url: checkout.url.clone(),
        });
        self.host.open_url(checkout.url.as_str());
        Ok(BuyStarted { receipt_key: key })
    }

    /// The receipt of a checkout this launcher opened. A key it doesn't follow (forgotten,
    /// or from before a restart) is `store_receipt_gone`.
    pub async fn store_receipt(&self, receipt_key: &str) -> Result<ReceiptView> {
        let (link, receipt, _) = self
            .receipts
            .lock()
            .unwrap()
            .get(receipt_key)
            .ok_or_else(receipt_gone)?;
        let receipt = self.runner.store_receipt(link, receipt).await?;
        Ok(receipt_view(&receipt))
    }

    /// Stop following a checkout (the dialog closed).
    pub fn store_forget(&self, receipt_key: &str) {
        self.receipts.lock().unwrap().forget(receipt_key);
    }

    /// Open a followed checkout's page again ("Open again").
    pub fn store_reopen(&self, receipt_key: &str) -> Result<()> {
        let (_, _, url) = self
            .receipts
            .lock()
            .unwrap()
            .get(receipt_key)
            .ok_or_else(receipt_gone)?;
        if !checkout_url_allowed(&url) {
            return Err(url_refused());
        }
        self.host.open_url(url.as_str());
        Ok(())
    }

    /// Report the store to Perland's staff. `reason` is `pay_to_win | scam | inappropriate |
    /// other`; the note is cut at 1000 characters.
    pub async fn store_report(&self, invite: &str, reason: &str, note: &str) -> Result<()> {
        let link = InviteLink::parse(invite)?;
        let reason = match reason {
            "pay_to_win" => ReportReason::PayToWin,
            "scam" => ReportReason::Scam,
            "inappropriate" => ReportReason::Inappropriate,
            "other" => ReportReason::Other,
            _ => {
                return Err(LauncherError::new(
                    launcher_core::ErrorCategory::Game,
                    ErrorCode::Internal,
                    "Pick a reason for the report.",
                ))
            }
        };
        let note: String = note.trim().chars().take(NOTE_MAX).collect();
        self.runner.store_report(link, reason, note).await
    }

    /// The signed-in account's purchases, on every server, newest first.
    pub async fn my_purchases(&self) -> Result<Vec<PurchaseView>> {
        let session = self.signed_in().await?;
        let answer = self
            .runner
            .player()
            .purchases(session.engine.clone(), session.token.clone())
            .await;
        let list = self.forget_on_401(&session, answer).await?;
        Ok(list.iter().map(purchase_view).collect())
    }

    /// Cancel a subscription at the end of its period.
    pub async fn cancel_purchase(&self, id: &str) -> Result<()> {
        let session = self.signed_in().await?;
        let answer = self
            .runner
            .player()
            .cancel_purchase(
                session.engine.clone(),
                session.token.clone(),
                id.to_string(),
            )
            .await;
        self.forget_on_401(&session, answer).await
    }
}

fn room_name(room: Room) -> &'static str {
    match room {
        Room::Laminate => "laminate",
        Room::Stone => "stone",
        Room::Night => "night",
        Room::Forest => "forest",
        Room::Nether => "nether",
        Room::End => "end",
    }
}

/// PNG, JPEG, GIF or WebP bytes as a `data:` URL, by their signature.
fn data_url(bytes: &[u8]) -> Option<String> {
    let mime = if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        "image/png"
    } else if bytes.starts_with(b"\xFF\xD8\xFF") {
        "image/jpeg"
    } else if bytes.starts_with(b"GIF8") {
        "image/gif"
    } else if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        "image/webp"
    } else {
        return None;
    };
    Some(format!("data:{mime};base64,{}", STANDARD.encode(bytes)))
}

fn page_view(page: RoomPage) -> RoomPageView {
    RoomPageView {
        tagline: page.tagline,
        featured_package_id: page.featured_package_id,
        announcements: page
            .announcements
            .into_iter()
            .map(|a| AnnouncementView {
                text: a.text,
                tone: a.tone,
                ends_at: a.ends_at,
                is_event: a.is_event,
            })
            .collect(),
        goal: page.goal.map(|g| GoalView {
            title: g.title,
            text: g.text,
            percent: g.percent,
        }),
        supporters: page.supporters,
        recent: page
            .recent
            .into_iter()
            .map(|r| RecentBuyView {
                player_name: r.player_name,
                package_name: r.package_name,
                at: r.at,
            })
            .collect(),
        discord: page.discord.map(|d| LinkOutView {
            label: d.label,
            url: d.url,
            host: d.host,
        }),
        faq: page
            .faq
            .into_iter()
            .map(|(question, answer)| FaqView { question, answer })
            .collect(),
        rules: page.rules,
        while_you_wait: page.while_you_wait,
        community_tab: page.community_tab,
        language: page.language,
    }
}

/// The packages for sale in the owner's order, their text made plain.
fn packages(store: &PublicStore) -> Vec<PackageView> {
    let mut list: Vec<&StorePackage> = store.packages.iter().filter(|p| !p.id.is_empty()).collect();
    list.sort_by_key(|p| p.position);
    list.into_iter()
        .map(|p| PackageView {
            id: p.id.clone(),
            name: clean_text(&p.name, 60),
            description: clean_multiline(&p.description, 1000),
            category: clean_text(&p.category, 32),
            kind: p.kind.clone(),
            currency: p.currency.to_ascii_lowercase(),
            price_minor: p.price_minor,
            duration_days: p.duration_days,
            interval: p.interval.clone(),
            image_version: p.image_version.clone(),
            bedrock: p.bedrock,
            featured: p.featured,
        })
        .collect()
}

fn deliveries(d: &Deliveries) -> DeliveriesView {
    DeliveriesView {
        pending: d.pending,
        done: d.done,
        failed: d.failed,
    }
}

fn receipt_view(r: &Receipt) -> ReceiptView {
    let status = match r.status {
        ReceiptStatus::Pending => "pending",
        ReceiptStatus::Paid => "paid",
        ReceiptStatus::Failed => "failed",
        ReceiptStatus::Refunded => "refunded",
        ReceiptStatus::Unknown => "unknown",
    };
    ReceiptView {
        package_name: clean_text(&r.package_name, 80),
        player_name: clean_text(&r.player_name, 40),
        status: status.to_string(),
        deliveries: deliveries(&r.deliveries),
    }
}

fn purchase_view(p: &Purchase) -> PurchaseView {
    PurchaseView {
        id: p.id.clone(),
        store: clean_text(&p.store, 64),
        package_name: clean_text(&p.package_name, 80),
        kind: p.kind.clone(),
        player_name: clean_text(&p.player_name, 40),
        amount_minor: p.amount_minor,
        refunded_minor: p.refunded_minor,
        currency: p.currency.to_ascii_lowercase(),
        status: p.status.clone(),
        created_at: p.created_at.clone(),
        paid_at: p.paid_at.clone(),
        active: p.active,
        ends_at: p.ends_at.clone(),
        subscription_status: p.subscription_status.clone().filter(|s| !s.is_empty()),
        cancel_at_period_end: p.cancel_at_period_end,
        cancelable: p.cancelable,
        deliveries: deliveries(&p.deliveries),
    }
}

#[cfg(test)]
mod tests {
    use launcher_core::{
        accounts::BuildKind,
        invite::Url,
        perland::{Profile, Purchase, Session},
        store::{Checkout, PublicStore, Receipt, ReceiptStatus, ReportReason, Secret, SiteFlag},
        ErrorCode, LauncherError,
    };
    use serde_json::json;

    use crate::{
        app::tests::{core, TestCore},
        testing::{invite, player_token, serve, server_view, FakeRunner},
    };

    fn fresh() -> (
        std::sync::Arc<TestCore>,
        std::sync::Arc<FakeRunner>,
        std::sync::Arc<crate::testing::RecordingHost>,
        tempfile::TempDir,
    ) {
        core(BuildKind::Dev)
    }

    const RECEIPT: &str = "rcpt_SECRETreceiptTOKEN0123456789";

    fn store(launcher: bool) -> PublicStore {
        serde_json::from_value(json!({
            "name": "Emberfall",
            "selling": true,
            "launcher": launcher,
            "team": "Ember Team",
            "packages": [
                {"id": "p2", "name": "Ember VIP", "description": "- Fly\n- Kits", "category": "rank",
                 "kind": "recurring", "currency": "usd", "priceMinor": 499, "interval": "month",
                 "position": 2},
                {"id": "p1", "name": "Torch", "description": "One torch", "category": "cosmetic",
                 "kind": "one_time", "currency": "usd", "priceMinor": 99, "position": 1},
            ],
            "page": {"launcher": {"tagline": "Hot <b>stuff</b>", "featuredPackageId": "p2"},
                     "sections": [{"id": "r", "type": "rules", "props": {"items": ["Be kind"]}}]},
            "live": {},
        }))
        .unwrap()
    }

    fn site(launcher: bool) -> SiteFlag {
        SiteFlag {
            launcher,
            preset: "nether".into(),
            accent: "#1a0f0e".into(),
            banner_image_id: "0123456789abcdef".into(),
        }
    }

    fn serve_site(
        runner: &FakeRunner,
        c: char,
        flag: Option<SiteFlag>,
        store: Option<PublicStore>,
    ) {
        let mut view = server_view("emberfall");
        view.view.site = flag;
        view.view.icon_version = Some("v7".into());
        serve(runner, &invite(c), Ok(view));
        runner.stores.lock().unwrap().insert(
            launcher_core::invite::InviteLink::parse(&invite(c))
                .unwrap()
                .canonical(),
            Ok(store),
        );
    }

    fn checkout(url: &str) -> Checkout {
        Checkout {
            url: Url::parse(url).unwrap(),
            receipt: Secret::new(RECEIPT.to_string()),
        }
    }

    fn sign_in(core: &TestCore, engine: &str) {
        core.perland_store
            .save(&Session {
                engine: Url::parse(engine).unwrap(),
                token: player_token('s'),
                profile: Profile {
                    name: "Alex".into(),
                    email: None,
                    discord: false,
                    github: false,
                    minecraft: None,
                },
                client: None,
            })
            .unwrap();
    }

    #[tokio::test]
    async fn server_site_maps_the_room() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        serve_site(&runner, 'A', Some(site(true)), Some(store(true)));
        *runner.icon.lock().unwrap() = Some(b"\x89PNG\r\n\x1a\n\0".to_vec());
        *runner.store_image.lock().unwrap() = Some(b"\xFF\xD8\xFF\xE0jpeg".to_vec());
        let s = core.server_site(&invite('A')).await.unwrap().unwrap();
        assert!(s.launcher);
        assert_eq!(s.name, "Emberfall");
        assert_eq!(s.team, "Ember Team");
        assert_eq!(s.room.as_deref(), Some("nether"));
        let colour = s.server_colour.unwrap();
        assert_ne!(colour, "#1a0f0e", "stepped to reach 3:1");
        assert!(s.crest_url.unwrap().starts_with("data:image/png;base64,"));
        assert!(s.banner_url.unwrap().starts_with("data:image/jpeg;base64,"));
        assert_eq!(
            runner.store_image_calls.lock().unwrap().as_slice(),
            ["0123456789abcdef"]
        );
        // Owner text stays text.
        assert_eq!(s.page.tagline.as_deref(), Some("Hot <b>stuff</b>"));
        assert_eq!(s.page.featured_package_id.as_deref(), Some("p2"));
        assert_eq!(s.page.rules, ["Be kind"]);
        // Packages in the owner's order, with the price in minor units.
        let ids: Vec<_> = s.packages.iter().map(|p| p.id.as_str()).collect();
        assert_eq!(ids, ["p1", "p2"]);
        assert_eq!(s.packages[1].price_minor, 499);
        assert_eq!(s.packages[1].description, "- Fly\n- Kits");
        assert_eq!(s.packages[1].interval.as_deref(), Some("month"));
        // A second read uses the images already read.
        core.server_site(&invite('A')).await.unwrap().unwrap();
        assert_eq!(runner.store_image_calls.lock().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn package_image_is_a_data_url_cached_by_version() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        assert_eq!(core.package_image("modrinth:sky", "p1", "v1").await, None);
        assert_eq!(core.package_image(&invite('A'), "p1", "v1").await, None);
        *runner.package_image.lock().unwrap() = Some(b"\x89PNG\r\n\x1a\n\0".to_vec());
        let png = core.package_image(&invite('A'), "p1", "v1").await.unwrap();
        assert!(png.starts_with("data:image/png;base64,"));
        assert_eq!(
            core.package_image(&invite('A'), "p1", "v1").await,
            Some(png)
        );
        // A new version asks again; no version asks nobody.
        core.package_image(&invite('A'), "p1", "v2").await.unwrap();
        assert_eq!(core.package_image(&invite('A'), "p1", "").await, None);
        assert_eq!(
            runner.package_image_calls.lock().unwrap().as_slice(),
            ["p1", "p1", "p1"]
        );
    }

    #[tokio::test]
    async fn server_site_none_when_launcher_false_keeps_plain_data() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        // The site flag is off: the plain page, with the store's data.
        serve_site(&runner, 'A', Some(site(false)), Some(store(true)));
        let s = core.server_site(&invite('A')).await.unwrap().unwrap();
        assert!(!s.launcher);
        assert_eq!(s.server_colour, None);
        assert_eq!(s.banner_url, None);
        assert_eq!(s.room, None, "the plain page keeps the player's room");
        assert!(s.selling);
        assert_eq!(s.packages.len(), 2);
        assert!(runner.store_image_calls.lock().unwrap().is_empty());
        // The flag says yes but the store says no (the plan lapsed): still the plain page.
        serve_site(&runner, 'B', Some(site(true)), Some(store(false)));
        assert!(
            !core
                .server_site(&invite('B'))
                .await
                .unwrap()
                .unwrap()
                .launcher
        );
        // An Engine without the flag: the plain page.
        serve_site(&runner, 'C', None, Some(store(true)));
        assert!(
            !core
                .server_site(&invite('C'))
                .await
                .unwrap()
                .unwrap()
                .launcher
        );
        // No store at all: nothing to show.
        serve_site(&runner, 'D', Some(site(true)), None);
        assert_eq!(core.server_site(&invite('D')).await.unwrap(), None);
        assert_eq!(core.server_site("modrinth:sky").await.unwrap(), None);
    }

    #[tokio::test]
    async fn server_site_unknown_preset_uses_the_players_room() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        let mut flag = site(true);
        flag.preset = "volcano".into();
        // A usable accent: still no colour, since no room's ground to check it against.
        flag.accent = "#ff7a3d".into();
        flag.banner_image_id = String::new();
        serve_site(&runner, 'A', Some(flag), Some(store(true)));
        let s = core.server_site(&invite('A')).await.unwrap().unwrap();
        assert!(s.launcher);
        assert_eq!(s.room, None, "null: the player's own room");
        assert_eq!(s.server_colour, None);
        assert_eq!(s.banner_url, None);
        let json = serde_json::to_value(&s).unwrap();
        assert!(json["room"].is_null() && json["serverColour"].is_null());
    }

    #[tokio::test]
    async fn server_site_known_preset_with_a_bad_accent_has_no_colour() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        let mut flag = site(true);
        flag.accent = "nope".into();
        serve_site(&runner, 'A', Some(flag), Some(store(true)));
        let s = core.server_site(&invite('A')).await.unwrap().unwrap();
        assert_eq!(s.room.as_deref(), Some("nether"));
        assert_eq!(s.server_colour, None);
    }

    #[tokio::test]
    async fn server_site_fails_when_the_invite_view_fails() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        serve_site(&runner, 'A', Some(site(true)), Some(store(true)));
        serve(
            &runner,
            &invite('A'),
            Err(LauncherError::pack(ErrorCode::InviteGone, "gone")),
        );
        // The store answered, but a gone invite is no site: the error is the invite's.
        let err = core.server_site(&invite('A')).await.unwrap_err();
        assert_eq!(err.code, ErrorCode::InviteGone);
    }

    #[tokio::test]
    async fn buy_opens_only_allowed_url() {
        let (core, runner, host, _t) = core(BuildKind::Dev);
        for bad in [
            "https://evil.example/pay",
            "http://checkout.stripe.com/c/pay",
            "https://checkout.stripe.com:8443/c/pay",
        ] {
            *runner.checkout.lock().unwrap() = Some(Ok(checkout(bad)));
            let err = core
                .store_buy(&invite('A'), "p1", "Steve")
                .await
                .unwrap_err();
            assert_eq!(err.code, ErrorCode::StoreCheckoutUrlRefused, "{bad}");
        }
        assert!(host.opened.lock().unwrap().is_empty());

        *runner.checkout.lock().unwrap() = Some(Ok(checkout("https://checkout.stripe.com/c/pay")));
        core.store_buy(&invite('A'), "p1", "Steve").await.unwrap();
        assert_eq!(
            host.opened.lock().unwrap().as_slice(),
            ["https://checkout.stripe.com/c/pay"]
        );
    }

    #[tokio::test]
    async fn receipt_key_is_not_the_token() {
        let (core, runner, host, _t) = core(BuildKind::Dev);
        *runner.checkout.lock().unwrap() = Some(Ok(checkout("https://checkout.stripe.com/c/pay")));
        let started = core.store_buy(&invite('A'), "p1", " Steve ").await.unwrap();
        assert!(!started.receipt_key.is_empty());
        assert!(!started.receipt_key.contains(RECEIPT));
        assert!(!RECEIPT.contains(&started.receipt_key));
        let json = serde_json::to_string(&started).unwrap();
        assert!(!json.contains(RECEIPT));
        // Two checkouts get two keys.
        let again = core.store_buy(&invite('A'), "p1", "Steve").await.unwrap();
        assert_ne!(again.receipt_key, started.receipt_key);

        *runner.receipt.lock().unwrap() = Some(Ok(Receipt {
            package_name: "Torch".into(),
            player_name: "Steve".into(),
            status: ReceiptStatus::Paid,
            deliveries: launcher_core::store::Deliveries {
                pending: 1,
                done: 2,
                failed: 0,
            },
        }));
        let r = core.store_receipt(&started.receipt_key).await.unwrap();
        assert_eq!(r.status, "paid");
        assert_eq!(r.deliveries.done, 2);
        assert_eq!(
            runner.receipt_calls.lock().unwrap().as_slice(),
            [(invite('A'), RECEIPT.to_string())]
        );
        assert_eq!(
            runner.checkouts.lock().unwrap()[0].2,
            "Steve",
            "the name is trimmed"
        );

        core.store_reopen(&started.receipt_key).unwrap();
        assert_eq!(host.opened.lock().unwrap().len(), 3);

        core.store_forget(&started.receipt_key);
        let err = core.store_receipt(&started.receipt_key).await.unwrap_err();
        assert_eq!(err.code, ErrorCode::StoreReceiptGone);
        assert_eq!(
            core.store_receipt("made-up").await.unwrap_err().code,
            ErrorCode::StoreReceiptGone
        );
    }

    #[tokio::test]
    async fn buy_sends_the_device_token_only_to_its_engine() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        *runner.checkout.lock().unwrap() = Some(Ok(checkout("https://checkout.stripe.com/c/pay")));
        // Signed in on the invite's Engine (the fake's engine_for is api.example.com).
        sign_in(&core, "https://api.example.com");
        core.store_buy(&invite('A'), "p1", "Steve").await.unwrap();
        assert_eq!(
            runner.checkouts.lock().unwrap()[0].3,
            Some(player_token('s'))
        );
        // Signed out: no token.
        let (core, runner, _host, _t) = fresh();
        *runner.checkout.lock().unwrap() = Some(Ok(checkout("https://checkout.stripe.com/c/pay")));
        core.store_buy(&invite('A'), "p1", "Steve").await.unwrap();
        assert_eq!(runner.checkouts.lock().unwrap()[0].3, None);
    }

    #[tokio::test]
    async fn buy_on_another_engine_sends_no_token() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        *runner.checkout.lock().unwrap() = Some(Ok(checkout("https://checkout.stripe.com/c/pay")));
        sign_in(&core, "https://other.example.com");
        core.store_buy(&invite('A'), "p1", "Steve").await.unwrap();
        assert_eq!(runner.checkouts.lock().unwrap()[0].3, None);
    }

    #[tokio::test]
    async fn buy_401_forgets_the_session() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core, "https://api.example.com");
        *runner.checkout.lock().unwrap() = Some(Err(LauncherError::auth(
            ErrorCode::PerlandSignedOut,
            "You were signed out of Perland.",
        )));
        let err = core
            .store_buy(&invite('A'), "p1", "Steve")
            .await
            .unwrap_err();
        assert_eq!(err.code, ErrorCode::PerlandSignedOut);
        assert!(core.perland_session().await.is_none());
    }

    #[tokio::test]
    async fn report_sends_the_reason_and_a_cut_note() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        core.store_report(&invite('A'), "pay_to_win", &"x".repeat(1500))
            .await
            .unwrap();
        let reports = runner.reports.lock().unwrap().clone();
        assert_eq!(reports[0].1, ReportReason::PayToWin);
        assert_eq!(reports[0].2.chars().count(), 1000);
        assert!(core.store_report(&invite('A'), "boring", "").await.is_err());
        assert_eq!(runner.reports.lock().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn purchases_go_through_the_session() {
        let (signed_out, _r, _h, _t0) = fresh();
        assert_eq!(
            signed_out.my_purchases().await.unwrap_err().code,
            ErrorCode::PerlandSignedOut
        );
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core, "https://api.example.com");
        *runner.player.purchases.lock().unwrap() = Ok(vec![Purchase {
            id: "pu1".into(),
            store: "emberfall".into(),
            package_name: "Ember VIP".into(),
            kind: "recurring".into(),
            amount_minor: 499,
            currency: "usd".into(),
            status: "paid".into(),
            cancelable: true,
            ..Purchase::default()
        }]);
        let list = core.my_purchases().await.unwrap();
        assert_eq!(list[0].package_name, "Ember VIP");
        assert!(list[0].cancelable);
        core.cancel_purchase("pu1").await.unwrap();
        let calls = runner.player.calls_to("cancel_purchase");
        assert_eq!(calls[0].args, [player_token('s'), "pu1".to_string()]);
        // A 401 signs the launcher out.
        *runner.player.purchases.lock().unwrap() = Err(LauncherError::auth(
            ErrorCode::PerlandSignedOut,
            "You were signed out of Perland.",
        ));
        assert!(core.my_purchases().await.is_err());
        assert!(core.perland_session().await.is_none());
    }
}
