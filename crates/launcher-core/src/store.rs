//! A Perland server's public store: the Engine's `GET /api/v1/invites/<token>/store` and the
//! page images under `/store/images/<id>`, plus the `site` flag the invite view, the public list
//! and Your servers carry. The token is the credential: nothing here prints one, and every
//! error names the Engine's host only.
//!
//! A store is a bonus, never a blocker: "no store here" (a 404, or a 503 such as
//! `stores_not_configured`) is `Ok(None)`.

use std::collections::HashMap;

use serde::Deserialize;

use crate::{
    error::Result,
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

impl InviteClient {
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
        let Ok(engine) = self.engine_for(link).await else {
            return Ok(None);
        };
        let Ok(response) = self
            .http()
            .get(invite_route(
                &engine,
                link,
                &format!("/store/images/{image_id}"),
            ))
            .timeout(self.timing().request_timeout)
            .send()
            .await
        else {
            return Ok(None);
        };
        if !response.status().is_success() {
            return Ok(None);
        }
        let body = read_capped(response, IMAGE_CAP).await.ok().flatten();
        Ok(body.filter(|b| is_image(b)))
    }
}
