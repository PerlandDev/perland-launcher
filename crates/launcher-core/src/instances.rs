use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};

use crate::{
    error::{ErrorCode, LauncherError, Result},
    fsutil::write_atomic,
    invite::{non_empty, InviteAddress, InviteView, Url},
    locks::InstanceLock,
    meta::loaders::LoaderKind,
};

pub const MAX_NAME_CHARS: usize = 64;
/// Longest slug made from a name, before any `-N` suffix for duplicates.
pub const MAX_SLUG_LEN: usize = 48;
/// Longest valid id: a capped slug plus room for a `-N` suffix.
pub const MAX_ID_LEN: usize = 64;
pub const MIN_MEMORY_MB: u32 = 512;
pub const MAX_MEMORY_MB: u32 = 65_536;
/// The smallest game window, width and height: about what Minecraft's own menus still fit in.
pub const MIN_WINDOW: (u32, u32) = (320, 240);
/// The largest side of a game window: beyond any real screen, and small enough for the game's
/// buffers.
pub const MAX_WINDOW_SIDE: u32 = 16_384;

/// The trimmed name, if it is 1–64 characters.
pub fn validate_name(name: &str) -> Result<String> {
    let trimmed = name.trim();
    let chars = trimmed.chars().count();
    if (1..=MAX_NAME_CHARS).contains(&chars) {
        Ok(trimmed.to_string())
    } else {
        Err(LauncherError::disk(
            ErrorCode::NameInvalid,
            "Instance names must be 1–64 characters",
        )
        .with_param("max", MAX_NAME_CHARS))
    }
}

pub fn validate_memory(memory_mb: u32) -> Result<()> {
    if (MIN_MEMORY_MB..=MAX_MEMORY_MB).contains(&memory_mb) {
        Ok(())
    } else {
        Err(LauncherError::java(
            ErrorCode::MemoryOutOfRange,
            format!("Memory must be between {MIN_MEMORY_MB} and {MAX_MEMORY_MB} MB"),
        )
        .with_param("min", MIN_MEMORY_MB)
        .with_param("max", MAX_MEMORY_MB))
    }
}

/// A window size is `MIN_WINDOW` to `MAX_WINDOW_SIDE` on each side; the other modes have none.
pub fn validate_window(window: &GameWindow) -> Result<()> {
    let GameWindow::Size { width, height } = *window else {
        return Ok(());
    };
    let (min_w, min_h) = MIN_WINDOW;
    if (min_w..=MAX_WINDOW_SIDE).contains(&width) && (min_h..=MAX_WINDOW_SIDE).contains(&height) {
        return Ok(());
    }
    Err(LauncherError::disk(
        ErrorCode::WindowSizeInvalid,
        format!(
            "The window must be at least {min_w} × {min_h} and at most {MAX_WINDOW_SIDE} on each side"
        ),
    )
    .with_param("minWidth", min_w)
    .with_param("minHeight", min_h)
    .with_param("max", MAX_WINDOW_SIDE))
}

pub fn validate_java(java: &JavaSettings) -> Result<()> {
    validate_memory(java.memory_mb)?;
    if let Some(path) = &java.path {
        crate::play::custom_java(path)?;
    }
    crate::launch::jvm_args::parse(&java.args)?;
    Ok(())
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct DamagedInstance {
    pub id: String,
    pub error: LauncherError,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct InstanceListing {
    pub instances: Vec<Instance>,
    pub damaged: Vec<DamagedInstance>,
}

/// Where an instance's content comes from. `Mrpack` is an imported file, kept in the object
/// cache under its sha1; `name` is only for display.
#[derive(Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum SourceRef {
    None,
    Packwiz {
        url: String,
    },
    Mrpack {
        name: String,
        sha1: String,
    },
    #[serde(rename_all = "camelCase")]
    Modrinth {
        project_id: String,
        version_id: String,
    },
    /// A Perland server's invite. `invite` is the canonical invite URL (a credential: `Debug`
    /// hides its token); `engine` is the Engine it was last found at.
    Perland {
        invite: String,
        engine: String,
    },
}

// Manual Debug: a Perland invite URL holds its token.
impl std::fmt::Debug for SourceRef {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            SourceRef::None => f.write_str("None"),
            SourceRef::Packwiz { url } => f.debug_struct("Packwiz").field("url", url).finish(),
            SourceRef::Mrpack { name, sha1 } => f
                .debug_struct("Mrpack")
                .field("name", name)
                .field("sha1", sha1)
                .finish(),
            SourceRef::Modrinth {
                project_id,
                version_id,
            } => f
                .debug_struct("Modrinth")
                .field("project_id", project_id)
                .field("version_id", version_id)
                .finish(),
            SourceRef::Perland { invite, engine } => f
                .debug_struct("Perland")
                .field("invite", &crate::invite::shown_invite(invite))
                .field("engine", engine)
                .finish(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LoaderSpec {
    pub kind: LoaderKind,
    pub version: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct GameSpec {
    pub minecraft: String,
    #[serde(default)]
    pub loader: Option<LoaderSpec>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UpdatePolicy {
    Auto,
    #[default]
    Ask,
    Pinned,
}

/// A server's state, as its invite view last said.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ServerStatus {
    Online,
    Starting,
    Sleeping,
    Offline,
}

impl ServerStatus {
    /// The Engine's word; anything else (a newer Engine's state) is `None`, shown as "Unknown".
    pub fn parse(s: &str) -> Option<ServerStatus> {
        match s {
            "online" => Some(ServerStatus::Online),
            "starting" => Some(ServerStatus::Starting),
            "sleeping" => Some(ServerStatus::Sleeping),
            "offline" => Some(ServerStatus::Offline),
            _ => None,
        }
    }
}

/// Where the game connects: a validated host (a DNS name or an IP literal) and a port.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ServerAddress {
    /// Lowercase; an IPv6 literal without brackets.
    pub host: String,
    pub port: u16,
}

/// A DNS name or an IP literal: no leading `-`, no whitespace, at most 253 characters.
pub fn valid_host(host: &str) -> bool {
    if host.is_empty()
        || host.len() > 253
        || host.starts_with('-')
        || host.chars().any(|c| c.is_whitespace() || c.is_control())
    {
        return false;
    }
    let bare = host
        .strip_prefix('[')
        .and_then(|h| h.strip_suffix(']'))
        .unwrap_or(host);
    if bare.parse::<std::net::IpAddr>().is_ok() {
        return true;
    }
    let name = host.strip_suffix('.').unwrap_or(host);
    !name.is_empty()
        && name.split('.').all(|label| {
            (1..=63).contains(&label.len())
                && !label.starts_with('-')
                && !label.ends_with('-')
                && label
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'-')
        })
}

/// The port a join name answers on: Perland routes every `GAME_DOMAIN` name for Java on 25565.
pub const JOIN_PORT: u16 = 25565;

/// A server's join name (`survival.perland.world`): a DNS name with a dot and no port, lowercase,
/// or `None` for anything else. Players type it as it is; the game connects to it on
/// [`JOIN_PORT`].
pub fn join_name(raw: Option<&str>) -> Option<String> {
    let name = raw?.trim();
    let name = name.strip_suffix('.').unwrap_or(name);
    (name.contains('.') && name.parse::<std::net::IpAddr>().is_err() && valid_host(name))
        .then(|| name.to_ascii_lowercase())
}

impl ServerAddress {
    /// `None` unless `host` passes [`valid_host`] and `port` is 1–65535. The address reaches the
    /// game's arguments, so nothing else gets through.
    pub fn new(host: &str, port: i64) -> Option<ServerAddress> {
        let port = u16::try_from(port).ok().filter(|p| *p != 0)?;
        if !valid_host(host) {
            return None;
        }
        let bare = host
            .strip_prefix('[')
            .and_then(|h| h.strip_suffix(']'))
            .unwrap_or(host);
        Some(ServerAddress {
            host: bare.to_ascii_lowercase(),
            port,
        })
    }

    /// From the view: its join name on [`JOIN_PORT`] when it has one, else its host, or the
    /// Engine's host when it has none (as the invite page does).
    pub fn from_view(address: &InviteAddress, engine: &Url) -> Option<ServerAddress> {
        if let Some(join) = address.join_name() {
            return ServerAddress::new(&join, i64::from(JOIN_PORT));
        }
        let host = non_empty(&address.host).or(engine.host_str())?;
        ServerAddress::new(host, address.port)
    }

    /// `host:port`, with brackets around an IPv6 literal: what quick play takes and players type.
    pub fn display(&self) -> String {
        if self.host.contains(':') {
            format!("[{}]:{}", self.host, self.port)
        } else {
            format!("{}:{}", self.host, self.port)
        }
    }
}

const ACCENTS: [&str; 4] = ["cyan", "blue", "violet", "magenta"];

/// The team accent: one of the Engine's four, `other` for anything else, `None` when unset.
pub fn accent_of(raw: &str) -> Option<String> {
    let accent = raw.trim();
    if accent.is_empty() {
        None
    } else if ACCENTS.contains(&accent) {
        Some(accent.to_string())
    } else {
        Some("other".to_string())
    }
}

/// Seconds since the Unix epoch.
pub fn unix_now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

/// What a server instance knows about its server, from the last invite view read.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerLink {
    /// Last known and validated. Kept when the link stops working.
    #[serde(default)]
    pub address: Option<ServerAddress>,
    /// The name players see at the last read: the server's display name, else its name.
    pub name: String,
    /// `cyan | blue | violet | magenta | other`.
    #[serde(default)]
    pub accent: Option<String>,
    #[serde(default)]
    pub whitelisted: bool,
    #[serde(default)]
    pub last_status: Option<ServerStatus>,
    /// Unix seconds of the last successful view read.
    #[serde(default)]
    pub last_seen: Option<i64>,
    /// The last read said `invite_gone`.
    #[serde(default)]
    pub gone: bool,
    /// The server's join name at the last read, shown in place of `address` (which is then that
    /// name on [`JOIN_PORT`]). Kept with `address` when the link stops working.
    #[serde(default)]
    pub join: Option<String>,
    /// The team and server behind the invite, once the launcher learned the player runs it
    /// (server-managed modpacks spec §6.2). The invite view doesn't say, so a read keeps it.
    #[serde(default)]
    pub manage: Option<ServerManage>,
}

/// Which of the player's teams runs a server, and its stack name there.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerManage {
    pub tenant_id: String,
    pub stack: String,
}

impl ServerLink {
    pub fn from_view(view: &InviteView, engine: &Url, now: i64) -> ServerLink {
        ServerLink {
            address: ServerAddress::from_view(&view.address, engine),
            name: view.shown_name().chars().take(MAX_NAME_CHARS).collect(),
            accent: accent_of(&view.team.accent),
            whitelisted: view.whitelisted,
            last_status: view.status(),
            last_seen: Some(now),
            gone: false,
            join: view.address.join_name(),
            manage: None,
        }
    }

    /// A successful read. Everything follows the view, except that an invalid address keeps
    /// the last good one.
    pub fn refresh(&mut self, view: &InviteView, engine: &Url, now: i64) {
        let last = self.address.take();
        let last_join = self.join.take();
        let manage = self.manage.take();
        *self = ServerLink::from_view(view, engine, now);
        self.manage = manage;
        if self.address.is_none() {
            self.address = last;
            self.join = last_join;
        }
    }

    /// The read said `invite_gone`: only `gone` changes.
    pub fn mark_gone(&mut self) {
        self.gone = true;
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JavaSettings {
    #[serde(default)]
    pub path: Option<PathBuf>,
    #[serde(default = "default_memory_mb")]
    pub memory_mb: u32,
    /// Extra Java arguments, exactly as the player typed them.
    #[serde(default)]
    pub args: String,
}

fn default_memory_mb() -> u32 {
    4096
}

impl Default for JavaSettings {
    fn default() -> Self {
        Self {
            path: None,
            memory_mb: default_memory_mb(),
            args: String::new(),
        }
    }
}

/// Where an instance's picture comes from: the launcher's choice, a generated landscape the
/// player picked, or their own file.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ArtMode {
    Generated,
    Custom,
    /// Also what an unknown mode from a newer launcher loads as, so a downgrade doesn't mark the
    /// instance damaged. (`serde(other)` must be the last variant.)
    #[default]
    #[serde(other)]
    Auto,
}

/// Where an instance's icon comes from, apart from its background: the generated monogram, the
/// player's own file, or the pack's icon.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum IconMode {
    Generated,
    Custom,
    /// Also what an unknown mode from a newer launcher loads as, like `ArtMode`.
    #[default]
    #[serde(other)]
    Auto,
}

/// How the game's window opens. `Default` passes nothing, so the game opens as it always has
/// (its own size, or full screen when its options say so).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "mode", rename_all = "lowercase")]
pub enum GameWindow {
    #[default]
    Default,
    Size {
        width: u32,
        height: u32,
    },
    Fullscreen,
}

/// `GameWindow`, or `Default` for anything it can't read (a newer launcher's mode, a hand
/// edit), so the instance isn't marked damaged over a window size.
fn lenient_window<'de, D: serde::Deserializer<'de>>(
    deserializer: D,
) -> std::result::Result<GameWindow, D::Error> {
    let value = serde_json::Value::deserialize(deserializer)?;
    Ok(serde_json::from_value(value).unwrap_or_default())
}

/// Which point of a background picture stays in view when the marquee crops it, as percentages
/// of its width and height (0 to 100, like CSS `object-position`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Focus {
    pub x: u8,
    pub y: u8,
}

impl Focus {
    /// The largest value either axis takes.
    pub const MAX: u8 = 100;
}

/// The smallest and largest background zoom: the picture's height in percent of the marquee's
/// (100 is as tall as the marquee).
pub const MIN_BANNER_ZOOM: u16 = 25;
pub const MAX_BANNER_ZOOM: u16 = 500;

/// The narrowest and widest marquee shape a background view keeps: its width per 1000 of its
/// height (1500 is 3:2).
pub const MIN_BANNER_ASPECT: u16 = 500;
pub const MAX_BANNER_ASPECT: u16 = 5000;

/// What fills the marquee around a background picture zoomed out until it no longer covers
/// it: the panel's own dark ground, or the same picture as big dark pixels.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BannerEdges {
    Pixel,
    /// Also what an unknown kind from a newer launcher loads as.
    #[default]
    #[serde(other)]
    Dark,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Instance {
    pub id: String,
    pub name: String,
    pub source: SourceRef,
    pub game: GameSpec,
    #[serde(default)]
    pub update_policy: UpdatePolicy,
    #[serde(default)]
    pub optional_choices: BTreeMap<String, bool>,
    #[serde(default)]
    pub java: JavaSettings,
    /// How the game's window opens.
    #[serde(default, deserialize_with = "lenient_window")]
    pub window: GameWindow,
    /// Set for server instances (`SourceRef::Perland`): what the invite view last said.
    #[serde(default)]
    pub server: Option<ServerLink>,
    /// What the generated landscape is drawn from. Pinned to the first id when a rename moves the
    /// folder, so the picture doesn't change with the name; the player can set it too.
    #[serde(default)]
    pub art_seed: Option<String>,
    /// The background's mode (`art_seed` is its landscape).
    #[serde(default)]
    pub art: ArtMode,
    /// The icon's mode. `None` means never chosen; see `icon_mode`.
    #[serde(default)]
    pub icon: Option<IconMode>,
    /// Which part of a background picture (an upload or the pack's art) the marquee shows.
    /// `None` is the default, the bottom middle; generated landscapes ignore it.
    #[serde(default)]
    pub banner_focus: Option<Focus>,
    /// How big a background picture is drawn: its height in percent of the marquee's. `None` is
    /// the size that just covers the marquee, whatever its shape.
    #[serde(default)]
    pub banner_zoom: Option<u16>,
    /// What fills the marquee around a picture zoomed out below 100. `None` is `Dark`.
    #[serde(default)]
    pub banner_edges: Option<BannerEdges>,
    /// The marquee's shape when the view was chosen: its width per 1000 of its height. At any
    /// other shape the part of the picture framed then stays in view whole. `None` (a view from
    /// before shapes were kept) is 3:2.
    #[serde(default)]
    pub banner_aspect: Option<u16>,
    /// Set by going back on an instance that checks for updates: sync is skipped until the
    /// player updates again, or the source's version equals `version`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub update_hold: Option<UpdateHold>,
    /// A server instance's trust step, answered: the player said they trust the server whose
    /// [`server_key`] this is, so its pack may install. `None` until then, and again after they
    /// take it back. It stays through a new invite link to the same server, never to another.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub server_trust: Option<ServerTrust>,
}

/// The player trusted a server at the trust step. Whether its pack updates on its own is
/// `update_policy` (`auto` or `ask`), chosen at the same step.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerTrust {
    /// The [`server_key`] of the server trusted.
    pub server: String,
    /// Unix seconds.
    pub at: i64,
}

impl Instance {
    /// Whether the player trusted the server `key` names for this instance.
    pub fn trusts(&self, key: &str) -> bool {
        self.server_trust.as_ref().is_some_and(|t| t.server == key)
    }
}

/// What names a server for the trust step, whatever invite link reaches it: an owner can
/// regenerate the token, but not the server's join name (unique under the Engine's game
/// domain) or its address. An Engine with neither falls back to its host and the server's own
/// name, which never changes. Lowercase, so spellings match.
pub fn server_key(view: &InviteView, engine: &Url) -> String {
    let key = if let Some(join) = view.address.join_name() {
        format!("join:{join}")
    } else if let Some(address) = ServerAddress::from_view(&view.address, engine) {
        format!("address:{}", address.display())
    } else {
        format!(
            "name:{}/{}",
            engine.host_str().unwrap_or_default(),
            view.name.trim()
        )
    };
    key.to_lowercase()
}

/// Updates paused because the player went back to an earlier pack version.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UpdateHold {
    /// Unix seconds.
    pub since: u64,
    /// The restored pack version.
    pub version: String,
}

impl Instance {
    /// The icon's mode with a never-chosen icon resolved: a round-1 upload (`art == Custom`)
    /// keeps filling both places, anything else is `Auto`.
    pub fn icon_mode(&self) -> IconMode {
        match (self.icon, self.art) {
            (Some(mode), _) => mode,
            (None, ArtMode::Custom) => IconMode::Custom,
            (None, _) => IconMode::Auto,
        }
    }
}

pub struct InstanceStore {
    dir: PathBuf,
}

impl InstanceStore {
    pub fn new(dir: impl Into<PathBuf>) -> Self {
        Self { dir: dir.into() }
    }

    /// The accessors below (`instance_dir`, `game_dir`, `perland_dir`) join `id` onto the store
    /// directory as-is: they expect an id already validated via `create`, `load` or `list`
    /// (or `is_valid_instance_id`).
    pub fn instance_dir(&self, id: &str) -> PathBuf {
        self.dir.join(id)
    }

    /// See `instance_dir`: expects an already validated id.
    pub fn game_dir(&self, id: &str) -> PathBuf {
        self.instance_dir(id).join("minecraft")
    }

    /// See `instance_dir`: expects an already validated id.
    pub fn perland_dir(&self, id: &str) -> PathBuf {
        self.instance_dir(id).join(".perland")
    }

    fn json_path(&self, id: &str) -> PathBuf {
        self.instance_dir(id).join("instance.json")
    }

    /// The first of `base`, `base-2`, `base-3`, … that has no folder yet.
    async fn free_id(&self, base: &str) -> Result<String> {
        let mut id = base.to_string();
        let mut n = 2;
        while tokio::fs::try_exists(self.instance_dir(&id)).await? {
            id = format!("{base}-{n}");
            n += 1;
        }
        Ok(id)
    }

    pub async fn create(&self, name: &str, game: GameSpec) -> Result<Instance> {
        let name = validate_name(name)?;
        let id = self.free_id(&slugify(&name)).await?;
        let instance = Instance {
            id,
            name,
            source: SourceRef::None,
            game,
            update_policy: UpdatePolicy::Ask,
            optional_choices: BTreeMap::new(),
            java: JavaSettings::default(),
            window: GameWindow::Default,
            server: None,
            art_seed: None,
            art: ArtMode::Auto,
            icon: None,
            banner_focus: None,
            banner_zoom: None,
            banner_edges: None,
            banner_aspect: None,
            update_hold: None,
            server_trust: None,
        };
        tokio::fs::create_dir_all(self.game_dir(&instance.id)).await?;
        tokio::fs::create_dir_all(self.perland_dir(&instance.id)).await?;
        self.save(&instance).await?;
        Ok(instance)
    }

    /// Writes `instance.json` into the instance's existing folder. Refused with `instance_not_found`
    /// when the folder is gone, so a save that loaded before a rename moved the folder can't
    /// recreate the old one.
    pub async fn save(&self, instance: &Instance) -> Result<()> {
        check_id(&instance.id)?;
        if !tokio::fs::metadata(self.instance_dir(&instance.id))
            .await
            .is_ok_and(|m| m.is_dir())
        {
            return Err(not_found(&instance.id));
        }
        let bytes = serde_json::to_vec_pretty(instance).map_err(|e| {
            LauncherError::disk(ErrorCode::DiskWriteFailed, "Couldn't save the instance")
                .with_param("item", "instance")
                .with_detail(e)
        })?;
        write_atomic(&self.json_path(&instance.id), &bytes).await
    }

    pub async fn load(&self, id: &str) -> Result<Instance> {
        check_id(id)?;
        let path = self.json_path(id);
        let bytes = tokio::fs::read(&path)
            .await
            .map_err(|e| not_found(id).with_detail(e))?;
        let mut instance: Instance = serde_json::from_slice(&bytes).map_err(|e| {
            LauncherError::disk(
                ErrorCode::InstanceDamaged,
                format!("The settings file of \"{id}\" is damaged"),
            )
            .with_param("id", id)
            .with_fix("Restore instance.json from a backup or recreate the instance")
            .with_detail(e)
        })?;
        // The folder is the truth: a file copied or restored under another name still answers
        // to the folder it sits in.
        instance.id = id.to_string();
        Ok(instance)
    }

    pub async fn list(&self) -> Result<Vec<Instance>> {
        let mut out = Vec::new();
        let mut entries = match tokio::fs::read_dir(&self.dir).await {
            Ok(rd) => rd,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(out),
            Err(e) => return Err(e.into()),
        };
        while let Some(entry) = entries.next_entry().await? {
            let id = entry.file_name().to_string_lossy().into_owned();
            if is_instance_dir(&entry.path()) {
                if let Ok(instance) = self.load(&id).await {
                    out.push(instance);
                }
            }
        }
        out.sort_by_key(|i| i.name.to_lowercase());
        Ok(out)
    }

    /// Every instance, plus the folders whose `instance.json` couldn't be read.
    pub async fn list_all(&self) -> Result<InstanceListing> {
        let mut listing = InstanceListing::default();
        let mut entries = match tokio::fs::read_dir(&self.dir).await {
            Ok(rd) => rd,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(listing),
            Err(e) => return Err(e.into()),
        };
        while let Some(entry) = entries.next_entry().await? {
            let id = entry.file_name().to_string_lossy().into_owned();
            // Folders the launcher could never have created are not ours to report.
            if !is_valid_instance_id(&id) || !is_instance_dir(&entry.path()) {
                continue;
            }
            match self.load(&id).await {
                Ok(instance) => listing.instances.push(instance),
                Err(error) => listing.damaged.push(DamagedInstance { id, error }),
            }
        }
        listing.instances.sort_by_key(|i| i.name.to_lowercase());
        listing.damaged.sort_by(|a, b| a.id.cmp(&b.id));
        Ok(listing)
    }

    /// Save changes to an existing instance after validating them.
    pub async fn update(&self, instance: &Instance) -> Result<Instance> {
        check_id(&instance.id)?;
        let mut instance = instance.clone();
        instance.name = validate_name(&instance.name)?;
        validate_java(&instance.java)?;
        validate_window(&instance.window)?;
        self.load(&instance.id).await?;
        self.save(&instance).await?;
        Ok(instance)
    }

    /// Change the display name, and move the folder to the new name's slug unless the id is
    /// already in that slug's family. The returned `id` may differ from `id`. Refused with
    /// `instance_locked` while anything holds the instance, and nothing changes if the OS says
    /// the folder is in use (`instance_folder_in_use`).
    pub async fn rename(&self, id: &str, name: &str) -> Result<Instance> {
        let mut instance = self.load(id).await?;
        let name = validate_name(name)?;
        let base = slugify(&name);
        if same_family(id, &base) {
            instance.name = name;
            self.save(&instance).await?;
            return Ok(instance);
        }

        let new_id = self.free_id(&base).await?;
        let lock = InstanceLock::try_acquire(&self.perland_dir(id))?;
        // Windows can't rename a folder that has a file open inside it.
        drop(lock);
        let (old_dir, new_dir) = (self.instance_dir(id), self.instance_dir(&new_id));
        tokio::fs::rename(&old_dir, &new_dir)
            .await
            .map_err(|e| rename_io_error(e, id))?;

        instance.id = new_id;
        instance.art_seed.get_or_insert_with(|| id.to_string());
        instance.name = name;
        if let Err(e) = self.save(&instance).await {
            // Put the folder back so the instance isn't left under a name it didn't ask for.
            let _ = tokio::fs::rename(&new_dir, &old_dir).await;
            return Err(e);
        }
        Ok(instance)
    }

    pub async fn delete(&self, id: &str) -> Result<()> {
        check_id(id)?;
        let dir = self.instance_dir(id);
        if !tokio::fs::try_exists(&dir).await? {
            return Err(not_found(id));
        }
        tokio::fs::remove_dir_all(&dir).await?;
        Ok(())
    }
}

/// True for exactly the ids `create` can produce: a slug (capped at `MAX_SLUG_LEN`) plus an
/// optional `-N` suffix. Rejects path separators, `.`/`..`, absolute paths and Windows device names.
pub fn is_valid_instance_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= MAX_ID_LEN && finish_slug(slug_core(id), None) == id
}

/// True when `id` is `base` or `base-N` (N ≥ 2): the ids `create` makes for one slug, so a
/// rename to a name with that slug has no reason to move the folder.
pub fn same_family(id: &str, base: &str) -> bool {
    match id.strip_prefix(base) {
        Some("") => true,
        Some(rest) => rest.strip_prefix('-').is_some_and(|n| {
            n.bytes().all(|b| b.is_ascii_digit()) && n.parse::<u32>().is_ok_and(|n| n >= 2)
        }),
        None => false,
    }
}

/// An error from moving an instance's folder. A refusal by the OS (another program holds a
/// file in it) becomes `instance_folder_in_use`.
pub fn rename_io_error(e: std::io::Error, id: &str) -> LauncherError {
    if crate::fsutil::is_in_use(&e) {
        LauncherError::disk(
            ErrorCode::InstanceFolderInUse,
            "Another program is using this instance's folder",
        )
        .with_fix("Close any window or program using the folder, then try again")
        .with_param("id", id)
        .with_detail(e)
    } else {
        LauncherError::disk(
            ErrorCode::DiskWriteFailed,
            "Couldn't rename the instance's folder",
        )
        .with_param("item", "instance")
        .with_detail(e)
    }
}

fn not_found(id: &str) -> LauncherError {
    LauncherError::disk(
        ErrorCode::InstanceNotFound,
        format!("Instance \"{id}\" wasn't found"),
    )
    .with_param("id", id)
}

fn check_id(id: &str) -> Result<()> {
    if is_valid_instance_id(id) {
        Ok(())
    } else {
        Err(
            LauncherError::disk(ErrorCode::InstanceIdInvalid, "That instance id isn't valid")
                .with_detail(id),
        )
    }
}

fn is_instance_dir(path: &Path) -> bool {
    path.join("instance.json").is_file()
}

const WINDOWS_RESERVED: [&str; 22] = [
    "con", "prn", "aux", "nul", "com1", "com2", "com3", "com4", "com5", "com6", "com7", "com8",
    "com9", "lpt1", "lpt2", "lpt3", "lpt4", "lpt5", "lpt6", "lpt7", "lpt8", "lpt9",
];

/// A folder-safe id: lowercase ASCII letters/digits joined by single dashes, at most
/// `MAX_SLUG_LEN` long; never empty, never a Windows device name.
pub fn slugify(name: &str) -> String {
    finish_slug(slug_core(name), Some(MAX_SLUG_LEN))
}

fn slug_core(name: &str) -> String {
    let mut slug = String::new();
    let mut last_dash = false;
    for c in name.trim().chars() {
        if c.is_ascii_alphanumeric() {
            slug.push(c.to_ascii_lowercase());
            last_dash = false;
        } else if !last_dash && !slug.is_empty() {
            slug.push('-');
            last_dash = true;
        }
    }
    slug
}

fn finish_slug(mut slug: String, cap: Option<usize>) -> String {
    if let Some(cap) = cap {
        slug.truncate(cap); // ASCII only, so any index is a char boundary
    }
    while slug.ends_with('-') {
        slug.pop();
    }
    if slug.is_empty() {
        "instance".to_string()
    } else if WINDOWS_RESERVED.contains(&slug.as_str()) {
        format!("{slug}-instance")
    } else {
        slug
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ErrorCategory;

    fn vanilla(mc: &str) -> GameSpec {
        GameSpec {
            minecraft: mc.into(),
            loader: None,
        }
    }

    #[test]
    fn slugify_handles_reserved_and_symbols() {
        assert_eq!(slugify("Asalith Fields"), "asalith-fields");
        assert_eq!(slugify("  ¡Hola Mundo!  "), "hola-mundo");
        assert_eq!(slugify("!!!"), "instance");
        assert_eq!(slugify("CON"), "con-instance");
        assert_eq!(slugify("lpt1"), "lpt1-instance");
        assert_eq!(slugify("Fabric 1.21 / test"), "fabric-1-21-test");
    }

    #[tokio::test]
    async fn create_load_round_trip() {
        let tmp = tempfile::tempdir().unwrap();
        let store = InstanceStore::new(tmp.path());
        let game = GameSpec {
            minecraft: "1.20.1".into(),
            loader: Some(LoaderSpec {
                kind: LoaderKind::Fabric,
                version: "0.16.14".into(),
            }),
        };
        let created = store.create("Asalith Fields", game).await.unwrap();
        assert_eq!(created.id, "asalith-fields");
        assert!(store.game_dir("asalith-fields").is_dir());
        assert!(store.perland_dir("asalith-fields").is_dir());
        assert_eq!(store.load("asalith-fields").await.unwrap(), created);
        let raw =
            std::fs::read_to_string(store.instance_dir("asalith-fields").join("instance.json"))
                .unwrap();
        assert!(raw.contains("\"updatePolicy\": \"ask\""), "{raw}");
        assert!(raw.contains("\"kind\": \"none\""), "{raw}");
        assert!(raw.contains("\"memoryMb\": 4096"), "{raw}");
    }

    #[tokio::test]
    async fn duplicate_names_get_suffix() {
        let tmp = tempfile::tempdir().unwrap();
        let store = InstanceStore::new(tmp.path());
        assert_eq!(
            store.create("Pack", vanilla("1.21.1")).await.unwrap().id,
            "pack"
        );
        assert_eq!(
            store.create("Pack", vanilla("1.21.1")).await.unwrap().id,
            "pack-2"
        );
        assert_eq!(
            store.create("pack!", vanilla("1.21.1")).await.unwrap().id,
            "pack-3"
        );
    }

    #[tokio::test]
    async fn list_is_sorted_and_tolerates_missing_dir() {
        let tmp = tempfile::tempdir().unwrap();
        let store = InstanceStore::new(tmp.path().join("instances"));
        assert!(store.list().await.unwrap().is_empty());
        store.create("zeta", vanilla("1.21.1")).await.unwrap();
        store.create("Alpha", vanilla("1.21.1")).await.unwrap();
        let names: Vec<String> = store
            .list()
            .await
            .unwrap()
            .into_iter()
            .map(|i| i.name)
            .collect();
        assert_eq!(names, vec!["Alpha", "zeta"]);
    }

    #[tokio::test]
    async fn missing_instance_is_disk_error() {
        let tmp = tempfile::tempdir().unwrap();
        let err = InstanceStore::new(tmp.path())
            .load("nope")
            .await
            .unwrap_err();
        assert_eq!(err.category, ErrorCategory::Disk);
    }

    #[test]
    fn instance_id_validation() {
        for ok in ["pack-2", "con-instance", "instance"] {
            assert!(is_valid_instance_id(ok), "{ok}");
        }
        for bad in [
            "CON", "Pack", "a--b", "a-", "", ".", "..", "../x", "a/b", "C:\\x", "/abs",
        ] {
            assert!(!is_valid_instance_id(bad), "{bad}");
        }
    }

    #[tokio::test]
    async fn load_rejects_unsafe_ids() {
        let tmp = tempfile::tempdir().unwrap();
        let store = InstanceStore::new(tmp.path().join("instances"));
        for bad in ["../x", "a/b", "", ".", "C:\\x", "/abs"] {
            let err = store.load(bad).await.unwrap_err();
            assert_eq!(err.category, ErrorCategory::Disk, "{bad}");
        }
    }

    #[tokio::test]
    async fn save_rejects_unsafe_id_and_writes_nothing_outside() {
        let tmp = tempfile::tempdir().unwrap();
        let store_dir = tmp.path().join("instances");
        std::fs::create_dir_all(&store_dir).unwrap();
        let store = InstanceStore::new(&store_dir);
        let mut instance = store.create("Pack", vanilla("1.21.1")).await.unwrap();
        instance.id = "../evil".into();
        let err = store.save(&instance).await.unwrap_err();
        assert_eq!(err.category, ErrorCategory::Disk);
        assert!(!tmp.path().join("evil").exists());
        let entries: Vec<_> = std::fs::read_dir(tmp.path()).unwrap().collect();
        assert_eq!(
            entries.len(),
            1,
            "only the store dir may exist in the parent"
        );
    }

    #[test]
    fn modrinth_source_uses_camel_case() {
        let s = SourceRef::Modrinth {
            project_id: "abc".into(),
            version_id: "def".into(),
        };
        assert_eq!(
            serde_json::to_string(&s).unwrap(),
            r#"{"kind":"modrinth","projectId":"abc","versionId":"def"}"#
        );
    }

    #[test]
    fn perland_sources_round_trip_and_hide_their_token() {
        let token = "A".repeat(43);
        let source = SourceRef::Perland {
            invite: format!("https://play.example.com/{token}"),
            engine: "https://api.example.com/".into(),
        };
        let json = serde_json::to_value(&source).unwrap();
        assert_eq!(json["kind"], "perland");
        assert_eq!(json["engine"], "https://api.example.com/");
        let back: SourceRef = serde_json::from_value(json).unwrap();
        assert_eq!(back, source);
        let shown = format!("{source:?}");
        assert!(!shown.contains(&token), "{shown}");
        assert!(shown.contains("play.example.com/<invite>"), "{shown}");
        assert_eq!(format!("{:?}", SourceRef::None), "None");
    }

    #[test]
    fn mrpack_source_names_the_cached_archive() {
        let s = SourceRef::Mrpack {
            name: "Pack-1.0.mrpack".into(),
            sha1: "aaf4c61ddcc5e8a2dabede0f3b482cd9aea9434d".into(),
        };
        assert_eq!(
            serde_json::to_string(&s).unwrap(),
            r#"{"kind":"mrpack","name":"Pack-1.0.mrpack","sha1":"aaf4c61ddcc5e8a2dabede0f3b482cd9aea9434d"}"#
        );
    }

    use crate::ErrorCode;

    #[tokio::test]
    async fn long_names_cap_slug_and_suffix_stays_valid() {
        let tmp = tempfile::tempdir().unwrap();
        let store = InstanceStore::new(tmp.path());
        let name = "A".repeat(60);
        let first = store.create(&name, vanilla("1.21.1")).await.unwrap();
        assert_eq!(first.id.len(), MAX_SLUG_LEN);
        let second = store.create(&name, vanilla("1.21.1")).await.unwrap();
        assert_eq!(second.id, format!("{}-2", first.id));
        assert!(is_valid_instance_id(&second.id), "{}", second.id);
        assert_eq!(store.load(&second.id).await.unwrap().name, name);
    }

    #[tokio::test]
    async fn names_are_validated() {
        let tmp = tempfile::tempdir().unwrap();
        let store = InstanceStore::new(tmp.path());
        for bad in ["", "   ", &"x".repeat(65)] {
            let err = store.create(bad, vanilla("1.21.1")).await.unwrap_err();
            assert_eq!(err.code, ErrorCode::NameInvalid, "{bad:?}");
        }
        assert_eq!(validate_name("  ñandú  ").unwrap(), "ñandú");
    }

    #[test]
    fn memory_bounds() {
        assert!(validate_memory(MIN_MEMORY_MB).is_ok());
        assert!(validate_memory(MAX_MEMORY_MB).is_ok());
        assert_eq!(
            validate_memory(256).unwrap_err().code,
            ErrorCode::MemoryOutOfRange
        );
        assert_eq!(
            validate_memory(MAX_MEMORY_MB + 1).unwrap_err().code,
            ErrorCode::MemoryOutOfRange
        );
    }

    #[tokio::test]
    async fn list_all_reports_damaged_instances() {
        let tmp = tempfile::tempdir().unwrap();
        let store = InstanceStore::new(tmp.path());
        store.create("Good", vanilla("1.21.1")).await.unwrap();
        let bad = store.create("Bad", vanilla("1.21.1")).await.unwrap();
        std::fs::write(store.instance_dir(&bad.id).join("instance.json"), "{oops").unwrap();
        std::fs::create_dir_all(tmp.path().join("Not An Id")).unwrap();
        std::fs::write(tmp.path().join("Not An Id/instance.json"), "{}").unwrap();
        let listing = store.list_all().await.unwrap();
        assert_eq!(listing.instances.len(), 1);
        assert_eq!(listing.instances[0].name, "Good");
        assert_eq!(listing.damaged.len(), 1);
        assert_eq!(listing.damaged[0].id, "bad");
        assert_eq!(listing.damaged[0].error.code, ErrorCode::InstanceDamaged);
    }

    #[tokio::test]
    async fn update_rename_and_delete() {
        let tmp = tempfile::tempdir().unwrap();
        let store = InstanceStore::new(tmp.path());
        let mut instance = store.create("Pack", vanilla("1.21.1")).await.unwrap();
        instance.java.memory_mb = 6144;
        instance.game.minecraft = "1.20.1".into();
        let saved = store.update(&instance).await.unwrap();
        assert_eq!(store.load("pack").await.unwrap(), saved);

        instance.java.memory_mb = 100;
        assert_eq!(
            store.update(&instance).await.unwrap_err().code,
            ErrorCode::MemoryOutOfRange
        );
        instance.java.memory_mb = 4096;
        instance.java.path = Some(tmp.path().join("missing-java"));
        assert_eq!(
            store.update(&instance).await.unwrap_err().code,
            ErrorCode::JavaPathMissing
        );

        let renamed = store.rename("pack", "  Pack! ").await.unwrap();
        assert_eq!(renamed.name, "Pack!");
        assert_eq!(
            renamed.id, "pack",
            "a name in the same family keeps the folder"
        );

        store.delete("pack").await.unwrap();
        assert!(!store.instance_dir("pack").exists());
        assert_eq!(
            store.delete("pack").await.unwrap_err().code,
            ErrorCode::InstanceNotFound
        );
        assert_eq!(
            store.delete("../x").await.unwrap_err().code,
            ErrorCode::InstanceIdInvalid
        );
    }

    #[tokio::test]
    async fn rename_moves_the_folder_and_keeps_the_art() {
        let tmp = tempfile::tempdir().unwrap();
        let store = InstanceStore::new(tmp.path());
        store.create("Pack", vanilla("1.21.1")).await.unwrap();
        let renamed = store.rename("pack", "Asalith Fields").await.unwrap();
        assert_eq!(renamed.id, "asalith-fields");
        assert_eq!(renamed.name, "Asalith Fields");
        assert!(!store.instance_dir("pack").exists());
        assert!(store.game_dir("asalith-fields").is_dir());
        assert!(store.perland_dir("asalith-fields").is_dir());
        assert_eq!(renamed.art_seed.as_deref(), Some("pack"));
        assert_eq!(store.load("asalith-fields").await.unwrap(), renamed);
    }

    #[tokio::test]
    async fn rename_within_the_family_keeps_the_folder() {
        let tmp = tempfile::tempdir().unwrap();
        let store = InstanceStore::new(tmp.path());
        store
            .create("Asalith Fields", vanilla("1.21.1"))
            .await
            .unwrap();
        let same = store
            .rename("asalith-fields", "asalith fields!")
            .await
            .unwrap();
        assert_eq!(same.id, "asalith-fields");
        assert_eq!(same.name, "asalith fields!");

        store.create("foo", vanilla("1.21.1")).await.unwrap();
        store.create("foo", vanilla("1.21.1")).await.unwrap();
        let kept = store.rename("foo-2", "Foo").await.unwrap();
        assert_eq!(kept.id, "foo-2");
        assert_eq!(kept.art_seed, None, "nothing moved, so no seed is pinned");
    }

    #[tokio::test]
    async fn rename_onto_a_taken_slug_gets_a_suffix() {
        let tmp = tempfile::tempdir().unwrap();
        let store = InstanceStore::new(tmp.path());
        store.create("A", vanilla("1.21.1")).await.unwrap();
        store.create("B", vanilla("1.21.1")).await.unwrap();
        let renamed = store.rename("b", "a").await.unwrap();
        assert_eq!(renamed.id, "a-2");
        assert!(store.game_dir("a").is_dir());
        assert!(store.game_dir("a-2").is_dir());
        assert!(!store.instance_dir("b").exists());
    }

    #[tokio::test]
    async fn rename_keeps_a_second_art_seed() {
        let tmp = tempfile::tempdir().unwrap();
        let store = InstanceStore::new(tmp.path());
        store.create("Pack", vanilla("1.21.1")).await.unwrap();
        store.rename("pack", "Second").await.unwrap();
        let third = store.rename("second", "Third").await.unwrap();
        assert_eq!(third.id, "third");
        assert_eq!(third.art_seed.as_deref(), Some("pack"));
    }

    #[tokio::test]
    async fn rename_is_refused_while_locked() {
        let tmp = tempfile::tempdir().unwrap();
        let store = InstanceStore::new(tmp.path());
        store.create("Pack", vanilla("1.21.1")).await.unwrap();
        let _held = crate::locks::InstanceLock::try_acquire(&store.perland_dir("pack")).unwrap();
        let err = store.rename("pack", "Elsewhere").await.unwrap_err();
        assert_eq!(err.code, ErrorCode::InstanceLocked);
        assert!(store.game_dir("pack").is_dir(), "the folder stays put");
        assert!(!store.instance_dir("elsewhere").exists());
        assert_eq!(store.load("pack").await.unwrap().name, "Pack");
    }

    #[tokio::test]
    async fn load_trusts_the_folder_name() {
        let tmp = tempfile::tempdir().unwrap();
        let store = InstanceStore::new(tmp.path());
        let made = store.create("Pack", vanilla("1.21.1")).await.unwrap();
        let mut stale = made.clone();
        stale.id = "old".into();
        std::fs::create_dir_all(store.instance_dir("new")).unwrap();
        std::fs::write(
            store.instance_dir("new").join("instance.json"),
            serde_json::to_vec(&stale).unwrap(),
        )
        .unwrap();
        assert_eq!(store.load("new").await.unwrap().id, "new");
    }

    #[test]
    fn same_family_matches_the_base_and_its_numbered_copies() {
        assert!(same_family("foo", "foo"));
        assert!(same_family("foo-2", "foo"));
        assert!(same_family("foo-17", "foo"));
        assert!(!same_family("foo-1", "foo"));
        assert!(!same_family("foo-0", "foo"));
        assert!(!same_family("foo-x", "foo"));
        assert!(!same_family("foo-", "foo"));
        assert!(!same_family("foo-2-3", "foo"));
        assert!(!same_family("foobar", "foo"));
        assert!(!same_family("bar-2", "foo"));
    }

    #[test]
    fn rename_io_error_maps_in_use() {
        use std::io::{Error, ErrorKind};
        // On Windows also its codes `ERROR_SHARING_VIOLATION` (32) and `ERROR_ACCESS_DENIED` (5).
        #[cfg(windows)]
        let raw = [Error::from_raw_os_error(32), Error::from_raw_os_error(5)];
        #[cfg(not(windows))]
        let raw: [Error; 0] = [];
        for e in [Error::from(ErrorKind::PermissionDenied)]
            .into_iter()
            .chain(raw)
        {
            let mapped = rename_io_error(e, "pack");
            assert_eq!(mapped.code, ErrorCode::InstanceFolderInUse);
            assert_eq!(mapped.params.get("id").map(String::as_str), Some("pack"));
            assert!(mapped.fix.is_some());
        }
        let other = rename_io_error(Error::from(ErrorKind::Other), "pack");
        assert_eq!(other.code, ErrorCode::DiskWriteFailed);
        assert!(other.detail.is_some());
    }

    #[tokio::test]
    async fn update_refuses_bad_java_args() {
        let tmp = tempfile::tempdir().unwrap();
        let store = InstanceStore::new(tmp.path());
        let mut instance = store.create("Pack", vanilla("1.21.1")).await.unwrap();
        let file = store.instance_dir("pack").join("instance.json");
        let before = std::fs::read(&file).unwrap();
        instance.java.args = "-cp x".into();
        assert_eq!(
            store.update(&instance).await.unwrap_err().code,
            ErrorCode::JvmArgNotAllowed
        );
        assert_eq!(std::fs::read(&file).unwrap(), before);
        instance.java.args = "-XX:+UseG1GC".into();
        let saved = store.update(&instance).await.unwrap();
        assert_eq!(store.load("pack").await.unwrap().java.args, saved.java.args);
    }

    #[test]
    fn old_instance_json_loads_with_empty_args() {
        let json = r#"{"id":"a","name":"A","source":{"kind":"none"},"game":{"minecraft":"1.20.1"},"java":{"memoryMb":2048}}"#;
        let instance: Instance = serde_json::from_str(json).unwrap();
        assert_eq!(instance.java.args, "");
        assert_eq!(serde_json::to_value(&instance).unwrap()["java"]["args"], "");
    }

    #[test]
    fn instance_files_without_art_still_load() {
        let json =
            r#"{"id":"a","name":"A","source":{"kind":"none"},"game":{"minecraft":"1.20.1"}}"#;
        let instance: Instance = serde_json::from_str(json).unwrap();
        assert_eq!(instance.art_seed, None);
        assert_eq!(instance.art, ArtMode::Auto);
        let back = serde_json::to_value(&instance).unwrap();
        assert_eq!(back["art"], "auto");
        assert!(back["artSeed"].is_null());
    }

    #[test]
    fn icon_mode_resolves_legacy() {
        let json =
            r#"{"id":"a","name":"A","source":{"kind":"none"},"game":{"minecraft":"1.20.1"}}"#;
        let mut instance: Instance = serde_json::from_str(json).unwrap();
        assert_eq!(instance.icon, None);
        assert!(serde_json::to_value(&instance).unwrap()["icon"].is_null());
        // Never chosen: a round-1 upload keeps filling both places.
        instance.art = ArtMode::Custom;
        assert_eq!(instance.icon_mode(), IconMode::Custom);
        instance.art = ArtMode::Generated;
        assert_eq!(instance.icon_mode(), IconMode::Auto);
        instance.art = ArtMode::Auto;
        assert_eq!(instance.icon_mode(), IconMode::Auto);
        // A choice wins over the background.
        instance.art = ArtMode::Custom;
        instance.icon = Some(IconMode::Generated);
        assert_eq!(instance.icon_mode(), IconMode::Generated);
        assert_eq!(
            serde_json::to_value(&instance).unwrap()["icon"],
            "generated"
        );
        let newer = r#"{"id":"a","name":"A","source":{"kind":"none"},"game":{"minecraft":"1.20.1"},"icon":"hologram"}"#;
        let instance: Instance = serde_json::from_str(newer).unwrap();
        assert_eq!(instance.icon, Some(IconMode::Auto));
    }

    #[test]
    fn old_instance_json_has_no_banner_focus() {
        let json =
            r#"{"id":"a","name":"A","source":{"kind":"none"},"game":{"minecraft":"1.20.1"}}"#;
        let mut instance: Instance = serde_json::from_str(json).unwrap();
        assert_eq!(instance.banner_focus, None);
        assert!(serde_json::to_value(&instance).unwrap()["bannerFocus"].is_null());
        instance.banner_focus = Some(Focus { x: 20, y: 80 });
        let back = serde_json::to_value(&instance).unwrap();
        assert_eq!(back["bannerFocus"], serde_json::json!({ "x": 20, "y": 80 }));
        let again: Instance = serde_json::from_value(back).unwrap();
        assert_eq!(again.banner_focus, Some(Focus { x: 20, y: 80 }));
    }

    #[test]
    fn old_instance_json_has_no_banner_zoom_or_edges() {
        let json =
            r#"{"id":"a","name":"A","source":{"kind":"none"},"game":{"minecraft":"1.20.1"}}"#;
        let mut instance: Instance = serde_json::from_str(json).unwrap();
        assert_eq!(instance.banner_zoom, None);
        assert_eq!(instance.banner_edges, None);
        let value = serde_json::to_value(&instance).unwrap();
        assert!(value["bannerZoom"].is_null());
        assert!(value["bannerEdges"].is_null());
        instance.banner_zoom = Some(150);
        instance.banner_edges = Some(BannerEdges::Pixel);
        let back = serde_json::to_value(&instance).unwrap();
        assert_eq!(back["bannerZoom"], serde_json::json!(150));
        assert_eq!(back["bannerEdges"], serde_json::json!("pixel"));
        let again: Instance = serde_json::from_value(back).unwrap();
        assert_eq!(again.banner_zoom, Some(150));
        assert_eq!(again.banner_edges, Some(BannerEdges::Pixel));
    }

    #[test]
    fn old_instance_json_has_no_banner_aspect() {
        let json =
            r#"{"id":"a","name":"A","source":{"kind":"none"},"game":{"minecraft":"1.20.1"}}"#;
        let mut instance: Instance = serde_json::from_str(json).unwrap();
        assert_eq!(instance.banner_aspect, None);
        assert!(serde_json::to_value(&instance).unwrap()["bannerAspect"].is_null());
        instance.banner_aspect = Some(1833);
        let back = serde_json::to_value(&instance).unwrap();
        assert_eq!(back["bannerAspect"], serde_json::json!(1833));
        let again: Instance = serde_json::from_value(back).unwrap();
        assert_eq!(again.banner_aspect, Some(1833));
    }

    #[test]
    fn unknown_banner_edges_load_as_dark() {
        let json = r#"{"id":"a","name":"A","source":{"kind":"none"},"game":{"minecraft":"1.20.1"},"bannerEdges":"glow"}"#;
        let instance: Instance = serde_json::from_str(json).unwrap();
        assert_eq!(instance.banner_edges, Some(BannerEdges::Dark));
    }

    #[test]
    fn old_instance_json_opens_the_window_as_before() {
        let json =
            r#"{"id":"a","name":"A","source":{"kind":"none"},"game":{"minecraft":"1.20.1"}}"#;
        let instance: Instance = serde_json::from_str(json).unwrap();
        assert_eq!(instance.window, GameWindow::Default);
        assert_eq!(
            serde_json::to_value(&instance).unwrap()["window"],
            serde_json::json!({ "mode": "default" })
        );
    }

    #[test]
    fn the_window_round_trips_and_an_unknown_mode_loads_as_default() {
        let size = GameWindow::Size {
            width: 1920,
            height: 1080,
        };
        let value = serde_json::to_value(size).unwrap();
        assert_eq!(
            value,
            serde_json::json!({ "mode": "size", "width": 1920, "height": 1080 })
        );
        assert_eq!(serde_json::from_value::<GameWindow>(value).unwrap(), size);
        assert_eq!(
            serde_json::to_value(GameWindow::Fullscreen).unwrap(),
            serde_json::json!({ "mode": "fullscreen" })
        );
        // A newer launcher's mode, or a hand-edited file, doesn't mark the instance damaged.
        for window in [
            r#"{"mode":"borderless"}"#,
            r#"{"mode":"size","width":"big"}"#,
            r#""size""#,
        ] {
            let json = format!(
                r#"{{"id":"a","name":"A","source":{{"kind":"none"}},"game":{{"minecraft":"1.20.1"}},"window":{window}}}"#
            );
            let instance: Instance = serde_json::from_str(&json).unwrap();
            assert_eq!(instance.window, GameWindow::Default, "{window}");
        }
    }

    #[test]
    fn window_sizes_are_validated() {
        let size = |width, height| GameWindow::Size { width, height };
        assert!(validate_window(&GameWindow::Default).is_ok());
        assert!(validate_window(&GameWindow::Fullscreen).is_ok());
        assert!(validate_window(&size(MIN_WINDOW.0, MIN_WINDOW.1)).is_ok());
        assert!(validate_window(&size(MAX_WINDOW_SIDE, MAX_WINDOW_SIDE)).is_ok());
        for (w, h) in [
            (0, 0),
            (MIN_WINDOW.0 - 1, 720),
            (1280, MIN_WINDOW.1 - 1),
            (MAX_WINDOW_SIDE + 1, 720),
            (1280, MAX_WINDOW_SIDE + 1),
        ] {
            let err = validate_window(&size(w, h)).unwrap_err();
            assert_eq!(err.code, ErrorCode::WindowSizeInvalid, "{w}x{h}");
            assert_eq!(err.params["minWidth"], MIN_WINDOW.0.to_string());
            assert_eq!(err.params["minHeight"], MIN_WINDOW.1.to_string());
            assert_eq!(err.params["max"], MAX_WINDOW_SIDE.to_string());
        }
    }

    #[tokio::test]
    async fn update_refuses_a_bad_window_size() {
        let tmp = tempfile::tempdir().unwrap();
        let store = InstanceStore::new(tmp.path());
        let mut instance = store.create("Pack", vanilla("1.21.1")).await.unwrap();
        instance.window = GameWindow::Size {
            width: 10,
            height: 10,
        };
        let err = store.update(&instance).await.unwrap_err();
        assert_eq!(err.code, ErrorCode::WindowSizeInvalid);
        assert_eq!(
            store.load("pack").await.unwrap().window,
            GameWindow::Default
        );
        instance.window = GameWindow::Fullscreen;
        store.update(&instance).await.unwrap();
        assert_eq!(
            store.load("pack").await.unwrap().window,
            GameWindow::Fullscreen
        );
    }

    #[test]
    fn an_unknown_art_mode_loads_as_auto() {
        let json = r#"{"id":"a","name":"A","source":{"kind":"none"},"game":{"minecraft":"1.20.1"},"art":"hologram"}"#;
        let instance: Instance = serde_json::from_str(json).unwrap();
        assert_eq!(instance.art, ArtMode::Auto);
    }

    #[tokio::test]
    async fn save_refuses_an_instance_whose_folder_is_gone() {
        let tmp = tempfile::tempdir().unwrap();
        let store = InstanceStore::new(tmp.path());
        let stale = store.create("Pack", vanilla("1.21.1")).await.unwrap();
        store.rename("pack", "Moved").await.unwrap();
        // A save that loaded before the move must not bring the old folder back.
        let err = store.save(&stale).await.unwrap_err();
        assert_eq!(err.code, ErrorCode::InstanceNotFound);
        assert!(!store.instance_dir("pack").exists());
        // A plain file where the folder was isn't an instance folder either.
        std::fs::write(store.instance_dir("pack"), b"x").unwrap();
        assert_eq!(
            store.save(&stale).await.unwrap_err().code,
            ErrorCode::InstanceNotFound
        );
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn rename_is_refused_while_a_file_inside_is_open() {
        let tmp = tempfile::tempdir().unwrap();
        let store = InstanceStore::new(tmp.path());
        store.create("Pack", vanilla("1.21.1")).await.unwrap();
        let held = store.game_dir("pack").join("options.txt");
        std::fs::write(&held, b"x").unwrap();
        let _open = std::fs::File::open(&held).unwrap();
        let err = store.rename("pack", "Elsewhere").await.unwrap_err();
        assert_eq!(err.code, ErrorCode::InstanceFolderInUse);
        assert!(store.game_dir("pack").is_dir(), "the folder stays put");
        assert!(!store.instance_dir("elsewhere").exists());
        assert_eq!(store.load("pack").await.unwrap().name, "Pack");
    }

    use crate::invite::{InviteAddress, InviteTeam, InviteView, Url};

    fn engine() -> Url {
        Url::parse("https://api.example.com").unwrap()
    }

    #[test]
    fn a_server_key_survives_a_new_token_and_tells_servers_apart() {
        let view = |join: Option<&str>, host: Option<&str>, port: i64, name: &str| InviteView {
            name: name.into(),
            address: InviteAddress {
                host: host.map(str::to_string),
                port,
                display: None,
                join: join.map(str::to_string),
            },
            ..InviteView::default()
        };
        let joined = view(
            Some("Survival.Perland.World"),
            Some("play.example.com"),
            25566,
            "s",
        );
        assert_eq!(
            server_key(&joined, &engine()),
            "join:survival.perland.world"
        );
        let addressed = view(None, Some("play.example.com"), 25566, "s");
        assert_eq!(
            server_key(&addressed, &engine()),
            "address:play.example.com:25566"
        );
        let other_port = view(None, Some("play.example.com"), 25567, "s");
        assert_ne!(
            server_key(&addressed, &engine()),
            server_key(&other_port, &engine())
        );
        let bare = view(None, Some("bad host"), 0, " Survival ");
        assert_eq!(
            server_key(&bare, &engine()),
            "name:api.example.com/survival"
        );
    }

    #[test]
    fn trust_is_for_one_server_and_old_instances_have_none() {
        let mut instance: Instance = serde_json::from_value(serde_json::json!({
            "id": "s", "name": "S", "source": { "kind": "none" },
            "game": { "minecraft": "1.21.1" }
        }))
        .unwrap();
        assert_eq!(instance.server_trust, None);
        assert!(!instance.trusts("join:a"));
        instance.server_trust = Some(ServerTrust {
            server: "join:a".into(),
            at: 1,
        });
        assert!(instance.trusts("join:a"));
        assert!(!instance.trusts("join:b"));
        let back = serde_json::to_value(&instance).unwrap();
        assert_eq!(back["serverTrust"]["server"], "join:a");
    }

    #[test]
    fn addresses_are_validated() {
        let long = format!("{}.example.com", "a".repeat(250));
        for (host, port, want) in [
            ("play.example.com", 25565, Some(("play.example.com", 25565))),
            ("PLAY.Example.com", 1, Some(("play.example.com", 1))),
            ("10.0.0.5", 25565, Some(("10.0.0.5", 25565))),
            ("[2001:db8::1]", 25565, Some(("2001:db8::1", 25565))),
            ("2001:db8::1", 65535, Some(("2001:db8::1", 65535))),
            (
                "play.example.com.",
                25565,
                Some(("play.example.com.", 25565)),
            ),
            ("-evil.example", 25565, None),
            ("--server", 1, None),
            ("play example.com", 25565, None),
            ("play.example.com\n", 25565, None),
            ("x_y.example.com", 25565, None),
            ("a..b", 25565, None),
            ("", 25565, None),
            (long.as_str(), 25565, None),
            ("play.example.com", 0, None),
            ("play.example.com", 65536, None),
            ("play.example.com", -1, None),
        ] {
            let got = ServerAddress::new(host, port);
            let want = want.map(|(h, p): (&str, u16)| ServerAddress {
                host: h.into(),
                port: p,
            });
            assert_eq!(got, want, "{host:?}:{port}");
        }
        let v6 = ServerAddress::new("2001:db8::1", 25565).unwrap();
        assert_eq!(v6.display(), "[2001:db8::1]:25565");
        assert_eq!(
            ServerAddress::new("play.example.com", 25566)
                .unwrap()
                .display(),
            "play.example.com:25566"
        );
    }

    #[test]
    fn join_names_are_dns_names_without_a_port() {
        for (raw, want) in [
            (
                Some("moisestest.perland.world"),
                Some("moisestest.perland.world"),
            ),
            (
                Some(" MoisesTest.Perland.World. "),
                Some("moisestest.perland.world"),
            ),
            (Some("play-mc.perland.online:25573"), None),
            (Some("10.0.0.5"), None),
            (Some("[2001:db8::1]"), None),
            (Some("localhost"), None),
            (Some("-evil.perland.world"), None),
            (Some("a b.perland.world"), None),
            (Some(""), None),
            (None, None),
        ] {
            assert_eq!(join_name(raw).as_deref(), want, "{raw:?}");
        }
    }

    #[test]
    fn the_join_name_is_joined_on_25565() {
        let named = InviteAddress {
            host: Some("play-mc.perland.online".into()),
            port: 25573,
            display: Some("play-mc.perland.online:25573".into()),
            join: Some("moisestest.perland.world".into()),
        };
        assert_eq!(
            ServerAddress::from_view(&named, &engine()),
            Some(ServerAddress {
                host: "moisestest.perland.world".into(),
                port: JOIN_PORT,
            })
        );
        let bad = InviteAddress {
            join: Some("play-mc.perland.online:25573".into()),
            ..named
        };
        assert_eq!(
            ServerAddress::from_view(&bad, &engine()).unwrap().display(),
            "play-mc.perland.online:25573",
            "a join address that isn't a name falls back to host and port"
        );
    }

    #[test]
    fn server_link_keeps_the_join_name() {
        let mut named = view(25573, "online");
        named.address.join = Some("survival.perland.world".into());
        let mut link = ServerLink::from_view(&named, &engine(), 1);
        assert_eq!(link.join.as_deref(), Some("survival.perland.world"));
        assert_eq!(
            link.address.as_ref().unwrap().host,
            "survival.perland.world"
        );

        // A read without a usable address keeps the last address and join name together.
        let mut broken = view(0, "online");
        broken.address.host = Some("bad host".into());
        link.refresh(&broken, &Url::parse("https://[::1]").unwrap(), 2);
        assert_eq!(link.join.as_deref(), Some("survival.perland.world"));

        // An Engine without the name: host and port, no join name.
        link.refresh(&view(25573, "online"), &engine(), 3);
        assert_eq!(link.join, None);
        assert_eq!(link.address.unwrap().display(), "play.example.com:25573");

        // An instance file from before join names still loads.
        let old = r#"{"address":{"host":"play.example.com","port":25573},"name":"s"}"#;
        let old: ServerLink = serde_json::from_str(old).unwrap();
        assert_eq!(old.join, None);
    }

    #[test]
    fn server_link_keeps_whose_server_it_is() {
        // An instance file from before `manage` still loads, as no one's.
        let old = r#"{"address":{"host":"play.example.com","port":25573},"name":"s"}"#;
        let old: ServerLink = serde_json::from_str(old).unwrap();
        assert_eq!(old.manage, None);

        let mut link = ServerLink::from_view(&view(25573, "online"), &engine(), 1);
        assert_eq!(link.manage, None);
        link.manage = Some(ServerManage {
            tenant_id: "t1".into(),
            stack: "survival".into(),
        });
        let json = serde_json::to_value(&link).unwrap();
        assert_eq!(json["manage"]["tenantId"], "t1");
        assert_eq!(serde_json::from_value::<ServerLink>(json).unwrap(), link);

        // A later read keeps it: the view doesn't say whose server it is.
        link.refresh(&view(25574, "sleeping"), &engine(), 2);
        assert_eq!(link.manage.as_ref().unwrap().stack, "survival");
    }

    #[test]
    fn the_address_falls_back_to_the_engine_host() {
        let none = InviteAddress {
            host: None,
            port: 25566,
            display: None,
            join: None,
        };
        assert_eq!(
            ServerAddress::from_view(&none, &engine())
                .unwrap()
                .display(),
            "api.example.com:25566"
        );
        let blank = InviteAddress {
            host: Some("  ".into()),
            port: 25566,
            display: None,
            join: None,
        };
        assert_eq!(
            ServerAddress::from_view(&blank, &engine()).unwrap().host,
            "api.example.com"
        );
    }

    fn view(port: i64, status: &str) -> InviteView {
        InviteView {
            kind: "stack".into(),
            name: " survival ".into(),
            status: status.into(),
            whitelisted: true,
            address: InviteAddress {
                host: Some("play.example.com".into()),
                port,
                display: None,
                join: None,
            },
            team: InviteTeam {
                display_name: "Acme".into(),
                accent: "violet".into(),
            },
            ..InviteView::default()
        }
    }

    #[test]
    fn server_link_follows_the_view_and_keeps_the_last_address() {
        let mut link = ServerLink::from_view(&view(25566, "online"), &engine(), 100);
        assert_eq!(link.name, "survival");
        assert_eq!(link.accent.as_deref(), Some("violet"));
        assert!(link.whitelisted && !link.gone);
        assert_eq!(link.last_status, Some(ServerStatus::Online));
        assert_eq!(link.last_seen, Some(100));
        let address = link.address.clone().unwrap();

        link.refresh(&view(0, "sleeping"), &engine(), 200);
        assert_eq!(
            link.address,
            Some(address.clone()),
            "a bad port keeps the last good one"
        );
        assert_eq!(link.last_status, Some(ServerStatus::Sleeping));
        assert_eq!(link.last_seen, Some(200));

        link.mark_gone();
        assert!(link.gone);
        assert_eq!(link.address, Some(address));
        assert_eq!(link.last_seen, Some(200));
        link.refresh(&view(25566, "online"), &engine(), 300);
        assert!(!link.gone, "a link that works again isn't dead");

        let fresh = ServerLink::from_view(&view(0, "exploding"), &engine(), 1);
        assert_eq!((fresh.address, fresh.last_status), (None, None));
    }

    #[test]
    fn accents_are_known_or_other() {
        assert_eq!(accent_of("cyan").as_deref(), Some("cyan"));
        assert_eq!(accent_of("red").as_deref(), Some("other"));
        assert_eq!(accent_of(" "), None);
    }

    #[test]
    fn instance_files_without_a_server_still_load() {
        let json =
            r#"{"id":"a","name":"A","source":{"kind":"none"},"game":{"minecraft":"1.20.1"}}"#;
        let instance: Instance = serde_json::from_str(json).unwrap();
        assert_eq!(instance.server, None);
        let back = serde_json::to_value(&instance).unwrap();
        assert!(back["server"].is_null());
    }
}
