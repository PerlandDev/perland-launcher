//! A Perland server's public store: the Engine's `GET /api/v1/invites/<token>/store` and the
//! page images under `/store/images/<id>`, plus the `site` flag the invite view, the public list
//! and Your servers carry. The token is the credential: nothing here prints one, and every
//! error names the Engine's host only.
//!
//! A store is a bonus, never a blocker: "no store here" (a 404, or a 503 such as
//! `stores_not_configured`) is `Ok(None)`.

use std::{collections::HashMap, fmt};

use reqwest::Url;
use serde::{Deserialize, Serialize};

use crate::{
    error::{ErrorCode, LauncherError, Result},
    http::read_capped,
    invite::{
        client::{host_of, host_trouble, rate_limited, request_failed, unexpected},
        invite_route, InviteClient, InviteLink,
    },
};

/// The longest store page read, in bytes.
const PAGE_CAP: usize = 512 << 10;
/// The largest page image read, in bytes.
const IMAGE_CAP: usize = 4 << 20;

/// What a premium server says about its space in the launcher: the Engine's
/// `{launcher, preset, accent, bannerImageId}`, omitted when the server has none. The crest is
/// the server's icon (`iconVersion`).
#[derive(Clone, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SiteFlag {
    pub launcher: bool,
    pub preset: String,
    pub accent: String,
    pub banner_image_id: String,
}

/// A serde mirror of the Engine's public store. Unknown fields are ignored and every field the
/// Engine may omit has a default. `page` stays raw JSON: the app reads what it draws.
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PublicStore {
    pub name: String,
    pub selling: bool,
    pub launcher: bool,
    pub packages: Vec<StorePackage>,
    pub page: serde_json::Value,
    pub live: StoreLive,
    pub team: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct StorePackage {
    pub id: String,
    pub name: String,
    /// Plain text.
    pub description: String,
    pub category: String,
    pub kind: String,
    pub currency: String,
    pub price_minor: i64,
    pub duration_days: Option<u32>,
    pub interval: Option<String>,
    pub image_version: Option<String>,
    pub bedrock: bool,
    pub featured: bool,
    pub position: i32,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct StoreLive {
    pub recent: Vec<StoreRecent>,
    pub supporters: Vec<StoreSupporter>,
    /// Section id → progress.
    pub goals: HashMap<String, StoreGoal>,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct StoreRecent {
    pub player_name: String,
    pub package_name: String,
    pub at: String,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct StoreSupporter {
    pub player_name: String,
}

/// The month's progress; uncapped, so it may pass 100.
#[derive(Clone, Copy, Debug, Default, Deserialize)]
#[serde(default)]
pub struct StoreGoal {
    pub percent: f64,
}

#[derive(Deserialize)]
struct Envelope {
    data: Option<PublicStore>,
}

fn gone_store(host: &str) -> LauncherError {
    store_error(
        ErrorCode::StoreNotSelling,
        "This store isn't available.",
        host,
    )
}

/// An image id is a short slug, so it is safe in a path.
fn is_image_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn is_image(body: &[u8]) -> bool {
    body.starts_with(b"\x89PNG\r\n\x1a\n")
        || body.starts_with(b"\xFF\xD8\xFF")
        || body.starts_with(b"GIF87a")
        || body.starts_with(b"GIF89a")
        || (body.len() >= 12 && &body[..4] == b"RIFF" && &body[8..12] == b"WEBP")
}

/// A value that never prints: `Debug` shows `***`.
#[derive(Clone, PartialEq, Eq)]
pub struct Secret<T>(T);

impl<T> Secret<T> {
    pub fn new(value: T) -> Self {
        Self(value)
    }
    pub fn expose(&self) -> &T {
        &self.0
    }
}

impl<T> fmt::Debug for Secret<T> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("***")
    }
}

/// Where the player pays and the receipt token that follows the payment.
#[derive(Clone, Debug)]
pub struct Checkout {
    pub url: Url,
    pub receipt: Secret<String>,
}

/// Only Stripe's hosted checkout opens: https, exactly `checkout.stripe.com`, no port, no
/// user info.
pub fn checkout_url_allowed(u: &Url) -> bool {
    u.scheme() == "https"
        && u.host_str() == Some("checkout.stripe.com")
        && u.port().is_none()
        && u.username().is_empty()
        && u.password().is_none()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum ReceiptStatus {
    Pending,
    Paid,
    Failed,
    Refunded,
    #[default]
    Unknown,
}

impl<'de> Deserialize<'de> for ReceiptStatus {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> std::result::Result<Self, D::Error> {
        let raw = String::deserialize(d).unwrap_or_default();
        Ok(match raw.as_str() {
            "pending" => Self::Pending,
            "paid" => Self::Paid,
            "failed" => Self::Failed,
            "refunded" => Self::Refunded,
            _ => Self::Unknown,
        })
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(default)]
pub struct Deliveries {
    pub pending: u32,
    pub done: u32,
    pub failed: u32,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Receipt {
    pub package_name: String,
    pub player_name: String,
    pub status: ReceiptStatus,
    pub deliveries: Deliveries,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ReportReason {
    PayToWin,
    Scam,
    Inappropriate,
    Other,
}

#[derive(Deserialize)]
struct CheckoutData {
    url: String,
    receipt: String,
}

#[derive(Deserialize)]
struct Wrapped<T> {
    data: Option<T>,
}

#[derive(Deserialize)]
struct ErrorBody {
    data: Option<ErrorCodeData>,
    error: Option<ErrorCodeData>,
}

#[derive(Deserialize)]
struct ErrorCodeData {
    code: Option<String>,
}

/// The engine's `data.code` (or `error.code`) of a refused answer, read from a capped body.
async fn refusal_code(response: reqwest::Response) -> Option<String> {
    let body = read_capped(response, 16 << 10).await.ok().flatten()?;
    let parsed: ErrorBody = serde_json::from_slice(&body).ok()?;
    parsed
        .data
        .and_then(|d| d.code)
        .or_else(|| parsed.error.and_then(|e| e.code))
}

/// The Perland session sent was refused (401): the same error the player routes answer.
fn signed_out(host: &str) -> LauncherError {
    LauncherError::auth(
        ErrorCode::PerlandSignedOut,
        "You were signed out of Perland.",
    )
    .with_param("host", host)
}

/// A fresh opaque key (22 base64url characters of 16 random bytes): the app hands the UI this
/// in place of a receipt token.
pub fn new_receipt_key() -> String {
    use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).expect("the operating system has no random source");
    URL_SAFE_NO_PAD.encode(bytes)
}

fn store_error(code: ErrorCode, message: &str, host: &str) -> LauncherError {
    LauncherError::network(code, message).with_param("host", host)
}

impl InviteClient {
    /// Opens a checkout for a package. The device token, when there is one, records the buyer.
    /// The returned URL is only ever Stripe's hosted page (`store_checkout_url_refused`
    /// otherwise).
    pub async fn store_checkout(
        &self,
        link: &InviteLink,
        package_id: &str,
        minecraft_name: &str,
        device_token: Option<&str>,
    ) -> Result<Checkout> {
        let engine = self.engine_for(link).await?;
        let host = host_of(&engine);
        let mut request = self
            .http()
            .post(invite_route(&engine, link, "/store/checkout"))
            .timeout(self.timing().request_timeout)
            .json(&serde_json::json!({
                "packageId": package_id,
                "minecraftName": minecraft_name,
                "returnTo": "launcher",
            }));
        if let Some(token) = device_token {
            request = request.bearer_auth(token);
        }
        let response = request.send().await.map_err(|e| request_failed(&host, e))?;
        let status = response.status().as_u16();
        match status {
            200..=299 => {}
            429 => return Err(rate_limited(&host)),
            // The device token sent expired or was signed out on the Engine.
            401 => return Err(signed_out(&host)),
            400 | 409 | 404 => {
                let code = refusal_code(response).await;
                return Err(match code.as_deref() {
                    Some("minecraft_name_not_found") => store_error(
                        ErrorCode::MinecraftNameNotFound,
                        "That Minecraft name wasn't found.",
                        &host,
                    ),
                    Some("invalid_minecraft_name") => store_error(
                        ErrorCode::InvalidMinecraftName,
                        "That isn't a Minecraft name this package can go to.",
                        &host,
                    ),
                    Some("store_package_unavailable") => store_error(
                        ErrorCode::StorePackageUnavailable,
                        "That package isn't for sale anymore.",
                        &host,
                    ),
                    Some("store_already_subscribed") => store_error(
                        ErrorCode::StoreAlreadySubscribed,
                        "You already have this subscription.",
                        &host,
                    ),
                    Some("store_account_restricted" | "store_not_connected") => store_error(
                        ErrorCode::StoreNotSelling,
                        "This store isn't selling right now.",
                        &host,
                    ),
                    _ if status == 404 => gone_store(&host),
                    _ => unexpected(&host, "the checkout was refused"),
                });
            }
            503 => {
                return Err(store_error(
                    ErrorCode::StoreNotSelling,
                    "This store isn't selling right now.",
                    &host,
                ))
            }
            s => return Err(host_trouble(&host, s)),
        }
        let body = read_capped(response, 64 << 10)
            .await
            .map_err(|e| request_failed(&host, e))?
            .ok_or_else(|| unexpected(&host, "the checkout answer is too large"))?;
        let data: CheckoutData = serde_json::from_slice::<Wrapped<CheckoutData>>(&body)
            .ok()
            .and_then(|w| w.data)
            .ok_or_else(|| unexpected(&host, "the checkout answer isn't valid"))?;
        let url = Url::parse(&data.url)
            .ok()
            .filter(checkout_url_allowed)
            .ok_or_else(|| {
                store_error(
                    ErrorCode::StoreCheckoutUrlRefused,
                    "The payment page isn't one the launcher will open.",
                    &host,
                )
            })?;
        if data.receipt.is_empty() {
            return Err(unexpected(&host, "the checkout has no receipt"));
        }
        Ok(Checkout {
            url,
            receipt: Secret::new(data.receipt),
        })
    }

    /// The receipt of a checkout: status and how many deliveries ran. An unknown token (404) is
    /// `store_not_selling`.
    pub async fn store_receipt(&self, link: &InviteLink, receipt: &str) -> Result<Receipt> {
        let engine = self.engine_for(link).await?;
        let host = host_of(&engine);
        // The token is a URL-safe slug; anything else asks nobody.
        if receipt.is_empty()
            || receipt.len() > 128
            || !receipt
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
        {
            return Err(unexpected(&host, "the receipt token isn't valid"));
        }
        let response = self
            .http()
            .get(invite_route(
                &engine,
                link,
                &format!("/store/receipts/{receipt}"),
            ))
            .timeout(self.timing().request_timeout)
            .send()
            .await
            .map_err(|e| request_failed(&host, e))?;
        match response.status().as_u16() {
            200..=299 => {}
            404 => return Err(gone_store(&host)),
            429 => return Err(rate_limited(&host)),
            s => return Err(host_trouble(&host, s)),
        }
        let body = read_capped(response, 64 << 10)
            .await
            .map_err(|e| request_failed(&host, e))?
            .ok_or_else(|| unexpected(&host, "the receipt is too large"))?;
        serde_json::from_slice::<Wrapped<Receipt>>(&body)
            .ok()
            .and_then(|w| w.data)
            .ok_or_else(|| unexpected(&host, "the receipt isn't valid"))
    }

    /// Reports the store to Perland's staff.
    pub async fn store_report(
        &self,
        link: &InviteLink,
        reason: ReportReason,
        note: &str,
    ) -> Result<()> {
        let engine = self.engine_for(link).await?;
        let host = host_of(&engine);
        let response = self
            .http()
            .post(invite_route(&engine, link, "/store/report"))
            .timeout(self.timing().request_timeout)
            .json(&serde_json::json!({
                "reason": reason,
                "note": note,
                "source": "launcher",
            }))
            .send()
            .await
            .map_err(|e| request_failed(&host, e))?;
        match response.status().as_u16() {
            200..=299 => Ok(()),
            404 => Err(gone_store(&host)),
            429 => Err(rate_limited(&host)),
            400 => Err(unexpected(&host, "the report was refused")),
            s => Err(host_trouble(&host, s)),
        }
    }

    /// The server's public store, or `None` when it has none (404, or a 503 such as
    /// `stores_not_configured`). A 429 is `invite_rate_limited`.
    pub async fn public_store(&self, link: &InviteLink) -> Result<Option<PublicStore>> {
        let engine = self.engine_for(link).await?;
        let host = host_of(&engine);
        let response = self
            .http()
            .get(invite_route(&engine, link, "/store"))
            .timeout(self.timing().request_timeout)
            .send()
            .await
            .map_err(|e| request_failed(&host, e))?;
        match response.status().as_u16() {
            200..=299 => {}
            404 | 503 => return Ok(None),
            429 => return Err(rate_limited(&host)),
            400 => return Err(unexpected(&host, "the store request was refused")),
            s => return Err(host_trouble(&host, s)),
        }
        let body = read_capped(response, PAGE_CAP)
            .await
            .map_err(|e| request_failed(&host, e))?
            .ok_or_else(|| unexpected(&host, "the store page is too large"))?;
        // The parser's own message can quote the body, so it is never shown.
        let envelope: Envelope = serde_json::from_slice(&body)
            .map_err(|_| unexpected(&host, "the store page isn't valid"))?;
        envelope
            .data
            .map(Some)
            .ok_or_else(|| unexpected(&host, "the store page is empty"))
    }

    /// A store page image (PNG, JPEG, GIF or WebP signature checked, at most 4 MiB), or `None`:
    /// no image, or anything going wrong. Never an error; an id that isn't a slug asks nobody.
    pub async fn store_image(&self, link: &InviteLink, image_id: &str) -> Result<Option<Vec<u8>>> {
        if !is_image_id(image_id) {
            return Ok(None);
        }
        Ok(self
            .image_at(link, &format!("/store/images/{image_id}"))
            .await)
    }

    /// A package's picture (signature checked, at most 4 MiB), or `None`, as `store_image`.
    pub async fn package_image(
        &self,
        link: &InviteLink,
        package_id: &str,
    ) -> Result<Option<Vec<u8>>> {
        if !is_image_id(package_id) {
            return Ok(None);
        }
        Ok(self
            .image_at(link, &format!("/store/packages/{package_id}/image"))
            .await)
    }

    async fn image_at(&self, link: &InviteLink, route: &str) -> Option<Vec<u8>> {
        let engine = self.engine_for(link).await.ok()?;
        let response = self
            .http()
            .get(invite_route(&engine, link, route))
            .timeout(self.timing().request_timeout)
            .send()
            .await
            .ok()?;
        if !response.status().is_success() {
            return None;
        }
        let body = read_capped(response, IMAGE_CAP).await.ok().flatten();
        body.filter(|b| is_image(b))
    }
}
