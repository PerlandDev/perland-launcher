//! A server's modpack edited from the launcher (server-managed modpacks spec §6): the Engine's
//! Mod Studio draft (`GET mods`, `GET mods/draft`, `POST mods/apply` with `publish: false`), the
//! change routes that undo, publish and bring a draft up to date, the modpack deploy, and the
//! stack's invite. Every call carries the team's JWT; nothing here prints one.

use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use super::{auth::SessionJwt, stacks::Apply, stacks::StackClient};
use crate::error::Result;

/// The longest answer read, in bytes: a pack lists up to 5,000 mods.
const CAP: usize = 4 << 20;

/// The server's modpack as the caller's draft has it (else the tracked branch).
#[derive(Clone, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PackMods {
    /// The commit the list was read at: the `base` of the next write.
    pub commit: String,
    pub mods: Vec<PackMod>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PackMod {
    /// Its metafile (`mods/<slug>.pw.toml`) or, for an uploaded jar, the jar's path.
    pub file: String,
    pub name: String,
    pub filename: String,
    /// `client`, `server` or `both`.
    pub side: String,
    /// `modrinth`, `curseforge`, `url` or `uploaded`.
    pub origin: String,
    pub project_id: Option<String>,
    pub version_id: Option<String>,
    pub version_number: Option<String>,
    pub icon_url: Option<String>,
}

/// The caller's Mod Studio draft read against the branch it merges into.
#[derive(Clone, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PackDraft {
    pub draft: Option<DraftRef>,
    pub items: Vec<DraftItem>,
    pub warnings: Vec<DraftWarning>,
    pub others: Vec<OtherDraft>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DraftRef {
    /// The change's id.
    pub id: String,
    /// The draft branch's head: what the next undo or publish expects.
    pub head: String,
    pub saved: bool,
    /// The server's branch has commits the draft lacks.
    pub base_moved: bool,
    /// The source tracks another branch now.
    pub stale: bool,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DraftItem {
    /// `add`, `remove`, `update`, `set`, or `upload`.
    pub op: String,
    pub file: String,
    pub project_id: Option<String>,
    pub name: String,
    pub version_id: Option<String>,
    pub version_number: Option<String>,
    /// False for a dependency the Engine added.
    pub requested: bool,
    pub required_by: Vec<String>,
    /// What Undo reverts for this line.
    pub paths: Vec<String>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DraftWarning {
    pub code: String,
    pub file: Option<String>,
    pub project_id: Option<String>,
}

/// A teammate's open draft of the same pack.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct OtherDraft {
    pub author: String,
    pub item_count: u32,
}

impl<'de> Deserialize<'de> for OtherDraft {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> std::result::Result<Self, D::Error> {
        #[derive(Deserialize, Default)]
        #[serde(default)]
        struct Author {
            username: String,
        }
        #[derive(Deserialize, Default)]
        #[serde(rename_all = "camelCase", default)]
        struct Raw {
            author: Author,
            item_count: u32,
        }
        let raw = Raw::deserialize(d)?;
        Ok(OtherDraft {
            author: raw.author.username,
            item_count: raw.item_count,
        })
    }
}

/// One change to the server's modpack. An add comes from Modrinth.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum PackOp {
    Add {
        project_id: String,
        version_id: Option<String>,
    },
    Remove {
        file: String,
    },
}

impl PackOp {
    fn json(&self) -> Value {
        match self {
            PackOp::Add {
                project_id,
                version_id: Some(version),
            } => {
                json!({ "op": "add", "source": "modrinth", "projectId": project_id, "versionId": version })
            }
            PackOp::Add { project_id, .. } => {
                json!({ "op": "add", "source": "modrinth", "projectId": project_id })
            }
            PackOp::Remove { file } => json!({ "op": "remove", "file": file }),
        }
    }
}

/// What a write onto the draft answered.
#[derive(Clone, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Saved {
    /// `saved` for a write onto the draft.
    pub result: String,
    pub head: Option<String>,
    pub code: Option<String>,
    /// What the write did, the dependencies the Engine added included. The draft view marks
    /// every line as asked for; only these steps say which mods needed a dependency.
    pub steps: Vec<PackStep>,
}

/// One thing a write onto the draft did.
#[derive(Clone, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PackStep {
    pub op: String,
    pub file: String,
    pub name: String,
    /// False for a dependency the Engine added.
    pub requested: bool,
    /// The mods that need this dependency.
    pub required_by: Vec<String>,
}

/// A stack's invite: whether it is on and, with the Engine's play site, its link.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct InviteState {
    pub enabled: bool,
    pub url: Option<String>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Head {
    head: String,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Published {
    commit: String,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Deployed {
    result: String,
}

impl StackClient {
    async fn send<T: serde::de::DeserializeOwned>(
        &self,
        jwt: &SessionJwt,
        method: Method,
        path: String,
        body: Option<&Value>,
    ) -> Result<T> {
        let reply = self
            .call(jwt, method, path, body, self.timeout, CAP)
            .await?;
        self.wire.data(&reply)
    }

    /// `GET /{stack}/mods`: the pack at the caller's draft, else at the tracked branch.
    pub async fn pack_mods(&self, jwt: &SessionJwt, stack: &str) -> Result<PackMods> {
        self.send(jwt, Method::GET, self.route(&[stack, "mods"])?, None)
            .await
    }

    /// `GET /{stack}/mods/draft`: the caller's draft and the teammates' ones.
    pub async fn pack_draft(&self, jwt: &SessionJwt, stack: &str) -> Result<PackDraft> {
        self.send(
            jwt,
            Method::GET,
            self.route(&[stack, "mods", "draft"])?,
            None,
        )
        .await
    }

    /// `POST /{stack}/mods/apply` with `publish: false`: `ops` committed onto the caller's
    /// draft (started when there is none) at `base`, nothing merged.
    pub async fn pack_stage(
        &self,
        jwt: &SessionJwt,
        stack: &str,
        base: &str,
        ops: &[PackOp],
    ) -> Result<Saved> {
        let body = json!({
            "base": base,
            "operations": ops.iter().map(PackOp::json).collect::<Vec<_>>(),
            "publish": false,
        });
        self.send(
            jwt,
            Method::POST,
            self.route(&[stack, "mods", "apply"])?,
            Some(&body),
        )
        .await
    }

    /// `POST /{stack}/changes/{change}/revert`: `paths` back to what the server's branch has;
    /// answers the draft's new head.
    pub async fn change_revert(
        &self,
        jwt: &SessionJwt,
        stack: &str,
        change: &str,
        paths: &[String],
        expected_head: &str,
    ) -> Result<String> {
        let body = json!({ "paths": paths, "expectedHead": expected_head });
        let head: Head = self
            .send(
                jwt,
                Method::POST,
                self.route(&[stack, "changes", change, "revert"])?,
                Some(&body),
            )
            .await?;
        Ok(head.head)
    }

    /// `POST /{stack}/changes/{change}/publish`: merges the draft; answers the commit to deploy.
    pub async fn change_publish(
        &self,
        jwt: &SessionJwt,
        stack: &str,
        change: &str,
        expected_head: &str,
    ) -> Result<String> {
        let body = json!({ "expectedHead": expected_head });
        let published: Published = self
            .send(
                jwt,
                Method::POST,
                self.route(&[stack, "changes", change, "publish"])?,
                Some(&body),
            )
            .await?;
        Ok(published.commit)
    }

    /// `POST /{stack}/changes/{change}/restack`: the server's newer commits merged into the
    /// draft; answers its new head.
    pub async fn change_restack(
        &self,
        jwt: &SessionJwt,
        stack: &str,
        change: &str,
    ) -> Result<String> {
        let head: Head = self
            .send(
                jwt,
                Method::POST,
                self.route(&[stack, "changes", change, "restack"])?,
                Some(&json!({})),
            )
            .await?;
        Ok(head.head)
    }

    /// `POST /{stack}/sources/deploy`: the server runs the modpack at `commit`, now (a running
    /// server is warned and restarted inside the request) or at its next start. Answers
    /// `applied` or `pending`.
    pub async fn deploy_modpack(
        &self,
        jwt: &SessionJwt,
        stack: &str,
        commit: &str,
        apply: Apply,
    ) -> Result<String> {
        let mut path = self.route(&[stack, "sources", "deploy"])?;
        if apply == Apply::NextRestart {
            path.push_str("?apply=next-restart");
        }
        let body = json!({ "modpack": { "commit": commit } });
        let reply = self
            .call(
                jwt,
                Method::POST,
                path,
                Some(&body),
                super::api::CREATE_TIMEOUT,
                CAP,
            )
            .await?;
        let deployed: Deployed = self.wire.data(&reply)?;
        Ok(deployed.result)
    }

    /// `GET /{stack}/invite`.
    pub async fn invite(&self, jwt: &SessionJwt, stack: &str) -> Result<InviteState> {
        self.send(jwt, Method::GET, self.route(&[stack, "invite"])?, None)
            .await
    }

    /// `PUT /{stack}/invite {enabled: true}`: the first one makes the invite and its token.
    pub async fn enable_invite(&self, jwt: &SessionJwt, stack: &str) -> Result<InviteState> {
        self.send(
            jwt,
            Method::PUT,
            self.route(&[stack, "invite"])?,
            Some(&json!({ "enabled": true })),
        )
        .await
    }
}
