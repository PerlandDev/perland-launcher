//! Shapes the commands take and return that aren't core types.
use std::{collections::BTreeMap, fmt, path::PathBuf};

use launcher_core::{
    accounts::BuildKind,
    browse::{
        compat::ContentKind,
        plan::{ItemReason, PlanItem, PlanSkip},
        search::SortIndex,
    },
    dropped::DroppedKind,
    instances::{accent_of, BannerEdges, Focus, Instance, LoaderSpec, ServerAddress, ServerStatus},
    invite::{non_empty, shown_invite, EngineView, InviteLink, InvitePlayers},
    java::{JavaFit, JavaInstall, TEMURIN},
    meta::loaders::LoaderKind,
    mods::LocalMod,
    perland::{CreateAllowance, Deletion, Disk, FreeLimits},
    public_list::Facets,
    restore::{Change, PointKind},
    sync::{
        origin::{needs_a_look, origin_of, FileOrigin, OriginHints},
        plan::{FileChange, FileFrom},
        ManualFile, PendingUpdate, SyncReport,
    },
    LauncherError,
};
use serde::{Deserialize, Serialize};

use crate::events::RunStateKind;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Build {
    Dev,
    Beta,
    Release,
}

impl From<BuildKind> for Build {
    fn from(kind: BuildKind) -> Self {
        match kind {
            BuildKind::Dev => Build::Dev,
            BuildKind::Beta => Build::Beta,
            BuildKind::Release => Build::Release,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub version: String,
    pub build: Build,
    pub offline_allowed: bool,
    pub system_memory_mb: u64,
    /// The graphics cards and whether the player can choose between them.
    pub graphics: launcher_core::graphics::GraphicsSupport,
    pub data_dir: String,
    /// A Perland panel is configured: the servers the player owns offer Manage in Perland.
    pub panel: bool,
}

/// What the Share dialog shows (see `share.rs`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SharePreview {
    pub name: String,
    /// The suggested file name, `<name>.mrpack`.
    pub file_name: String,
    /// Only the choices that have anything, in the dialog's order.
    pub counts: Vec<launcher_core::share::CategoryCount>,
}

/// What a free server made from an instance would hold, before anything is uploaded
/// ("Play this with friends").
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FriendsCheck {
    pub name: String,
    pub mods: usize,
    pub server_mods: usize,
    /// The memory the mods need, by the Engine's rule.
    pub required_mb: u32,
    /// What a modded free server has.
    pub limit_mb: u32,
    /// File names of mods a free server can't download.
    pub not_on_modrinth: Vec<String>,
    /// Config files the server gets.
    pub settings: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewInstance {
    pub name: String,
    pub minecraft: String,
    pub loader: Option<LoaderSpec>,
}

/// What a folder from another launcher holds, to prefill the import form. `path` is the folder
/// the player picked (never the resolved game folder); the parts not detected are `None`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportPreview {
    pub path: PathBuf,
    pub name: Option<String>,
    pub minecraft: Option<String>,
    pub loader: Option<LoaderSpec>,
    /// Bytes the import copies.
    pub size_bytes: u64,
    /// The memory the instance gets, in MB, when the other launcher kept one of its own.
    pub memory_mb: Option<u32>,
    /// What the other launcher had, when it was outside what this launcher allows and
    /// `memory_mb` is the nearest allowed amount instead.
    pub memory_wanted_mb: Option<u32>,
    /// The Java arguments the instance gets: the other launcher's own for it, less the ones
    /// this launcher sets itself. `None` when none are left.
    pub java_args: Option<String>,
    /// Time played the other launcher counted, added to the instance's. `None` when there is
    /// none, or another instance already counts this folder's.
    pub playtime_seconds: Option<u64>,
}

/// Import the picked folder as a new instance with this name and game. The folder is inspected
/// again, so nothing about it is taken from the UI but its path.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportRequest {
    pub path: PathBuf,
    pub name: String,
    pub minecraft: String,
    pub loader: Option<LoaderSpec>,
}

/// Time played in one instance on this computer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaytimeEntry {
    pub id: String,
    pub seconds: u64,
    /// Seconds since the Unix epoch when its last game ended (0: never played).
    pub last_played: u64,
}

/// Where Home's Continue takes the player: a world or a server, by the name they know it by.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContinueTarget {
    pub kind: ContinueKind,
    /// The world's folder, the server's name in the Multiplayer list, or the Perland server's.
    pub name: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ContinueKind {
    World,
    Server,
}

/// Folders the UI may ask to open. Never a raw path, so the webview can't open arbitrary places.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum OpenTarget {
    Instance { id: String },
    Mods { id: String },
    ResourcePacks { id: String },
    ShaderPacks { id: String },
    Data,
    Logs,
    Downloads,
}

/// A resource pack or shader in an instance, as the Mods & packs screen lists it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentFile {
    pub file_name: String,
    pub size: u64,
    pub folder: bool,
    /// Came with the pack: the player can't remove it (sync would put it back).
    pub managed: bool,
}

/// A file being dragged over the window, as the drop overlay counts it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DroppedFile {
    pub path: String,
    /// The file's name, for the result notice.
    pub name: String,
    pub kind: DroppedKind,
}

/// Why a dropped file wasn't added.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum DropSkipReason {
    /// Not a mod, a pack or a modpack.
    NotContent,
    /// A zip that is neither a resource pack nor a shader pack.
    NotAPack,
    /// A mod or a shader pack on a vanilla instance.
    NeedsLoader,
    /// A file of that name is already in the instance.
    Exists,
    /// A file of that name comes with the instance's pack.
    Managed,
    /// A modpack among other files: it imports only when dropped on its own.
    Modpack,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DropAdded {
    pub name: String,
    /// `mod`, `resource_pack` or `shader_pack`.
    pub kind: DroppedKind,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DropSkipped {
    pub name: String,
    pub kind: DroppedKind,
    pub reason: DropSkipReason,
}

/// What a drop on the window did, in the order the files came.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DropResult {
    pub added: Vec<DropAdded>,
    pub skipped: Vec<DropSkipped>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct RunSnapshot {
    pub instance: String,
    pub state: RunStateKind,
    pub update: Option<PackUpdate>,
}

/// An update the player can take, as the "Update ready" dialog and banner show it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PackUpdate {
    pub from_version: Option<String>,
    pub to_version: String,
    pub added: Vec<String>,
    pub updated: Vec<String>,
    pub removed: Vec<String>,
    /// Files the player edited that the update keeps as they are ("Kept your version of N files").
    pub kept: Vec<String>,
    /// The files behind `added` and `updated`, with where each comes from. Empty when that isn't
    /// known (a server's banner reads only the version).
    pub files: Vec<UpdateFile>,
    /// The update waits for the player although the pack updates on its own: it adds or changes
    /// code that doesn't come from Modrinth or CurseForge.
    pub held: bool,
}

/// One file an update adds or replaces, as the update summary lists it.
///
/// Seam: once the Engine's mod-safety scan is live, a per-file verdict line belongs here (and a
/// "Perland removed N files" count on [`PackUpdate`]); none is read or invented today.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateFile {
    pub name: String,
    pub change: FileChange,
    pub origin: FileOrigin,
    /// The website a `web` file comes from.
    pub host: Option<String>,
    /// Code from outside Modrinth and CurseForge: the summary calls it out, and it is never
    /// installed without the player seeing it.
    pub needs_look: bool,
}

/// What the launcher knows about an update's files without asking anyone: a Modrinth modpack's
/// pack file is Modrinth's, anything else's is just the pack file.
pub(crate) fn plain_hints(u: &PendingUpdate) -> OriginHints {
    let modrinth = matches!(
        u.source,
        launcher_core::instances::SourceRef::Modrinth { .. }
    ) || u
        .desired
        .stamp
        .starts_with(launcher_core::sources::perland::MODRINTH_PREFIX);
    if modrinth {
        OriginHints::modrinth_pack()
    } else {
        OriginHints::default()
    }
}

impl PackUpdate {
    pub(crate) fn with_hints(u: &PendingUpdate, hints: &OriginHints) -> Self {
        let files = u
            .files
            .iter()
            .map(|f| {
                let origin = origin_of(f, hints);
                UpdateFile {
                    name: f.name.clone(),
                    change: f.change,
                    origin,
                    host: match (&f.from, origin) {
                        (FileFrom::Host(h), FileOrigin::Web) if !h.is_empty() => Some(h.clone()),
                        _ => None,
                    },
                    needs_look: needs_a_look(f, origin),
                }
            })
            .collect();
        Self {
            from_version: u.changes.from_version.clone(),
            to_version: u.changes.to_version.clone(),
            added: u.changes.added.clone(),
            updated: u.changes.updated.clone(),
            removed: u.changes.removed.clone(),
            kept: u.kept.clone(),
            files,
            held: false,
        }
    }

    /// Whether any file must be seen before it is installed.
    pub(crate) fn needs_look(&self) -> bool {
        self.files.iter().any(|f| f.needs_look)
    }
}

impl From<&PendingUpdate> for PackUpdate {
    fn from(u: &PendingUpdate) -> Self {
        Self::with_hints(u, &plain_hints(u))
    }
}

/// What a finished sync changed: "Updated to 1.0.4", "Kept your version of N files".
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncSummary {
    pub from_version: Option<String>,
    pub to_version: String,
    pub added: usize,
    pub updated: usize,
    pub removed: usize,
    pub kept_modified: Vec<String>,
    /// The player's files the pack's own took the place of, moved to `mods-before-link/`.
    pub set_aside: Vec<String>,
}

impl From<&SyncReport> for SyncSummary {
    fn from(r: &SyncReport) -> Self {
        Self {
            from_version: r.changes.from_version.clone(),
            to_version: r.changes.to_version.clone(),
            added: r.changes.added.len(),
            updated: r.changes.updated.len(),
            removed: r.changes.removed.len(),
            kept_modified: r.kept_modified.clone(),
            set_aside: r.set_aside.clone(),
        }
    }
}

/// The instance's restore point, for "Go back to how it was" (spec §5.7).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestorePointDto {
    pub kind: PointKind,
    /// Unix seconds.
    pub created_at: u64,
    /// What happened since the point was taken, oldest first.
    pub changes: Vec<Change>,
    /// Bytes the point alone holds on disk.
    pub size_bytes: u64,
    /// The server's display name, for a server instance (the confirm dialog warns about it).
    pub server: Option<String>,
}

/// For the banner: the installed version, and the update (or why there's no answer).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PackStatus {
    pub installed_version: Option<String>,
    pub update: Option<PackUpdate>,
    pub check_error: Option<LauncherError>,
    /// This read lifted the instance's update hold: the UI's copy of the instance is stale.
    pub hold_lifted: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OptionalChoice {
    pub enabled: bool,
    pub description: Option<String>,
}

/// A mod that comes with the pack. Read-only, except an optional one's toggle.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PackMod {
    pub path: String,
    pub name: String,
    pub optional: Option<OptionalChoice>,
}

/// A pack instance's Mods screen: the pack's mods, and the player's own jars.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PackContents {
    pub managed: Vec<PackMod>,
    pub additions: Vec<LocalMod>,
}

/// "Download these manually": how many of the blocked files were found so far.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManualProgress {
    pub found: usize,
    pub total: usize,
    pub remaining: Vec<ManualFile>,
}

/// An instance's pictures as `data:` URLs (the CSP allows no remote images): its icon and its
/// background. `None` falls back to the generated art.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstanceArtData {
    pub icon: Option<String>,
    pub banner: Option<String>,
    /// Whether the pack has a background of its own, whichever background is in use: "Change image…"
    /// offers "From the modpack" only then.
    pub pack_banner: bool,
    /// Whether the pack has an icon of its own, whichever icon is in use: "Change image…" offers
    /// "Modpack icon" only then.
    pub pack_icon: bool,
}

/// What the player picked in "Change image…": one of the generated landscapes (by seed), the
/// pack's own art, a file of their own, or one of the instance's screenshots (by file name).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum ArtChoice {
    Generated { seed: String },
    Pack,
    Upload { path: PathBuf },
    Screenshot { name: String },
}

/// How a picture background sits in the marquee, saved together from "Adjust the background":
/// which point stays in view, how big it is drawn (its height in percent of the marquee's), what
/// fills the marquee around it when it no longer covers it, and the marquee's shape then (its
/// width per 1000 of its height), so another window shape shows the same part of the picture.
/// `None` is each one's default.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BannerView {
    pub focus: Option<Focus>,
    pub zoom: Option<u16>,
    pub edges: Option<BannerEdges>,
    pub aspect: Option<u16>,
}

/// What the player picked for the icon in "Change image…": the generated monogram, the pack's
/// own icon, or a file of their own.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum IconChoice {
    Generated,
    Pack,
    Upload { path: PathBuf },
}

/// What the New-instance screen hands over. A link is never a file path, and a file is only
/// ever a `.mrpack`.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum PackAddRequest {
    Link { url: String },
    File { path: PathBuf },
}

// Manual Debug: a link may be an invite, and its token is a credential.
impl fmt::Debug for PackAddRequest {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            PackAddRequest::Link { url } => {
                let shown = match InviteLink::parse(url) {
                    Ok(_) => shown_invite(url),
                    Err(_) => url.clone(),
                };
                f.debug_struct("Link").field("url", &shown).finish()
            }
            PackAddRequest::File { path } => f.debug_struct("File").field("path", path).finish(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerPlayers {
    pub online: u32,
    /// Absent for networks.
    pub max: Option<u32>,
}

impl From<&InvitePlayers> for ServerPlayers {
    fn from(p: &InvitePlayers) -> Self {
        Self {
            online: p.online,
            max: p.max,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerGame {
    pub version: Option<String>,
    pub loader: Option<String>,
    pub loader_version: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerPack {
    pub name: String,
    pub version: Option<String>,
    pub mod_count: u32,
    /// `ready | pending | unavailable`.
    pub state: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerTeam {
    pub display_name: String,
    /// `cyan | blue | violet | magenta | other`: a small mark, never a second lit element.
    pub accent: Option<String>,
}

/// What Join server shows before anything is written. Holds no token: the host is enough.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JoinPreview {
    /// The invite's host ("From play.example.com").
    pub host: String,
    pub name: String,
    /// May hold `§` colour codes.
    pub motd: String,
    /// `stack` or `network`.
    pub kind: String,
    pub status: Option<ServerStatus>,
    pub players: Option<ServerPlayers>,
    pub game: ServerGame,
    pub pack: Option<ServerPack>,
    pub whitelisted: bool,
    pub team: Option<ServerTeam>,
    pub address: Option<ServerAddress>,
    /// The server's join name, shown in place of `address` (which is then that name on 25565).
    pub join: Option<String>,
    /// The icon as a `data:image/png` URL (the CSP allows no remote images).
    pub icon: Option<String>,
    /// The instance that already joins this server, if any: the screen offers Open.
    pub existing: Option<String>,
}

/// The trust step: what the player is told before a server's modpack installs on their
/// computer. `None` where no step is needed (a server without a modpack, one the player already
/// trusts, or one they own).
///
/// Seam: once the Engine's mod-safety scan is live, the view's `pack.safety` summary belongs
/// here as one more line ("Perland removed N files" and per-verdict counts); nothing reads or
/// invents it today.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrustPrompt {
    /// The name players see.
    pub name: String,
    /// Who runs it: the team's display name, absent when the team set none.
    pub team: Option<String>,
    /// The modpack's name, absent for a Modrinth modpack version (the server's own name stands).
    pub pack: Option<String>,
    /// How many files install on the player's computer: the mod list's count when it was read,
    /// else the view's.
    pub mod_count: u32,
    /// Where those files come from; absent when the list couldn't be read.
    pub sources: Option<ModSourceCounts>,
    /// The server runs a Modrinth modpack version: everything comes from Modrinth.
    pub modrinth_pack: bool,
    /// Where the "Update this server's pack automatically" switch starts.
    pub auto_update: bool,
}

/// How many of a pack's files come from each source.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModSourceCounts {
    pub modrinth: u32,
    pub curseforge: u32,
    /// Downloaded from a web address the server's team chose.
    pub web: u32,
    /// Uploaded to the pack by the server's owner.
    pub uploaded: u32,
    /// A source this launcher doesn't know yet.
    pub other: u32,
}

impl From<launcher_core::invite::ModCounts> for ModSourceCounts {
    fn from(c: launcher_core::invite::ModCounts) -> Self {
        Self {
            modrinth: c.modrinth,
            curseforge: c.curseforge,
            web: c.url,
            uploaded: c.uploaded,
            other: c.other,
        }
    }
}

/// A server instance's live status, for the pill, the address line and the dead-link plate.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerStatusView {
    /// `None` when unknown (a dead link).
    pub status: Option<ServerStatus>,
    pub players: Option<ServerPlayers>,
    pub whitelisted: bool,
    pub pack_state: Option<String>,
    pub gone: bool,
    /// The last known address.
    pub address: Option<ServerAddress>,
    /// The last known join name, shown in place of `address`.
    pub join: Option<String>,
}

fn owned(s: &Option<String>) -> Option<String> {
    non_empty(s).map(str::to_string)
}

impl JoinPreview {
    pub fn new(
        link: &InviteLink,
        ev: &EngineView,
        icon: Option<String>,
        existing: Option<String>,
    ) -> Self {
        let view = &ev.view;
        let display_name = view.team.display_name.trim().to_string();
        let accent = accent_of(&view.team.accent);
        let team = (!display_name.is_empty() || accent.is_some()).then_some(ServerTeam {
            display_name,
            accent,
        });
        JoinPreview {
            host: link.host().to_string(),
            name: view.shown_name(),
            motd: view.motd.chars().take(512).collect(),
            kind: view.kind.clone(),
            status: view.status(),
            players: view.players.as_ref().map(ServerPlayers::from),
            game: ServerGame {
                version: owned(&view.game.version),
                loader: owned(&view.game.loader),
                loader_version: owned(&view.game.loader_version),
            },
            pack: view.pack.as_ref().map(|p| ServerPack {
                name: p.name.trim().to_string(),
                version: owned(&p.version),
                mod_count: p.mod_count,
                state: p.state.clone(),
            }),
            whitelisted: view.whitelisted,
            team,
            address: ServerAddress::from_view(&view.address, &ev.engine),
            join: view.address.join_name(),
            icon,
            existing,
        }
    }
}

/// One page of Perland's public server list.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicServerPage {
    pub servers: Vec<PublicServerCard>,
    /// How many servers the Engine lists for these filters, over all pages.
    pub total: u32,
    pub facets: Facets,
}

/// A listed server. `token` is its invite's credential: it reaches the window (it keys the icon
/// request) and nothing else.
#[derive(Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicServerCard {
    pub token: String,
    /// The canonical invite Play joins, if the server has one.
    pub invite: Option<String>,
    /// Can Play join it? False for a modded server without a modpack.
    pub joinable: bool,
    /// What players type: the server's join name, else `host:port`.
    pub address: Option<String>,
    /// The server's own name, which never changes (the panel's address for it).
    pub name: String,
    /// The name players see: the team's display name, else `name`.
    pub display_name: String,
    /// Present only when the server has an icon.
    pub icon_version: Option<String>,
    pub game: ServerGame,
    pub modded: bool,
    pub status: ServerStatus,
    pub players: Option<ServerPlayers>,
    pub whitelisted: bool,
    pub pack: Option<ServerPack>,
    pub categories: Vec<String>,
    pub language: String,
    pub region: Option<String>,
    /// The instance that already joins this server, if any.
    pub instance: Option<String>,
    /// The server's space in the launcher, when its store has one; `None` from Engines without it.
    pub site: Option<CardSite>,
}

/// What a card knows of the server's launcher space: whether the full site (the Room) is on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CardSite {
    pub launcher: bool,
}

// Manual Debug: the token is a credential.
impl fmt::Debug for PublicServerCard {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("PublicServerCard")
            .field("name", &self.name)
            .finish_non_exhaustive()
    }
}

/// The signed-in player's servers: the ones they own, were invited to, or follow.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YourServersPage {
    pub servers: Vec<YourServerCard>,
    /// Servers the player owns or helps run that no card above (and not the free server's
    /// own card) already shows. Empty when they can't be read.
    pub managed: Vec<ManagedServer>,
}

/// A server of Your servers: the public list's card, whose `status` may also be `offline`,
/// plus how the player relates to it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YourServerCard {
    #[serde(flatten)]
    pub card: PublicServerCard,
    /// `owner`, `invited` or `followed`.
    pub relation: String,
    /// Whether the player follows it (an owner or invitee can too).
    pub following: bool,
    /// The server the player can manage this card as, when they can.
    pub manage: Option<ManageRef>,
}

/// The player's free server (spec "Create a server for friends" §5 and §6.2): the limits every
/// free server has, whether they may create one now, and theirs.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FreeServerPage {
    pub limits: FreeLimits,
    /// `reason` is the Engine's word: `email_required`, `free_server_exists`,
    /// `too_many_free_servers` (with `retryAfter` seconds), `free_servers_full`, `host_full`,
    /// `free_servers_paused` or `free_server_blocked`.
    pub create: CreateAllowance,
    pub server: Option<FreeServerCard>,
}

/// The owner's free server as a card, built from the free-server view. `status` folds what the
/// card's pill doesn't know (`creating`, `deleting`, `stopped`) and `freeStatus` keeps the
/// Engine's word. `joinable` needs an invite, a status other than `creating`, `deleting` and
/// `stopped`, and a disk within its limit.
#[derive(Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FreeServerCard {
    #[serde(flatten)]
    pub card: PublicServerCard,
    /// `vanilla`, `modrinth`, or `pack` (made from an instance).
    pub kind: String,
    pub memory_mb: u32,
    pub max_players: u32,
    /// `online`, `starting`, `sleeping`, `offline`, `stopped`, `creating`, `deleting`, or a
    /// newer Engine's word.
    pub free_status: String,
    /// When an unused server is deleted; `warned` once the owner was told.
    pub deletion: Option<Deletion>,
    pub disk: Disk,
    /// The invite link to share (holds the invite's credential).
    pub invite_url: Option<String>,
    /// `perland://join?invite=…`, for friends who have the launcher.
    pub join_url: Option<String>,
    /// The server in Manage, when the player's managed servers name it.
    pub manage: Option<ManageRef>,
}

// Manual Debug: the invite URLs hold the invite's credential.
impl fmt::Debug for FreeServerCard {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("FreeServerCard")
            .field("name", &self.card.name)
            .field("free_status", &self.free_status)
            .finish_non_exhaustive()
    }
}

/// One page of a server's news, newest first, and the marker of what the player has seen.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerNews {
    pub posts: Vec<NewsPostView>,
    /// Pass it back as `before` for the next page; absent on the last.
    pub next_before: Option<String>,
    /// The `createdAt` of the newest post the player has seen on this server, if any.
    pub seen: Option<String>,
}

/// A news post. Times are the Engine's RFC3339 text; `body` is plain text.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NewsPostView {
    pub id: String,
    /// `update`, `event` or `modpack`; anything else the Engine sends is an `update`.
    #[serde(rename = "type")]
    pub kind: String,
    pub title: String,
    pub body: String,
    pub starts_at: Option<String>,
    pub ends_at: Option<String>,
    pub image_version: Option<String>,
    /// A modpack post's changes; none when the Engine could not read the pack.
    pub modpack: Option<NewsChangesView>,
    pub created_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct NewsChangesView {
    pub added: NameListView,
    pub removed: NameListView,
    pub updated: NameListView,
}

/// Some mods: how many, and the first few by name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct NameListView {
    pub count: u32,
    pub names: Vec<String>,
}

/// A Java the player can choose, and how it fits the game (unknown when the version's needs are).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct JavaFound {
    pub path: PathBuf,
    pub major: u32,
    pub version: String,
    pub vendor: Option<String>,
    pub fit: Option<JavaFit>,
    /// Adoptium's Temurin: suggested as the alternative to Automatic.
    pub recommended: bool,
}

impl JavaFound {
    pub fn new(install: JavaInstall, required: Option<u32>) -> Self {
        Self {
            fit: required.map(|r| JavaFit::of(r, install.major)),
            recommended: install.vendor.as_deref() == Some(TEMURIN),
            path: install.path,
            major: install.major,
            version: install.version,
            vendor: install.vendor,
        }
    }
}

/// The Java an instance's game asks for (when it could be looked up) and every Java on this
/// computer: the ones that match first, Temurin first among equals, then newest first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct JavaOverview {
    pub required: Option<u32>,
    pub installs: Vec<JavaFound>,
}

impl JavaOverview {
    pub fn new(required: Option<u32>, installs: Vec<JavaInstall>) -> Self {
        let mut installs: Vec<JavaFound> = installs
            .into_iter()
            .map(|i| JavaFound::new(i, required))
            .collect();
        installs.sort_by_key(|j| {
            (
                j.fit != Some(JavaFit::Matches),
                !j.recommended,
                std::cmp::Reverse(j.major),
            )
        });
        Self { required, installs }
    }
}

/// Browse's search box and filters. With `instance`, its game decides `minecraft` and `loader`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchRequest {
    pub query: String,
    pub kind: ContentKind,
    #[serde(default)]
    pub instance: Option<String>,
    #[serde(default)]
    pub minecraft: Option<String>,
    #[serde(default)]
    pub loader: Option<LoaderKind>,
    #[serde(default)]
    pub categories: Vec<String>,
    #[serde(default)]
    pub sort: SortIndex,
    #[serde(default)]
    pub offset: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum PlanTargetRequest {
    Instance { id: String },
    New,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowsePlanRequest {
    pub project: String,
    #[serde(default)]
    pub version: Option<String>,
    pub target: PlanTargetRequest,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum PlanTargetView {
    Instance {
        id: String,
        name: String,
        minecraft: String,
        loader: Option<LoaderKind>,
    },
    New {
        name: String,
        minecraft: String,
        loader: Option<LoaderKind>,
    },
}

/// One thing an install adds, as the confirm dialog shows it. URLs and hashes stay in the app.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanItemView {
    pub project_id: String,
    pub title: String,
    pub kind: ContentKind,
    pub version_number: String,
    pub file_name: String,
    pub size: u64,
    pub reason: ItemReason,
}

impl From<&PlanItem> for PlanItemView {
    fn from(item: &PlanItem) -> Self {
        Self {
            project_id: item.project_id.clone(),
            title: item.title.clone(),
            kind: item.kind,
            version_number: item.version_number.clone(),
            file_name: item.file.file_name.clone(),
            size: item.file.size,
            reason: item.reason.clone(),
        }
    }
}

/// A stored install plan; the webview installs it by `plan_id` only.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallPlanView {
    pub plan_id: String,
    pub target: PlanTargetView,
    pub items: Vec<PlanItemView>,
    pub skipped: Vec<PlanSkip>,
    pub total_size: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallResult {
    /// The instance the files went into (a new one for a "New instance" plan).
    pub instance: Instance,
    pub added: Vec<String>,
}

/// The Perland account card: whether the Engine has player accounts on, the ways to sign in it
/// offers (`discord`, `email`, `github`), and the signed-in player. Never carries the token.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PerlandStatus {
    /// False hides the card and everything Perland-account related.
    pub enabled: bool,
    pub methods: Vec<String>,
    pub account: Option<PerlandAccount>,
}

/// The signed-in Perland player, as the launcher shows them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PerlandAccount {
    /// The display name, else the GitHub login, else the email, else `""` (the UI then says
    /// "Perland player").
    pub name: String,
    /// The display name the player picked, never the email; `""` without one (email-only
    /// players). Prefills a free server's name.
    pub display_name: String,
    pub email: Option<String>,
    /// Whether a Discord account is linked.
    pub discord: bool,
    /// Whether the Perland account has a GitHub identity.
    pub github: bool,
    /// The sign-in that made this session created the player.
    pub new_player: bool,
    /// The linked Minecraft account's name, as it was when linked.
    pub minecraft: Option<String>,
}

/// A Minecraft link code, typed in the game as `/perland link <code>`, and its lifetime in
/// seconds.
#[derive(Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkCodeView {
    pub code: String,
    pub expires_in: u64,
}

// Manual Debug: the code links an account to whoever types it first.
impl fmt::Debug for LinkCodeView {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("LinkCodeView")
            .field("expires_in", &self.expires_in)
            .finish_non_exhaustive()
    }
}

/// The signed-in player's totals on the servers whose invite is on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PerlandStats {
    pub servers: Vec<ServerStatsView>,
}

/// A player's totals on one server. `token` is the server's invite credential, which matches it
/// to a card (`PublicServerCard.token`); `instance` is the instance that joins it, if any.
#[derive(Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerStatsView {
    pub token: String,
    pub instance: Option<String>,
    pub name: String,
    pub playtime_seconds: u64,
    pub advancements: u32,
    /// The completed advancements' IDs (`minecraft:story/mine_stone`), sorted.
    pub advancement_ids: Vec<String>,
}

// Manual Debug: the token is a credential.
impl fmt::Debug for ServerStatsView {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ServerStatsView")
            .field("instance", &self.instance)
            .field("name", &self.name)
            .field("playtime_seconds", &self.playtime_seconds)
            .field("advancements", &self.advancements)
            .field("advancement_ids", &self.advancement_ids.len())
            .finish_non_exhaustive()
    }
}

/// An email code is on its way: seconds until another may be asked for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EmailCodeSent {
    pub resend_in: u64,
}

/// Whether the player can play, read without a network call (`account_ready`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountReady {
    /// The active account is a Microsoft account with a stored refresh token.
    pub ready: bool,
}

/// Where a Discord sign-in is: waiting for the browser, or redeeming the code it brought back.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum PerlandSignInPhase {
    Waiting,
    Exchanging,
}

/// Where a Microsoft sign-in stands: the player's browser is open (`waiting`, the Azure app),
/// the launcher's Microsoft window is open (`window`, the Minecraft Launcher's client), or the
/// code it brought back is being redeemed (`exchanging`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum MicrosoftSignInPhase {
    Waiting,
    Window,
    Exchanging,
}

/// A server a Manage call is about: its team and its name there.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManageRef {
    pub tenant_id: String,
    pub stack: String,
}

/// A server the player owns or helps run, in Your servers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagedServer {
    pub tenant_id: String,
    /// The team's display name.
    pub team_name: String,
    pub stack: String,
    /// What the card shows: the server's name (today, `stack`).
    pub name: String,
    /// `running`, `asleep`, `starting`, `stopping`, `stopped` or `unknown`.
    pub state: String,
    /// What a player types to join, when the server has one.
    pub address: Option<String>,
    /// The player's own free server (the team is on the free plan).
    pub free: bool,
}

/// One server in Manage: its state and who is on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManageDetail {
    pub tenant_id: String,
    pub stack: String,
    /// As `ManagedServer.state`.
    pub state: String,
    pub address: Option<String>,
    /// Players on now and the most allowed; only while running, and when the server said.
    pub online: Option<u32>,
    pub max: Option<u32>,
    pub players: Vec<String>,
    /// Saved changes wait for a restart.
    pub pending_restart: bool,
    pub version: String,
    /// When an idle server is stopped, if it is going to be.
    pub stops_at: Option<String>,
}

/// Why a server's last run went wrong. The UI words it by `code` with `params`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManageCause {
    pub code: String,
    /// The UI has words for this code.
    pub known: bool,
    /// The plugin or mod it is about.
    pub subject: Option<String>,
    pub params: BTreeMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManageDiagnosis {
    /// The last run failed.
    pub failed: bool,
    /// The server ran out of memory.
    pub oom_killed: bool,
    pub cause: Option<ManageCause>,
}

/// A banned player and why, when the ban says.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManageBan {
    pub name: String,
    pub reason: Option<String>,
}

/// A server's player lists.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagePlayers {
    pub running: bool,
    /// Who is on now; empty while the server isn't running.
    pub online: Vec<String>,
    pub whitelist: Vec<String>,
    pub admins: Vec<String>,
    pub bans: Vec<ManageBan>,
    /// A list couldn't be read and shows empty.
    pub unreadable: bool,
}

/// Names to add to a list or take off it.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManageListChange {
    /// `whitelist`, `admins`, `bans` or `online` (only to remove: a kick).
    pub list: String,
    pub add: bool,
    pub names: Vec<String>,
}

/// What a change did to one name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManageChangeResult {
    pub name: String,
    pub status: String,
    pub message: Option<String>,
}

/// The settings a player edits in Manage.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManageSettings {
    pub revision: String,
    pub motd: String,
    /// The MOTD holds colour codes the launcher's editor would lose.
    pub motd_read_only: bool,
    pub mode: String,
    pub difficulty: String,
    pub max_players: Option<u32>,
    pub pvp: bool,
    pub enable_whitelist: bool,
    pub version: String,
    /// A modpack decides the version.
    pub version_locked: bool,
    pub pending_restart: bool,
}

/// A team the player may create a server on ("Create a server" → Where): one they own or are a
/// member of, never a viewer's, and never the free team (its server is the free server).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatableTeam {
    pub tenant_id: String,
    /// The team's display name.
    pub name: String,
}

/// How big a server the team can make now: the memory choices in whole GB (up to what the team
/// has available, or its plan's limit when nothing is left to run one now), the one picked
/// first, and the cores the server gets (not asked).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TeamRoom {
    pub memory_gb: Vec<u32>,
    pub default_gb: u32,
    pub cpu: f64,
    /// How many more servers the team's plan lets it make; `None` when the Engine didn't say.
    pub servers_left: Option<u32>,
}

/// A server to create on a team. `version` is the Minecraft version; `loader_version` only for a
/// modded type (none: the Engine installs the newest). `settings` left out: every default.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TeamCreateRequest {
    pub tenant_id: String,
    pub name: String,
    pub r#type: String,
    pub version: String,
    pub loader_version: Option<String>,
    pub memory_gb: u32,
    pub settings: Option<launcher_core::perland::FreeServerSettings>,
}

/// A server to create on a team from instance `id`: the instance decides what it runs.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TeamInstanceRequest {
    pub tenant_id: String,
    pub id: String,
    pub name: String,
    pub memory_gb: u32,
    pub settings: Option<launcher_core::perland::FreeServerSettings>,
}

/// A server made on a team. `started` is false when the team had no room to run it
/// (`not_started_reason` `quota_exceeded`, or `host_full`): it exists, stopped.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TeamServerCreated {
    pub tenant_id: String,
    pub stack: String,
    pub started: bool,
    pub not_started_reason: Option<String>,
    pub address: Option<String>,
}

/// A settings save from Manage.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManageSettingsSave {
    pub revision: String,
    /// `None` leaves the MOTD as it is.
    pub motd: Option<String>,
    pub mode: String,
    pub difficulty: String,
    /// `None` takes the server's default.
    pub max_players: Option<u32>,
    pub pvp: bool,
    pub enable_whitelist: bool,
    /// `None` leaves the version as it is.
    pub version: Option<String>,
    /// `now` or `next_restart`.
    pub apply: String,
    #[serde(default)]
    pub confirm_version_change: bool,
    #[serde(default)]
    pub acknowledge_data_loss: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManageSaved {
    pub settings: ManageSettings,
    /// The running server was recreated with the changes.
    pub restarted: bool,
    /// The changes wait for the next start or restart.
    pub pending: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManageConsoleReply {
    pub ok: bool,
    /// The server's answer without colour codes.
    pub output: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    use launcher_core::{
        instances::SourceRef,
        sources::{DesiredState, PackAbout},
        sync::{plan::Changes, PendingUpdate, SyncReport},
    };

    fn changes() -> Changes {
        Changes {
            from_version: Some("1.0.3".into()),
            to_version: "1.0.4".into(),
            added: vec!["JEI".into(), "Create".into()],
            updated: vec!["Sodium".into()],
            removed: vec!["Zoomify".into()],
        }
    }

    #[test]
    fn an_update_and_a_summary_keep_names_and_counts() {
        let pending = PendingUpdate {
            source: SourceRef::Packwiz {
                url: "https://example.com/pack.toml".into(),
            },
            desired: DesiredState {
                name: "Sky".into(),
                pack_version: "1.0.4".into(),
                minecraft: "1.20.1".into(),
                loader: None,
                files: vec![],
                stamp: "s2".into(),
                about: PackAbout::default(),
                archive: None,
            },
            changes: changes(),
            kept: vec!["config/a.toml".into()],
            files: vec![
                launcher_core::sync::plan::ChangedFile {
                    name: "JEI".into(),
                    path: "mods/jei.jar".into(),
                    change: FileChange::Added,
                    from: FileFrom::Host("github.com".into()),
                },
                launcher_core::sync::plan::ChangedFile {
                    name: "Sodium".into(),
                    path: "mods/sodium.jar".into(),
                    change: FileChange::Updated,
                    from: FileFrom::Host("cdn.modrinth.com".into()),
                },
            ],
        };
        let update = PackUpdate::from(&pending);
        assert_eq!(update.files[0].origin, FileOrigin::Web);
        assert_eq!(update.files[0].host.as_deref(), Some("github.com"));
        assert!(update.files[0].needs_look);
        assert_eq!(update.files[1].origin, FileOrigin::Modrinth);
        assert!(!update.files[1].needs_look);
        assert!(update.needs_look());
        assert_eq!(update.added, vec!["JEI".to_string(), "Create".to_string()]);
        assert_eq!(update.kept, vec!["config/a.toml".to_string()]);
        let json = serde_json::to_value(&update).unwrap();
        assert_eq!(json["fromVersion"], "1.0.3");
        assert_eq!(json["toVersion"], "1.0.4");

        let summary = SyncSummary::from(&SyncReport {
            up_to_date: false,
            changes: changes(),
            kept_modified: vec!["options.txt".into()],
            game_changed: false,
            set_aside: vec!["mods/old.jar".into()],
        });
        assert_eq!((summary.added, summary.updated, summary.removed), (2, 1, 1));
        let json = serde_json::to_value(&summary).unwrap();
        assert_eq!(json["keptModified"][0], "options.txt");
        assert_eq!(json["setAside"][0], "mods/old.jar");
    }

    #[test]
    fn pack_add_requests_are_tagged_by_kind() {
        let link: PackAddRequest =
            serde_json::from_str(r#"{"kind":"link","url":"https://x.example/pack.toml"}"#).unwrap();
        assert_eq!(
            link,
            PackAddRequest::Link {
                url: "https://x.example/pack.toml".into()
            }
        );
        let file: PackAddRequest =
            serde_json::from_str(r#"{"kind":"file","path":"C:/Downloads/Sky.mrpack"}"#).unwrap();
        assert_eq!(
            file,
            PackAddRequest::File {
                path: "C:/Downloads/Sky.mrpack".into()
            }
        );
        let downloads: OpenTarget = serde_json::from_str(r#"{"kind":"downloads"}"#).unwrap();
        assert_eq!(downloads, OpenTarget::Downloads);
    }

    #[test]
    fn a_pack_add_request_never_prints_an_invite_token() {
        let token = "Z".repeat(43);
        let invite = PackAddRequest::Link {
            url: format!("https://play.example.com/{token}"),
        };
        let shown = format!("{invite:?}");
        assert!(!shown.contains(&token), "{shown}");
        assert!(
            shown.contains("https://play.example.com/<invite>"),
            "{shown}"
        );

        let packwiz = PackAddRequest::Link {
            url: "https://x.example/pack.toml".into(),
        };
        assert_eq!(
            format!("{packwiz:?}"),
            r#"Link { url: "https://x.example/pack.toml" }"#
        );
        let file = PackAddRequest::File {
            path: "C:/Downloads/Sky.mrpack".into(),
        };
        assert_eq!(
            format!("{file:?}"),
            r#"File { path: "C:/Downloads/Sky.mrpack" }"#
        );
    }

    #[test]
    fn open_target_round_trips_tagged() {
        let t: OpenTarget = serde_json::from_str(r#"{"kind":"mods","id":"pack"}"#).unwrap();
        assert_eq!(t, OpenTarget::Mods { id: "pack".into() });
        let packs: OpenTarget =
            serde_json::from_str(r#"{"kind":"resource_packs","id":"x"}"#).unwrap();
        assert_eq!(packs, OpenTarget::ResourcePacks { id: "x".into() });
        let shaders: OpenTarget =
            serde_json::from_str(r#"{"kind":"shader_packs","id":"x"}"#).unwrap();
        assert_eq!(shaders, OpenTarget::ShaderPacks { id: "x".into() });
        let d: OpenTarget = serde_json::from_str(r#"{"kind":"data"}"#).unwrap();
        assert_eq!(d, OpenTarget::Data);
    }

    #[test]
    fn app_info_is_camel_case() {
        let info = AppInfo {
            version: "0.1.0".into(),
            build: Build::Dev,
            offline_allowed: true,
            system_memory_mb: 16384,
            graphics: launcher_core::graphics::GraphicsSupport::unknown(),
            data_dir: "C:/x".into(),
            panel: false,
        };
        let json = serde_json::to_value(&info).unwrap();
        assert_eq!(json["offlineAllowed"], true);
        assert_eq!(json["build"], "dev");
        assert_eq!(json["systemMemoryMb"], 16384);
    }

    #[test]
    fn browse_requests_read_their_wire_shapes() {
        let search: SearchRequest = serde_json::from_str(
            r#"{"query":"sodium","kind":"resource_pack","instance":null,"minecraft":"1.20.1","loader":"fabric","categories":["adventure"],"sort":"downloads","offset":20}"#,
        )
        .unwrap();
        assert_eq!(search.kind, ContentKind::ResourcePack);
        assert_eq!(search.sort, SortIndex::Downloads);
        let plan: BrowsePlanRequest = serde_json::from_str(
            r#"{"project":"sodium","version":null,"target":{"kind":"instance","id":"asalith"}}"#,
        )
        .unwrap();
        assert_eq!(
            plan.target,
            PlanTargetRequest::Instance {
                id: "asalith".into()
            }
        );
        let new: BrowsePlanRequest =
            serde_json::from_str(r#"{"project":"x","version":"v1","target":{"kind":"new"}}"#)
                .unwrap();
        assert_eq!(new.target, PlanTargetRequest::New);
    }

    #[test]
    fn plan_views_hide_urls_and_hashes() {
        let plan = crate::testing::sample_plan(false);
        let view = PlanItemView::from(&plan.items[1]);
        let json = serde_json::to_value(&view).unwrap();
        assert_eq!(json["reason"]["kind"], "dependency");
        assert_eq!(json["reason"]["of"], "Sodium");
        assert_eq!(json["fileName"], "fabric-api.jar");
        assert!(json.get("url").is_none() && json.get("hashes").is_none());
    }

    #[test]
    fn link_code_and_server_stats_debug_hide_their_secrets() {
        let code = LinkCodeView {
            code: "ABCD-EFGH".into(),
            expires_in: 600,
        };
        let shown = format!("{code:?}");
        assert!(!shown.contains("ABCD") && shown.contains("600"));
        let stats = PerlandStats {
            servers: vec![ServerStatsView {
                token: "t".repeat(43),
                instance: Some("asalith".into()),
                name: "Asalith".into(),
                playtime_seconds: 60,
                advancements: 1,
                advancement_ids: vec!["minecraft:story/root".into()],
            }],
        };
        let shown = format!("{stats:?}");
        assert!(!shown.contains(&"t".repeat(43)) && shown.contains("Asalith"));
    }

    fn install(path: &str, major: u32) -> JavaInstall {
        JavaInstall {
            path: path.into(),
            major,
            version: format!("{major}.0.1"),
            vendor: Some("Eclipse Temurin".into()),
        }
    }

    #[test]
    fn javas_that_fit_the_game_come_first() {
        let installs = vec![install("/j21", 21), install("/j17", 17), install("/j8", 8)];
        let overview = JavaOverview::new(Some(17), installs.clone());
        let order: Vec<_> = overview.installs.iter().map(|j| (j.major, j.fit)).collect();
        assert_eq!(
            order,
            vec![
                (17, Some(JavaFit::Matches)),
                (21, Some(JavaFit::Newer)),
                (8, Some(JavaFit::TooOld)),
            ]
        );
        assert_eq!(
            overview.installs[0].vendor.as_deref(),
            Some("Eclipse Temurin")
        );
        // Without knowing what the game needs, nothing is judged and newest stays first.
        let unknown = JavaOverview::new(None, installs);
        assert!(unknown.installs.iter().all(|j| j.fit.is_none()));
        assert_eq!(unknown.installs[0].major, 21);
    }

    #[test]
    fn temurin_is_the_suggested_alternative_among_equals() {
        let zulu = JavaInstall {
            vendor: Some("Azul Zulu".into()),
            ..install("/zulu17", 17)
        };
        let overview = JavaOverview::new(
            Some(17),
            vec![zulu, install("/temurin17", 17), install("/temurin21", 21)],
        );
        let order: Vec<_> = overview
            .installs
            .iter()
            .map(|j| (j.path.to_str().unwrap(), j.recommended))
            .collect();
        // Fit still decides first; Temurin only leads among Javas that fit equally well.
        assert_eq!(
            order,
            vec![
                ("/temurin17", true),
                ("/zulu17", false),
                ("/temurin21", true)
            ]
        );
    }
}

/// One medal as the medals screen shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MedalView {
    pub id: String,
    /// `local` (anyone using the launcher) or `perland` (a Perland account and server).
    pub group: String,
    /// `ladder` or `single`.
    pub kind: String,
    /// What a ladder counts: `time` (seconds) or `count`.
    pub unit: String,
    /// 0 while not earned; 1 to 4 (copper to diamond). A single shows its rim once earned.
    pub tier: u8,
    /// The tier a single shows once earned; 0 for a ladder.
    pub rim: u8,
    /// A ladder's reading now, or a single's 0/1 (0 for a Perland medal while no stats are read).
    pub value: u64,
    /// A ladder's next threshold; none at diamond and for singles.
    pub goal: Option<u64>,
    /// A ladder's four thresholds.
    pub steps: Vec<u64>,
    /// When the shown tier was first reached (RFC 3339).
    pub earned_at: Option<String>,
}

/// The medals screen: every medal in display order, and whether they are saved to a Perland
/// account (signed in) or this computer only.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MedalsView {
    pub medals: Vec<MedalView>,
    pub saved_to_account: bool,
}

/// A server's space in the launcher (the Server Room), read from its invite view and public
/// store. `launcher: false` means "show the plain page": the plain data stays, the server's
/// art and colour don't. Owner text is plain text: draw it as text.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerSiteView {
    pub name: String,
    /// The team that sells: "Sold by <team>, not Perland".
    pub team: String,
    /// The launcher room nearest the server's theme: `laminate | stone | night | forest |
    /// nether | end`; `null` keeps the player's own room (an unknown theme, or no site).
    pub room: Option<String>,
    /// The server's colour as `#rrggbb`, readable (3:1) on `room`'s ground; `null` without a
    /// known room or a usable accent.
    pub server_colour: Option<String>,
    /// The server's icon as a `data:` URL, or `null`.
    pub crest_url: Option<String>,
    /// The banner as a `data:` URL, or `null` (the Room paints its own landscape).
    pub banner_url: Option<String>,
    pub page: RoomPageView,
    pub packages: Vec<PackageView>,
    pub selling: bool,
    pub launcher: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RoomPageView {
    pub tagline: Option<String>,
    pub featured_package_id: Option<String>,
    pub announcements: Vec<AnnouncementView>,
    pub goal: Option<GoalView>,
    pub supporters: Vec<String>,
    pub recent: Vec<RecentBuyView>,
    pub discord: Option<LinkOutView>,
    pub faq: Vec<FaqView>,
    pub rules: Vec<String>,
    pub while_you_wait: bool,
    pub community_tab: bool,
    /// The language owner text is written in (`en`, `es`, …), when the server says.
    pub language: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnnouncementView {
    pub text: String,
    /// `info | sale | event`.
    pub tone: String,
    pub ends_at: Option<String>,
    pub is_event: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GoalView {
    pub title: String,
    pub text: String,
    /// The month's progress; may pass 100.
    pub percent: f64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentBuyView {
    pub player_name: String,
    pub package_name: String,
    pub at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkOutView {
    pub label: String,
    pub url: String,
    pub host: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FaqView {
    pub question: String,
    /// Plain text; a line starting `- ` is a list item.
    pub answer: String,
}

/// A package for sale. The price is in the currency's minor unit; the UI formats it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageView {
    pub id: String,
    pub name: String,
    /// Plain text; a line starting `- ` is a list item.
    pub description: String,
    pub category: String,
    /// `one_time | fixed | recurring`.
    pub kind: String,
    /// Lower-case ISO 4217 (`usd`).
    pub currency: String,
    pub price_minor: i64,
    pub duration_days: Option<u32>,
    /// `week | month | year` for a recurring package.
    pub interval: Option<String>,
    pub image_version: Option<String>,
    pub bedrock: bool,
    pub featured: bool,
}

/// A checkout opened in the browser. The receipt token stays in the app: the UI only holds
/// this opaque key.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuyStarted {
    pub receipt_key: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeliveriesView {
    pub pending: u32,
    pub done: u32,
    pub failed: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReceiptView {
    pub package_name: String,
    pub player_name: String,
    /// `pending | paid | failed | refunded | unknown`.
    pub status: String,
    pub deliveries: DeliveriesView,
}

/// A store purchase of the signed-in account, on any server.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PurchaseView {
    pub id: String,
    /// The server's name; `""` once the server is gone.
    pub store: String,
    pub package_name: String,
    pub kind: String,
    pub player_name: String,
    pub amount_minor: i64,
    pub refunded_minor: i64,
    pub currency: String,
    pub status: String,
    pub created_at: String,
    pub paid_at: Option<String>,
    pub active: bool,
    pub ends_at: Option<String>,
    pub subscription_status: Option<String>,
    pub cancel_at_period_end: bool,
    pub cancelable: bool,
    pub deliveries: DeliveriesView,
}
