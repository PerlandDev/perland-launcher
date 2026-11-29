//! Writes one sample of every type the UI receives into `ui/src/ipc/contract/`, or checks the
//! committed copies are current. The UI's tests parse these with its zod schemas, so a renamed or
//! retyped field fails on one side or the other.
use std::{collections::BTreeMap, path::PathBuf};

use launcher_app::dto::{
    BrowsePlanRequest, InstallPlanView, InstallResult, ManageBan, ManageCause, ManageChangeResult,
    ManageConsoleReply, ManageDetail, ManageDiagnosis, ManagePlayers, ManageRef, ManageSaved,
    ManageSettings, ManagedServer, PlanItemView, PlanTargetRequest, PlanTargetView, SearchRequest,
};
use launcher_app::dto::{
    CreatableTeam, TeamCreateRequest, TeamInstanceRequest, TeamRoom, TeamServerCreated,
};
use launcher_app::{
    deep_link::DeepLink,
    dto::{
        AccountReady, AppInfo, ArtChoice, BannerView, Build, CardSite, ContentFile, ContinueKind,
        ContinueTarget, DropAdded, DropResult, DropSkipReason, DropSkipped, DroppedFile,
        EmailCodeSent, FreeServerCard, FreeServerPage, FriendsCheck, IconChoice, ImportPreview,
        ImportRequest, InstanceArtData, JavaFound, JavaOverview, JoinPreview, LinkCodeView,
        ManualProgress, MedalView, MedalsView, MicrosoftSignInPhase, ModSourceCounts, NameListView,
        NewInstance, NewsChangesView, NewsPostView, OpenTarget, OptionalChoice, PackAddRequest,
        PackContents, PackMod, PackStatus, PackUpdate, PerlandAccount, PerlandSignInPhase,
        PerlandStats, PerlandStatus, PlaytimeEntry, PublicServerCard, PublicServerPage,
        RestorePointDto, RunSnapshot, ServerGame, ServerNews, ServerPack, ServerPlayers,
        ServerStatsView, ServerStatusView, ServerTeam, SharePreview, SyncSummary, TrustPrompt,
        UpdateFile, YourServerCard, YourServersPage,
    },
    events::{AppEvent, CrashFix, ExitInfo, RunStateKind},
    updates::UpdateState,
};
use launcher_core::browse::{
    compat::ContentKind,
    plan::{ItemReason, PlanSkip, SkipReason},
    project::{GalleryImage, ProjectDetail, SideSupport, VersionInfo},
    search::{SearchHit, SearchPage, SortIndex},
};
use launcher_core::dropped::DroppedKind;
use launcher_core::{
    accounts::{offline_account, AccountsFile},
    download::Hashes,
    events::TaskId,
    instances::{
        ArtMode, BannerEdges, DamagedInstance, Focus, GameSpec, GameWindow, IconMode, Instance,
        InstanceListing, JavaSettings, LoaderSpec, ServerAddress, ServerLink, ServerStatus,
        ServerTrust, SourceRef, UpdateHold, UpdatePolicy,
    },
    invite::invite_link_cases,
    java::JavaFit,
    launch::crash::{Crash, CrashCause, ModRef, Vendor},
    meta::{
        catalog::{LoaderVersion, McKind, McVersion},
        loaders::LoaderKind,
    },
    mods::LocalMod,
    perland::{
        CreateAllowance, Deletion, Disk, EngineVersion, FreeLimits, FreeServerSettings,
        FreeSettingsLimits, MemoryLimits, PackLimits,
    },
    public_list::{Facets, ListQuery, ListSort},
    restore::{Change, PointKind},
    settings::{
        Accent, CustomRoom, DataSharing, IconShape, Lang, Settings, Theme, Transitions, UiFont,
    },
    shader_mods::{ShaderMod, ShaderSupport},
    share::{Category, CategoryCount, ShareChoice},
    sync::{origin::FileOrigin, plan::FileChange, ManualFile},
    ErrorCode, LauncherError,
};
use serde::Serialize;

fn sample_update() -> PackUpdate {
    PackUpdate {
        from_version: Some("1.0.3".into()),
        to_version: "1.0.4".into(),
        added: vec![
            "Just Enough Items".into(),
            "Create".into(),
            "Farmer's Delight".into(),
        ],
        updated: vec!["Sodium".into(), "Iris".into()],
        removed: vec!["Zoomify".into()],
        kept: vec!["config/sodium-options.json".into()],
        files: vec![
            UpdateFile {
                name: "Just Enough Items".into(),
                change: FileChange::Added,
                origin: FileOrigin::CurseForge,
                host: None,
                needs_look: false,
            },
            UpdateFile {
                name: "Create".into(),
                change: FileChange::Added,
                origin: FileOrigin::Modrinth,
                host: None,
                needs_look: false,
            },
            UpdateFile {
                name: "Farmer's Delight".into(),
                change: FileChange::Added,
                origin: FileOrigin::Web,
                host: Some("github.com".into()),
                needs_look: true,
            },
            UpdateFile {
                name: "survival-extras.jar".into(),
                change: FileChange::Updated,
                origin: FileOrigin::Uploaded,
                host: None,
                needs_look: true,
            },
            UpdateFile {
                name: "Iris".into(),
                change: FileChange::Updated,
                origin: FileOrigin::Pack,
                host: None,
                needs_look: true,
            },
        ],
        held: true,
    }
}

fn sample_manual() -> ManualFile {
    ManualFile {
        path: "mods/optifine.jar".into(),
        name: "OptiFine".into(),
        file_name: "OptiFine_1.20.1_HD_U_I6.jar".into(),
        page_url: "https://www.curseforge.com/projects/235216".into(),
        hashes: Hashes::sha1("3f786850e387550fdab836ed7e6dc881de23001b"),
    }
}

/// A fresh answer with a small catalog, a cached one from before expressions and sheets existed,
/// and the answers when it can't be had.
fn skin_catalog_answers() -> Vec<launcher_app::skins::CatalogAnswer> {
    use launcher_core::skin_catalog::CatalogStatus;
    let mut manifest: launcher_core::skin_catalog::Manifest = serde_json::from_value(serde_json::json!({
        "formatVersion": 1,
        "version": "60f573c45b9fc8115fa680f5516ce12c6c307ed7f1a848b5210dd477ef1a40ed",
        "license": "CC0-1.0",
        "slots": ["body", "mouth", "hat"],
        "tags": [{ "id": "casual", "name": { "en": "Casual", "es": "Casual" } }],
        "pieces": [{
            "id": "hat-cap",
            "slot": "hat",
            "name": { "en": "Cap", "es": "Gorra" },
            "tags": ["casual"],
            "areas": [
                { "id": "main", "name": { "en": "Main", "es": "Principal" }, "default": "#2f5aa8" }
            ],
            "files": {
                "classic": { "art": "a".repeat(64), "mask": "b".repeat(64) },
                "slim": { "art": "c".repeat(64), "mask": "d".repeat(64) }
            },
            "thumb": "e".repeat(64),
            "retired": false
        }],
        "looks": [{
            "id": "look-street",
            "name": { "en": "Street", "es": "Calle" },
            "tags": ["casual"],
            "model": "classic",
            "pieces": [
                { "id": "hat-cap", "colours": { "main": "#2f5aa8" } }
            ],
            "painting": "f".repeat(64),
            "thumb": "0".repeat(64),
            "retired": false
        }],
        "expressions": [{
            "id": "expr-happy",
            "name": { "en": "Happy", "es": "Feliz" },
            "eyes": "eyes-round",
            "brows": "brows-straight",
            "mouth": "mouth-smile"
        }],
        "sheets": {
            "pieces": { "file": "1".repeat(64), "columns": 24 },
            "looks": { "file": "", "columns": 0 }
        }
    }))
    .unwrap();
    assert_eq!(manifest.check(), Ok(()));
    let current = manifest.clone();
    manifest.expressions.clear();
    manifest.sheets = None;
    vec![
        launcher_app::skins::CatalogAnswer {
            manifest: Some(current.clone()),
            status: CatalogStatus::Fresh,
        },
        launcher_app::skins::CatalogAnswer {
            manifest: Some(current),
            status: CatalogStatus::Refreshing,
        },
        launcher_app::skins::CatalogAnswer {
            manifest: Some(manifest),
            status: CatalogStatus::Cached,
        },
        launcher_app::skins::CatalogAnswer {
            manifest: None,
            status: CatalogStatus::Unavailable,
        },
        launcher_app::skins::CatalogAnswer {
            manifest: None,
            status: CatalogStatus::TooNew,
        },
    ]
}

fn dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../ui/src/ipc/contract")
}

fn check(name: &str, value: impl Serialize) {
    let path = dir().join(format!("{name}.json"));
    let fresh = serde_json::to_string_pretty(&value).unwrap() + "\n";
    if std::env::var_os("UPDATE_CONTRACT").is_some() {
        std::fs::create_dir_all(dir()).unwrap();
        std::fs::write(&path, fresh).unwrap();
        return;
    }
    let current = std::fs::read_to_string(&path)
        .unwrap_or_default()
        .replace("\r\n", "\n");
    assert_eq!(
        current, fresh,
        "{name}.json is stale: run `UPDATE_CONTRACT=1 cargo test -p launcher-app --test contract` and commit the result"
    );
}

fn fabric_instance() -> Instance {
    Instance {
        id: "asalith-fields".into(),
        name: "Asalith Fields".into(),
        source: SourceRef::None,
        game: GameSpec {
            minecraft: "1.20.1".into(),
            loader: Some(LoaderSpec {
                kind: LoaderKind::Fabric,
                version: "0.16.14".into(),
            }),
        },
        update_policy: UpdatePolicy::Ask,
        optional_choices: BTreeMap::new(),
        java: JavaSettings {
            path: None,
            memory_mb: 4096,
            args: String::new(),
        },
        window: GameWindow::Default,
        server: None,
        art_seed: None,
        art: ArtMode::Auto,
        icon: None,
        banner_focus: Some(Focus { x: 30, y: 60 }),
        banner_zoom: Some(150),
        banner_edges: Some(BannerEdges::Pixel),
        banner_aspect: Some(1833),
        update_hold: None,
        server_trust: None,
    }
}

fn vanilla_instance() -> Instance {
    Instance {
        id: "creative-flat".into(),
        name: "Creative Flat".into(),
        source: SourceRef::None,
        game: GameSpec {
            minecraft: "26.3".into(),
            loader: None,
        },
        update_policy: UpdatePolicy::Ask,
        optional_choices: BTreeMap::new(),
        java: JavaSettings {
            path: Some(PathBuf::from("C:/Java/bin/java.exe")),
            memory_mb: 6144,
            args: "-XX:+UseG1GC -Dperland.note=\"a b\"".into(),
        },
        window: GameWindow::Size {
            width: 1920,
            height: 1080,
        },
        server: None,
        art_seed: Some("creative-flat".into()),
        art: ArtMode::Generated,
        icon: Some(IconMode::Generated),
        banner_focus: None,
        banner_zoom: None,
        banner_edges: None,
        banner_aspect: None,
        update_hold: None,
        server_trust: None,
    }
}

/// A fake invite (43 × A): fixtures never hold a real token.
fn sample_invite() -> String {
    format!("https://play.example.com/{}", "A".repeat(43))
}

fn sample_address() -> ServerAddress {
    ServerAddress {
        host: "play.example.com".into(),
        port: 25566,
    }
}

/// One owner server that is offline, one invited, one followed and already joined.
fn your_servers_page() -> YourServersPage {
    let invite = |c: char| format!("https://play.example.com/{}", c.to_string().repeat(43));
    let card =
        |c: char, name: &str, status: ServerStatus, instance: Option<&str>| PublicServerCard {
            token: c.to_string().repeat(43),
            invite: Some(invite(c)),
            joinable: true,
            address: Some("play.example.com:25566".into()),
            name: name.into(),
            display_name: name.into(),
            icon_version: None,
            game: ServerGame {
                version: Some("1.21.1".into()),
                loader: None,
                loader_version: None,
            },
            modded: false,
            status,
            players: None,
            whitelisted: false,
            pack: None,
            categories: vec![],
            language: "en".into(),
            region: None,
            instance: instance.map(Into::into),
            site: None,
        };
    YourServersPage {
        servers: vec![
            YourServerCard {
                card: card('A', "My world", ServerStatus::Offline, None),
                relation: "owner".into(),
                following: false,
                manage: Some(ManageRef {
                    tenant_id: "t-1".into(),
                    stack: "my-world".into(),
                }),
            },
            YourServerCard {
                card: card('B', "Friends", ServerStatus::Online, None),
                relation: "invited".into(),
                following: true,
                manage: None,
            },
            YourServerCard {
                card: card('C', "Survival", ServerStatus::Sleeping, Some("survival")),
                relation: "followed".into(),
                following: true,
                manage: None,
            },
        ],
        managed: vec![ManagedServer {
            tenant_id: "t-2".into(),
            team_name: "Builders".into(),
            stack: "creative".into(),
            name: "creative".into(),
            state: "asleep".into(),
            address: Some("play.example.com:25580".into()),
            free: false,
        }],
    }
}

/// Signed in with a modpack server that is starting and was warned about its deletion, and
/// allowed to create one without a server.
fn free_server_pages() -> Vec<FreeServerPage> {
    let limits = FreeLimits {
        max_players: 10,
        memory_mb: MemoryLimits {
            vanilla: 2048,
            modded: 6144,
        },
        disk_bytes: 10_737_418_240,
        sleep_minutes: 15,
        unused_days: 30,
        warning_days: 7,
        creates_per_week: 3,
        pack: Some(PackLimits {
            max_bytes: 64 << 20,
        }),
        settings: Some(FreeSettingsLimits {
            game_modes: ["survival", "creative", "adventure", "hardcore"]
                .map(String::from)
                .to_vec(),
            difficulties: ["peaceful", "easy", "normal", "hard"]
                .map(String::from)
                .to_vec(),
            seed_max_bytes: 64,
            motd_max_bytes: 64,
        }),
    };
    let card = PublicServerCard {
        token: "F".repeat(43),
        invite: Some(format!("https://play.example.com/{}", "F".repeat(43))),
        joinable: true,
        address: Some("play.example.com:25570".into()),
        name: "Steve".into(),
        display_name: "Steve".into(),
        icon_version: None,
        game: ServerGame {
            version: Some("1.20.1".into()),
            loader: Some("fabric".into()),
            loader_version: None,
        },
        modded: true,
        status: ServerStatus::Starting,
        players: Some(ServerPlayers {
            online: 0,
            max: Some(10),
        }),
        whitelisted: false,
        pack: None,
        categories: vec![],
        language: "".into(),
        region: None,
        instance: Some("steve".into()),
        site: None,
    };
    vec![
        FreeServerPage {
            limits: limits.clone(),
            create: CreateAllowance {
                allowed: false,
                reason: Some("free_server_exists".into()),
                retry_after: None,
            },
            server: Some(FreeServerCard {
                card,
                kind: "modrinth".into(),
                memory_mb: 6144,
                max_players: 10,
                free_status: "starting".into(),
                deletion: Some(Deletion {
                    deletes_at: "2026-11-16T00:00:00Z".into(),
                    warned: true,
                }),
                disk: Disk {
                    used_bytes: 1_073_741_824,
                    limit_bytes: 10_737_418_240,
                    checked_at: Some("2026-10-17T12:00:00Z".into()),
                    over: false,
                },
                invite_url: Some(format!("https://play.example.com/{}", "F".repeat(43))),
                join_url: Some(format!(
                    "perland://join?invite=https%3A%2F%2Fplay.example.com%2F{}",
                    "F".repeat(43)
                )),
                manage: Some(ManageRef {
                    tenant_id: "t-f".into(),
                    stack: "Steve".into(),
                }),
            }),
        },
        // An older Engine: no pack uploads, no settings.
        FreeServerPage {
            limits: FreeLimits {
                pack: None,
                settings: None,
                ..limits
            },
            create: CreateAllowance {
                allowed: true,
                reason: None,
                retry_after: None,
            },
            server: None,
        },
    ]
}

fn public_server_page() -> PublicServerPage {
    let invite = |c: char| format!("https://play.example.com/{}", c.to_string().repeat(43));
    PublicServerPage {
        servers: vec![
            PublicServerCard {
                token: "A".repeat(43),
                invite: Some(invite('A')),
                joinable: true,
                address: Some("survival.perland.world".into()),
                name: "Survival".into(),
                display_name: "Survival con los panas".into(),
                icon_version: Some("1a2b3c4d5e6f7a8b".into()),
                game: ServerGame {
                    version: Some("1.20.1".into()),
                    loader: Some("fabric".into()),
                    loader_version: Some("0.16.14".into()),
                },
                modded: true,
                status: ServerStatus::Online,
                players: Some(ServerPlayers {
                    online: 7,
                    max: Some(20),
                }),
                whitelisted: false,
                pack: Some(ServerPack {
                    name: "Survival Pack".into(),
                    version: Some("1.0.4".into()),
                    mod_count: 142,
                    state: "ready".into(),
                }),
                categories: vec!["survival".into(), "modded".into()],
                language: "en".into(),
                region: Some("eu".into()),
                instance: Some("survival".into()),
                site: Some(CardSite { launcher: true }),
            },
            PublicServerCard {
                token: "B".repeat(43),
                invite: Some(invite('B')),
                joinable: true,
                address: Some("play.example.com:25567".into()),
                name: "Creative".into(),
                display_name: "Creative".into(),
                icon_version: None,
                game: ServerGame {
                    version: Some("1.21.1".into()),
                    loader: None,
                    loader_version: None,
                },
                modded: false,
                status: ServerStatus::Sleeping,
                players: None,
                whitelisted: true,
                pack: None,
                categories: vec!["creative".into()],
                language: "es".into(),
                region: None,
                instance: None,
                site: None,
            },
            PublicServerCard {
                token: "C".repeat(43),
                invite: Some(invite('C')),
                joinable: false,
                address: Some("play.example.com:25568".into()),
                name: "Tech".into(),
                display_name: "Tech".into(),
                icon_version: Some("9f8e7d6c5b4a3921".into()),
                game: ServerGame {
                    version: Some("1.20.1".into()),
                    loader: Some("fabric".into()),
                    loader_version: None,
                },
                modded: true,
                status: ServerStatus::Starting,
                players: Some(ServerPlayers {
                    online: 0,
                    max: None,
                }),
                whitelisted: false,
                pack: None,
                categories: vec![],
                language: "en".into(),
                region: None,
                instance: None,
                site: None,
            },
        ],
        total: 3,
        facets: Facets {
            categories: vec!["creative".into(), "survival".into()],
            languages: vec!["en".into(), "es".into()],
            minecraft_versions: vec!["1.21.1".into(), "1.20.1".into()],
            regions: vec!["eu".into()],
        },
    }
}

fn server_news() -> ServerNews {
    let names = |count: u32, names: &[&str]| NameListView {
        count,
        names: names.iter().map(|n| n.to_string()).collect(),
    };
    let post = |id: &str, kind: &str, title: &str, created_at: &str| NewsPostView {
        id: id.into(),
        kind: kind.into(),
        title: title.into(),
        body: "A line\nAnother line".into(),
        starts_at: None,
        ends_at: None,
        image_version: None,
        modpack: None,
        created_at: created_at.into(),
    };
    let mut event = post(
        "3f2b8c1e-5d4a-4e6b-9c7d-1a2b3c4d5e6f",
        "event",
        "Build battle",
        "2026-10-16T10:00:00Z",
    );
    event.starts_at = Some("2026-10-18T18:00:00Z".into());
    event.ends_at = Some("2026-10-18T20:00:00Z".into());
    let mut update = post(
        "7c1d9e2a-8b3f-4a5c-b6d7-2e3f4a5b6c7d",
        "update",
        "New spawn",
        "2026-10-15T09:30:00Z",
    );
    update.image_version = Some("v3".into());
    let mut pack = post(
        "9a8b7c6d-5e4f-4321-8765-4c3b2a1f0e9d",
        "modpack",
        "Modpack 1.0.4",
        "2026-10-14T12:00:00Z",
    );
    pack.modpack = Some(NewsChangesView {
        added: names(3, &["Sodium", "Iris", "Lithium"]),
        removed: names(1, &["Zoomify"]),
        updated: names(0, &[]),
    });
    let bare_pack = post(
        "1b2c3d4e-5f60-4718-8293-a4b5c6d7e8f9",
        "modpack",
        "Modpack 1.0.3",
        "2026-10-13T12:00:00Z",
    );
    ServerNews {
        posts: vec![event, update, pack, bare_pack],
        next_before: Some("41".into()),
        seen: Some("2026-10-15T00:00:00Z".into()),
    }
}

fn server_instance() -> Instance {
    Instance {
        id: "survival".into(),
        name: "Survival".into(),
        source: SourceRef::Perland {
            invite: sample_invite(),
            engine: "https://api.example.com/".into(),
        },
        game: GameSpec {
            minecraft: "1.20.1".into(),
            loader: Some(LoaderSpec {
                kind: LoaderKind::Fabric,
                version: "0.16.14".into(),
            }),
        },
        update_policy: UpdatePolicy::Auto,
        optional_choices: BTreeMap::new(),
        java: JavaSettings {
            path: None,
            memory_mb: 4096,
            args: String::new(),
        },
        window: GameWindow::Fullscreen,
        server: Some(ServerLink {
            address: Some(sample_address()),
            name: "survival".into(),
            accent: Some("violet".into()),
            whitelisted: false,
            last_status: Some(ServerStatus::Online),
            last_seen: Some(1_791_720_000),
            gone: false,
            join: None,
        }),
        art_seed: None,
        art: ArtMode::Auto,
        icon: None,
        banner_focus: None,
        banner_zoom: None,
        banner_edges: None,
        banner_aspect: None,
        update_hold: Some(UpdateHold {
            since: 1_791_720_000,
            version: "1.0.3".into(),
        }),
        server_trust: Some(ServerTrust {
            server: "address:play.example.com:25566".into(),
            at: 1_791_720_000,
        }),
    }
}

/// A point after an update and a Browse install, one after going back on a server instance,
/// one after a removal, and none.
fn restore_points() -> Vec<Option<RestorePointDto>> {
    vec![
        Some(RestorePointDto {
            kind: PointKind::BeforeChange,
            created_at: 1_791_720_000,
            changes: vec![
                Change::PackUpdate {
                    from: "1.0.3".into(),
                    to: "1.0.4".into(),
                },
                Change::Installed {
                    name: "Sodium".into(),
                },
            ],
            size_bytes: 524_288,
            server: None,
        }),
        Some(RestorePointDto {
            kind: PointKind::BeforeGoingBack,
            created_at: 1_791_723_600,
            changes: vec![],
            size_bytes: 18_874_368,
            server: Some("Survival".into()),
        }),
        Some(RestorePointDto {
            kind: PointKind::BeforeChange,
            created_at: 1_791_727_200,
            changes: vec![Change::Removed {
                name: "zoomify-2.11.2.jar".into(),
            }],
            size_bytes: 0,
            server: None,
        }),
        None,
    ]
}

fn sample_error() -> LauncherError {
    LauncherError::loader(
        ErrorCode::MinecraftVersionNotFound,
        "Minecraft 9.9 doesn't exist",
    )
    .with_param("version", "9.9")
    .with_fix("Check the version number")
    .with_detail("manifest has no 9.9")
}

fn sample_hit() -> SearchHit {
    SearchHit {
        project_id: "AANobbMI".into(),
        slug: "sodium".into(),
        title: "Sodium".into(),
        author: "jellysquid3".into(),
        summary: "A modern rendering engine for Minecraft".into(),
        icon_url: Some("https://cdn.modrinth.com/data/AANobbMI/icon.png".into()),
        downloads: 81_000_000,
        follows: 25_000,
        categories: vec!["optimization".into()],
        kind: ContentKind::Mod,
    }
}

fn sample_project() -> ProjectDetail {
    ProjectDetail {
        project_id: "AANobbMI".into(),
        slug: "sodium".into(),
        title: "Sodium".into(),
        author: Some("jellysquid3".into()),
        summary: "A modern rendering engine for Minecraft".into(),
        body: "# Sodium\n\nFaster rendering. <b>bold</b>\n\n![shot](https://cdn.modrinth.com/data/AANobbMI/images/shot.png)".into(),
        icon_url: Some("https://cdn.modrinth.com/data/AANobbMI/icon.png".into()),
        downloads: 81_000_000,
        follows: 25_000,
        categories: vec!["optimization".into()],
        kind: ContentKind::Mod,
        client_side: SideSupport::Required,
        server_side: SideSupport::Unsupported,
        license: Some("Polyform Shield 1.0.0".into()),
        source_url: Some("https://github.com/CaffeineMC/sodium".into()),
        issues_url: Some("https://github.com/CaffeineMC/sodium/issues".into()),
        wiki_url: None,
        gallery: vec![GalleryImage {
            url: "https://cdn.modrinth.com/data/AANobbMI/images/shot.png".into(),
            title: Some("Before and after".into()),
            featured: true,
        }],
    }
}

fn sample_versions() -> Vec<VersionInfo> {
    vec![VersionInfo {
        id: "4OZL6q9h".into(),
        name: "Sodium 0.5.11".into(),
        number: "mc1.20.1-0.5.11".into(),
        version_type: "release".into(),
        game_versions: vec!["1.20.1".into()],
        loaders: vec!["fabric".into(), "quilt".into()],
        date: "2024-07-25T00:00:00Z".into(),
        size: Some(1_234_567),
    }]
}

fn sample_plan_views() -> Vec<InstallPlanView> {
    let items = vec![
        PlanItemView {
            project_id: "AANobbMI".into(),
            title: "Sodium".into(),
            kind: ContentKind::Mod,
            version_number: "mc1.20.1-0.5.11".into(),
            file_name: "sodium-fabric-0.5.11+mc1.20.1.jar".into(),
            size: 1_234_567,
            reason: ItemReason::Requested,
        },
        PlanItemView {
            project_id: "P7dR8mSH".into(),
            title: "Fabric API".into(),
            kind: ContentKind::Mod,
            version_number: "0.92.2+1.20.1".into(),
            file_name: "fabric-api-0.92.2+1.20.1.jar".into(),
            size: 2_000_000,
            reason: ItemReason::Dependency {
                of: "Sodium".into(),
            },
        },
    ];
    vec![
        InstallPlanView {
            plan_id: "plan-1".into(),
            target: PlanTargetView::Instance {
                id: "asalith-fields".into(),
                name: "Asalith Fields".into(),
                minecraft: "1.20.1".into(),
                loader: Some(LoaderKind::Fabric),
            },
            items: items.clone(),
            skipped: vec![PlanSkip {
                project_id: "mOgUt4GM".into(),
                title: "Mod Menu".into(),
                reason: SkipReason::InPack,
            }],
            total_size: 3_234_567,
        },
        InstallPlanView {
            plan_id: "plan-2".into(),
            target: PlanTargetView::New {
                name: "Complementary Shaders".into(),
                minecraft: "1.21.1".into(),
                loader: Some(LoaderKind::Fabric),
            },
            items: vec![PlanItemView {
                reason: ItemReason::ShaderMod,
                ..items[1].clone()
            }],
            skipped: vec![],
            total_size: 2_000_000,
        },
    ]
}

#[test]
fn contract_fixtures_are_current() {
    check(
        "skin_entries",
        vec![
            launcher_core::skins_library::SkinEntry {
                id: "skin-0a1b2c3d4e5f".into(),
                name: "Beach day".into(),
                model: launcher_core::skins_library::SkinModel::Slim,
                updated: 1_762_500_000,
                worn_by: None,
                owner: Some("5627dd98-e6be-3c21-b8a8-e92344183641".into()),
                seeded: false,
                look: None,
            },
            launcher_core::skins_library::SkinEntry {
                id: "skin-ffeeddccbbaa".into(),
                name: "Miner".into(),
                model: launcher_core::skins_library::SkinModel::Classic,
                updated: 1_762_400_000,
                worn_by: None,
                owner: Some("5627dd98-e6be-3c21-b8a8-e92344183641".into()),
                seeded: false,
                look: None,
            },
        ],
    );
    check(
        "skin_entry_look",
        vec![launcher_core::skins_library::SkinEntry {
            id: "skin-123456abcdef".into(),
            name: "Street look".into(),
            model: launcher_core::skins_library::SkinModel::Classic,
            updated: 1_762_450_000,
            worn_by: None,
            owner: Some("5627dd98-e6be-3c21-b8a8-e92344183641".into()),
            seeded: false,
            look: Some(launcher_core::skins_library::SkinLook {
                pieces: vec![
                    launcher_core::skins_library::WornPiece {
                        id: "body-plain".into(),
                        colours: [("skin".to_string(), "#8d5b3e".to_string())].into(),
                    },
                    launcher_core::skins_library::WornPiece {
                        id: "mouth-smile".into(),
                        colours: Default::default(),
                    },
                ],
                painting: true,
            }),
        }],
    );
    check("skin_catalog", skin_catalog_answers());
    check(
        "skin_versions",
        vec![
            launcher_core::skins_library::SkinVersion {
                id: "1762500000123".into(),
                taken: 1_762_500_000,
                reason: launcher_core::skins_library::VersionReason::Restored,
                worn: false,
                current: true,
                model: Some(launcher_core::skins_library::SkinModel::Classic),
            },
            launcher_core::skins_library::SkinVersion {
                id: "1762400000456".into(),
                taken: 1_762_400_000,
                reason: launcher_core::skins_library::VersionReason::Worn,
                worn: true,
                current: false,
                model: Some(launcher_core::skins_library::SkinModel::Slim),
            },
            launcher_core::skins_library::SkinVersion {
                id: "1762300000789".into(),
                taken: 1_762_300_000,
                reason: launcher_core::skins_library::VersionReason::Edited,
                worn: false,
                current: false,
                model: None,
            },
            launcher_core::skins_library::SkinVersion {
                id: "1762200000000".into(),
                taken: 1_762_200_000,
                reason: launcher_core::skins_library::VersionReason::Exported,
                worn: false,
                current: false,
                model: Some(launcher_core::skins_library::SkinModel::Classic),
            },
        ],
    );
    check(
        "current_skin",
        vec![
            Some(launcher_app::skins::CurrentSkin {
                texture: "data:image/png;base64,iVBORw0KGgo=".into(),
                model: launcher_core::skins_library::SkinModel::Classic,
            }),
            None,
        ],
    );
    check(
        "player_skin",
        vec![
            launcher_app::skins::PlayerSkin {
                texture: Some("data:image/png;base64,iVBORw0KGgo=".into()),
                model: launcher_core::skins_library::SkinModel::Slim,
                wardrobe: 3,
            },
            launcher_app::skins::PlayerSkin {
                texture: None,
                model: launcher_core::skins_library::SkinModel::Classic,
                wardrobe: 0,
            },
        ],
    );
    check("instance", fabric_instance());
    check(
        "instance_listing",
        InstanceListing {
            instances: vec![fabric_instance(), vanilla_instance()],
            damaged: vec![DamagedInstance {
                id: "old-pack".into(),
                error: LauncherError::disk(
                    ErrorCode::InstanceDamaged,
                    "The settings file of \"old-pack\" is damaged",
                )
                .with_param("id", "old-pack")
                .with_fix("Restore instance.json from a backup or recreate the instance")
                .with_detail("expected value at line 1 column 1"),
            }],
        },
    );
    check(
        "continue_target",
        vec![
            Some(ContinueTarget {
                kind: ContinueKind::Server,
                name: "Asalith Fields".into(),
            }),
            Some(ContinueTarget {
                kind: ContinueKind::World,
                name: "Mundo de Ana".into(),
            }),
            None,
        ],
    );
    check(
        "playtime",
        vec![
            PlaytimeEntry {
                id: "asalith-fields".into(),
                seconds: 43_200,
                last_played: 1_791_878_400,
            },
            PlaytimeEntry {
                id: "vanilla-1-20-1".into(),
                seconds: 0,
                last_played: 0,
            },
        ],
    );
    check(
        "medals",
        MedalsView {
            saved_to_account: true,
            medals: vec![
                MedalView {
                    id: "time".into(),
                    group: "local".into(),
                    kind: "ladder".into(),
                    unit: "time".into(),
                    tier: 2,
                    rim: 0,
                    value: 43_200,
                    goal: Some(360_000),
                    steps: vec![3_600, 36_000, 360_000, 1_800_000],
                    earned_at: Some("2026-11-07T21:05:00Z".into()),
                },
                MedalView {
                    id: "diamonds".into(),
                    group: "perland".into(),
                    kind: "single".into(),
                    unit: "count".into(),
                    tier: 0,
                    rim: 2,
                    value: 0,
                    goal: None,
                    steps: vec![],
                    earned_at: None,
                },
            ],
        },
    );
    let steve = offline_account("Steve").unwrap();
    let alex = offline_account("Alex_Builds").unwrap();
    check(
        "accounts",
        AccountsFile {
            active: Some(steve.uuid.clone()),
            accounts: vec![steve, alex],
            licensed_signin_seen: false,
        },
    );
    check(
        "account_ready",
        vec![AccountReady { ready: true }, AccountReady { ready: false }],
    );
    check(
        "settings",
        Settings {
            language: Some(Lang::Es),
            rail_expanded: true,
            icon_shape: IconShape::Round,
            theme: Theme::Custom,
            accent: Accent::Pink,
            custom_room: CustomRoom {
                background: "#170f1f".into(),
                buttons: "#c58cff".into(),
            },
            font: UiFont::System,
            transitions: Transitions::Stepped,
            anonymous_data: DataSharing::DontShare,
            server_rooms: false,
            ..Settings::default()
        },
    );
    check(
        "app_info",
        AppInfo {
            version: "0.1.0".into(),
            build: Build::Dev,
            offline_allowed: true,
            system_memory_mb: 16384,
            graphics: launcher_core::graphics::support(
                launcher_core::platform::Os::Windows,
                Some(vec![
                    launcher_core::graphics::Card {
                        name: "Intel(R) UHD Graphics 770".into(),
                        integrated: true,
                    },
                    launcher_core::graphics::Card {
                        name: "NVIDIA GeForce RTX 4060".into(),
                        integrated: false,
                    },
                ]),
            ),
            data_dir: "C:/Users/player/AppData/Roaming/PerlandLauncher".into(),
            panel: true,
        },
    );
    check(
        "mc_versions",
        vec![
            McVersion {
                id: "26.4-snapshot-3".into(),
                kind: McKind::Snapshot,
                release_time: "2026-10-01T09:00:00+00:00".into(),
            },
            McVersion {
                id: "26.3".into(),
                kind: McKind::Release,
                release_time: "2026-09-15T09:00:00+00:00".into(),
            },
            McVersion {
                id: "1.21.1".into(),
                kind: McKind::Release,
                release_time: "2024-08-08T12:00:00+00:00".into(),
            },
            McVersion {
                id: "1.20.1".into(),
                kind: McKind::Release,
                release_time: "2023-06-12T13:25:51+00:00".into(),
            },
            McVersion {
                id: "b1.7.3".into(),
                kind: McKind::OldBeta,
                release_time: "2011-07-07T22:00:00+00:00".into(),
            },
        ],
    );
    check(
        "loader_versions",
        vec![
            LoaderVersion {
                version: "0.19.5".into(),
                stable: true,
            },
            LoaderVersion {
                version: "0.19.4".into(),
                stable: true,
            },
            LoaderVersion {
                version: "0.20.0-beta.1".into(),
                stable: false,
            },
        ],
    );
    check(
        "local_mods",
        vec![
            LocalMod {
                file_name: "fabric-api-0.92.2+1.20.1.jar".into(),
                enabled: true,
                size: 2_310_144,
            },
            LocalMod {
                file_name: "sodium-fabric-0.5.8+mc1.20.1.jar".into(),
                enabled: true,
                size: 1_048_576,
            },
            LocalMod {
                file_name: "zoomify-2.11.2.jar.disabled".into(),
                enabled: false,
                size: 524_288,
            },
        ],
    );
    check(
        "dropped_files",
        vec![
            DroppedFile {
                path: "C:/Users/player/Downloads/sodium-fabric-0.5.8+mc1.20.1.jar".into(),
                name: "sodium-fabric-0.5.8+mc1.20.1.jar".into(),
                kind: DroppedKind::Mod,
            },
            DroppedFile {
                path: "C:/Users/player/Downloads/Faithful 32x.zip".into(),
                name: "Faithful 32x.zip".into(),
                kind: DroppedKind::ResourcePack,
            },
            DroppedFile {
                path: "C:/Users/player/Downloads/BSL v8.zip".into(),
                name: "BSL v8.zip".into(),
                kind: DroppedKind::ShaderPack,
            },
            DroppedFile {
                path: "C:/Users/player/Downloads/Sky Islands 1.0.4.mrpack".into(),
                name: "Sky Islands 1.0.4.mrpack".into(),
                kind: DroppedKind::Modpack,
            },
            DroppedFile {
                path: "C:/Users/player/Downloads/photos.zip".into(),
                name: "photos.zip".into(),
                kind: DroppedKind::UnknownZip,
            },
            DroppedFile {
                path: "C:/Users/player/Downloads/notes.txt".into(),
                name: "notes.txt".into(),
                kind: DroppedKind::Other,
            },
        ],
    );
    check(
        "drop_result",
        DropResult {
            added: vec![
                DropAdded {
                    name: "sodium-fabric-0.5.8+mc1.20.1.jar".into(),
                    kind: DroppedKind::Mod,
                },
                DropAdded {
                    name: "Faithful 32x.zip".into(),
                    kind: DroppedKind::ResourcePack,
                },
            ],
            skipped: [
                (
                    "BSL v8.zip",
                    DroppedKind::ShaderPack,
                    DropSkipReason::NeedsLoader,
                ),
                ("iris.jar", DroppedKind::Mod, DropSkipReason::Exists),
                ("create.jar", DroppedKind::Mod, DropSkipReason::Managed),
                (
                    "Sky Islands 1.0.4.mrpack",
                    DroppedKind::Modpack,
                    DropSkipReason::Modpack,
                ),
                (
                    "photos.zip",
                    DroppedKind::UnknownZip,
                    DropSkipReason::NotAPack,
                ),
                ("notes.txt", DroppedKind::Other, DropSkipReason::NotContent),
            ]
            .into_iter()
            .map(|(name, kind, reason)| DropSkipped {
                name: name.into(),
                kind,
                reason,
            })
            .collect(),
        },
    );
    check(
        "content_files",
        vec![
            ContentFile {
                file_name: "Faithful 32x.zip".into(),
                size: 18_874_368,
                folder: false,
                managed: true,
            },
            ContentFile {
                file_name: "Fresh Animations.zip".into(),
                size: 4_194_304,
                folder: false,
                managed: false,
            },
            ContentFile {
                file_name: "My Pack".into(),
                size: 0,
                folder: true,
                managed: false,
            },
        ],
    );
    check(
        "shader_support",
        vec![
            ShaderSupport {
                wanted: Some(ShaderMod::Iris),
                installed: false,
            },
            ShaderSupport {
                wanted: Some(ShaderMod::Oculus),
                installed: true,
            },
            ShaderSupport {
                wanted: None,
                installed: false,
            },
        ],
    );
    check(
        "events",
        vec![
            AppEvent::Progress {
                instance: Some("asalith-fields".into()),
                task: TaskId::new("install_minecraft").with("version", "1.20.1"),
                done: 1204,
                total: 3575,
                bytes: 312_000_000,
            },
            AppEvent::Progress {
                instance: None,
                task: TaskId::new("download_java").with("version", "17.0.15"),
                done: 0,
                total: 1,
                bytes: 0,
            },
            AppEvent::Log {
                instance: "asalith-fields".into(),
                lines: vec![
                    "[12:00:01] [Render thread/INFO]: Setting user: Steve".into(),
                    "[12:00:02] [Render thread/INFO]: Backend library: LWJGL version 3.3.1".into(),
                ],
            },
            AppEvent::RunState {
                instance: "asalith-fields".into(),
                state: RunStateKind::Queued,
                exit: None,
                update: None,
            },
            AppEvent::RunState {
                instance: "asalith-fields".into(),
                state: RunStateKind::Idle,
                exit: Some(ExitInfo {
                    code: Some(1),
                    cause: Some(
                        Crash {
                            cause: CrashCause::ModsClash {
                                module: ModRef {
                                    id: "sodium".into(),
                                    name: Some("Sodium".into()),
                                    file: Some("sodium-0.5.8.jar".into()),
                                },
                                other: ModRef {
                                    id: "optifabric".into(),
                                    name: Some("OptiFabric".into()),
                                    file: Some("optifabric-1.13.24.jar".into()),
                                },
                            },
                            detail: "- Mod 'Sodium' (sodium) 0.5.8 is incompatible with any version of mod 'OptiFabric' (optifabric)".into(),
                        }
                        .error(),
                    ),
                    fixes: vec![
                        CrashFix::DisableMod {
                            file: "optifabric-1.13.24.jar".into(),
                            name: "OptiFabric".into(),
                        },
                        CrashFix::DisableMod {
                            file: "sodium-0.5.8.jar".into(),
                            name: "Sodium".into(),
                        },
                        CrashFix::MoreMemory,
                        CrashFix::RecommendedJava,
                        CrashFix::JavaSettings,
                        CrashFix::FindMod {
                            project: "fabric-api".into(),
                        },
                        CrashFix::Repair,
                        CrashFix::UpdateDrivers {
                            vendor: Vendor::Nvidia,
                        },
                    ],
                    ..ExitInfo::default()
                }),
                update: None,
            },
            AppEvent::RunState {
                instance: "asalith-fields".into(),
                state: RunStateKind::Idle,
                exit: Some(ExitInfo {
                    code: Some(1),
                    restore: true,
                    ..ExitInfo::default()
                }),
                update: None,
            },
            AppEvent::RunState {
                instance: "creative-flat".into(),
                state: RunStateKind::Idle,
                exit: Some(ExitInfo {
                    error: Some(sample_error()),
                    ..ExitInfo::default()
                }),
                update: None,
            },
            AppEvent::RunState {
                instance: "creative-flat".into(),
                state: RunStateKind::Idle,
                exit: Some(ExitInfo {
                    cancelled: true,
                    ..ExitInfo::default()
                }),
                update: None,
            },
            AppEvent::RunState {
                instance: "asalith-fields".into(),
                state: RunStateKind::Checking,
                exit: None,
                update: None,
            },
            AppEvent::RunState {
                instance: "asalith-fields".into(),
                state: RunStateKind::Asking,
                exit: None,
                update: Some(sample_update()),
            },
            AppEvent::RunState {
                instance: "asalith-fields".into(),
                state: RunStateKind::Syncing,
                exit: None,
                update: None,
            },
            AppEvent::RunState {
                instance: "asalith-fields".into(),
                state: RunStateKind::Waking,
                exit: None,
                update: None,
            },
            AppEvent::RunState {
                instance: "asalith-fields".into(),
                state: RunStateKind::Idle,
                exit: Some(ExitInfo {
                    code: Some(0),
                    synced: Some(SyncSummary {
                        from_version: Some("1.0.3".into()),
                        to_version: "1.0.4".into(),
                        added: 3,
                        updated: 2,
                        removed: 1,
                        kept_modified: vec!["options.txt".into()],
                        set_aside: vec!["mods/old-zoom.jar".into()],
                    }),
                    ..ExitInfo::default()
                }),
                update: None,
            },
            AppEvent::RunState {
                instance: "asalith-fields".into(),
                state: RunStateKind::Idle,
                exit: Some(ExitInfo {
                    error: Some(
                        LauncherError::pack(
                            ErrorCode::ManualDownloadsNeeded,
                            "1 files have to be downloaded by hand",
                        )
                        .with_param("count", 1)
                        .with_fix("Download them from CurseForge, then try again"),
                    ),
                    manual: vec![sample_manual()],
                    ..ExitInfo::default()
                }),
                update: None,
            },
            AppEvent::RunState {
                instance: "asalith-fields".into(),
                state: RunStateKind::Idle,
                exit: Some(ExitInfo {
                    update_only: true,
                    ..ExitInfo::default()
                }),
                update: None,
            },
            AppEvent::DeepLink,
            AppEvent::MedalsChanged,
            AppEvent::PerlandSignIn {
                phase: PerlandSignInPhase::Waiting,
            },
            AppEvent::PerlandSignIn {
                phase: PerlandSignInPhase::Exchanging,
            },
            AppEvent::MicrosoftSignIn {
                phase: MicrosoftSignInPhase::Waiting,
            },
            AppEvent::MicrosoftSignIn {
                phase: MicrosoftSignInPhase::Window,
            },
            AppEvent::MicrosoftSignIn {
                phase: MicrosoftSignInPhase::Exchanging,
            },
            AppEvent::MicrosoftSignInStep {
                step: launcher_core::msa::MsaStep::Microsoft,
            },
            AppEvent::MicrosoftSignInStep {
                step: launcher_core::msa::MsaStep::Xbox,
            },
            AppEvent::MicrosoftSignInStep {
                step: launcher_core::msa::MsaStep::Xsts,
            },
            AppEvent::MicrosoftSignInStep {
                step: launcher_core::msa::MsaStep::Minecraft,
            },
            AppEvent::MicrosoftSignInStep {
                step: launcher_core::msa::MsaStep::Profile,
            },
            AppEvent::Update {
                state: UpdateState::Ready {
                    version: "0.2.0-beta.2".into(),
                },
            },
            AppEvent::Warning {
                instance: Some("asalith-fields".into()),
                error: LauncherError::disk(
                    ErrorCode::LogWriteStopped,
                    "The game log stopped being saved to disk",
                )
                .with_fix("Check free disk space. The game keeps running."),
            },
            AppEvent::ServerLog {
                tenant_id: "t-1".into(),
                stack: "my-world".into(),
                lines: vec![
                    "[12:00:01] [Server thread/INFO]: Steve joined the game".into(),
                    "[12:00:04] [Server thread/INFO]: <Steve> hello".into(),
                ],
            },
            AppEvent::ServerLogEnded {
                tenant_id: "t-1".into(),
                stack: "my-world".into(),
            },
        ],
    );
    check("error", sample_error());
    check("error_codes", ErrorCode::ALL);
    check(
        "perland_status",
        vec![
            // The Engine answers OAuth discovery: one way in, the Perland page.
            PerlandStatus {
                enabled: true,
                methods: vec!["perland".into()],
                account: None,
            },
            PerlandStatus {
                enabled: true,
                methods: vec!["perland".into()],
                account: Some(PerlandAccount {
                    name: "Steve".into(),
                    display_name: "Steve".into(),
                    email: Some("steve@example.com".into()),
                    discord: true,
                    github: false,
                    new_player: true,
                    minecraft: Some("Steve".into()),
                }),
            },
            PerlandStatus {
                enabled: true,
                methods: vec!["perland".into()],
                account: Some(PerlandAccount {
                    name: "alex@example.com".into(),
                    display_name: "".into(),
                    email: Some("alex@example.com".into()),
                    discord: false,
                    github: false,
                    new_player: false,
                    minecraft: None,
                }),
            },
            PerlandStatus {
                enabled: false,
                methods: vec![],
                account: None,
            },
        ],
    );
    check("email_code_sent", EmailCodeSent { resend_in: 60 });
    check(
        "link_code",
        LinkCodeView {
            code: "ABCD-EFGH".into(),
            expires_in: 600,
        },
    );
    check(
        "perland_stats",
        vec![
            Some(PerlandStats {
                servers: vec![
                    ServerStatsView {
                        token: "A".repeat(43),
                        instance: Some("asalith-fields".into()),
                        name: "Asalith".into(),
                        playtime_seconds: 45_000,
                        advancements: 2,
                        advancement_ids: vec![
                            "create:andesite_alloy".into(),
                            "minecraft:story/mine_stone".into(),
                        ],
                    },
                    ServerStatsView {
                        token: "B".repeat(43),
                        instance: None,
                        name: "Skyblock".into(),
                        playtime_seconds: 0,
                        advancements: 0,
                        advancement_ids: vec![],
                    },
                ],
            }),
            None,
        ],
    );
    check(
        "new_instance",
        NewInstance {
            name: "Asalith Fields".into(),
            minecraft: "1.20.1".into(),
            loader: Some(LoaderSpec {
                kind: LoaderKind::Fabric,
                version: "0.19.5".into(),
            }),
        },
    );
    check(
        "friends_check",
        FriendsCheck {
            name: "Sky Friends".into(),
            mods: 12,
            server_mods: 10,
            required_mb: 2560,
            limit_mb: 6144,
            not_on_modrinth: vec!["own.jar".into()],
            settings: 34,
        },
    );
    check(
        "share_preview",
        SharePreview {
            name: "Sky Friends".into(),
            file_name: "Sky Friends.mrpack".into(),
            counts: vec![
                CategoryCount {
                    category: Category::Mods,
                    files: 12,
                    linked: 10,
                    embedded_bytes: 2_400_000,
                },
                CategoryCount {
                    category: Category::Settings,
                    files: 48,
                    linked: 0,
                    embedded_bytes: 310_000,
                },
                CategoryCount {
                    category: Category::ResourcePacks,
                    files: 2,
                    linked: 1,
                    embedded_bytes: 8_000_000,
                },
                CategoryCount {
                    category: Category::ShaderPacks,
                    files: 1,
                    linked: 1,
                    embedded_bytes: 0,
                },
                CategoryCount {
                    category: Category::Worlds,
                    files: 2,
                    linked: 0,
                    embedded_bytes: 340_000_000,
                },
            ],
        },
    );
    check(
        "share_choice",
        ShareChoice {
            mods: true,
            settings: true,
            resource_packs: true,
            shader_packs: false,
            worlds: false,
        },
    );
    check(
        "import_preview",
        ImportPreview {
            path: PathBuf::from("C:/Users/player/Games/instances/Skyblock Adventures"),
            name: Some("Skyblock Adventures".into()),
            minecraft: Some("1.20.1".into()),
            loader: Some(LoaderSpec {
                kind: LoaderKind::Fabric,
                version: "0.16.14".into(),
            }),
            size_bytes: 1_234_000_000,
            memory_mb: Some(10_240),
            memory_wanted_mb: None,
            java_args: Some("-XX:+UseG1GC -Dfml.readTimeout=180".into()),
            playtime_seconds: Some(45_000),
        },
    );
    check(
        "import_request",
        ImportRequest {
            path: PathBuf::from("C:/Users/player/Games/instances/Skyblock Adventures"),
            name: "Skyblock".into(),
            minecraft: "1.20.1".into(),
            loader: None,
        },
    );
    check(
        "open_targets",
        vec![
            OpenTarget::Instance {
                id: "asalith-fields".into(),
            },
            OpenTarget::Mods {
                id: "asalith-fields".into(),
            },
            OpenTarget::ResourcePacks {
                id: "asalith-fields".into(),
            },
            OpenTarget::ShaderPacks {
                id: "asalith-fields".into(),
            },
            OpenTarget::Data,
            OpenTarget::Logs,
            OpenTarget::Downloads,
        ],
    );
    check(
        "run_snapshots",
        vec![
            RunSnapshot {
                instance: "asalith-fields".into(),
                state: RunStateKind::Running,
                update: None,
            },
            RunSnapshot {
                instance: "sky-islands".into(),
                state: RunStateKind::Asking,
                update: Some(sample_update()),
            },
        ],
    );
    let temurin = JavaFound {
        path: PathBuf::from(
            "C:/Program Files/Eclipse Adoptium/jdk-17.0.12.7-hotspot/bin/javaw.exe",
        ),
        major: 17,
        version: "17.0.12".into(),
        vendor: Some("Eclipse Temurin".into()),
        fit: Some(JavaFit::Matches),
        recommended: true,
    };
    check(
        "java_test",
        vec![
            temurin.clone(),
            JavaFound {
                path: PathBuf::from("/usr/lib/jvm/java-21/bin/java"),
                major: 21,
                version: "21.0.4".into(),
                vendor: None,
                fit: None,
                recommended: false,
            },
        ],
    );
    check(
        "java_overview",
        vec![
            JavaOverview {
                required: Some(17),
                installs: vec![
                    temurin,
                    JavaFound {
                        path: PathBuf::from("C:/Program Files/Zulu/zulu-21/bin/javaw.exe"),
                        major: 21,
                        version: "21.0.4".into(),
                        vendor: Some("Azul Zulu".into()),
                        fit: Some(JavaFit::Newer),
                        recommended: false,
                    },
                    JavaFound {
                        path: PathBuf::from("C:/Program Files/Java/jre1.8.0_421/bin/javaw.exe"),
                        major: 8,
                        version: "1.8.0_421".into(),
                        vendor: Some("Oracle".into()),
                        fit: Some(JavaFit::TooOld),
                        recommended: false,
                    },
                ],
            },
            JavaOverview {
                required: None,
                installs: vec![],
            },
        ],
    );
    check(
        "pack_status",
        vec![
            PackStatus {
                installed_version: Some("1.0.3".into()),
                update: Some(sample_update()),
                check_error: None,
                hold_lifted: false,
            },
            PackStatus {
                installed_version: Some("1.0.3".into()),
                update: None,
                check_error: Some(
                    LauncherError::network(
                        ErrorCode::UpdateCheckFailed,
                        "Couldn't check for updates",
                    )
                    .with_fix("You can still play the version you have"),
                ),
                hold_lifted: true,
            },
        ],
    );
    check(
        "pack_contents",
        PackContents {
            managed: vec![
                PackMod {
                    path: "mods/create.jar".into(),
                    name: "Create".into(),
                    optional: None,
                },
                PackMod {
                    path: "mods/iris.jar".into(),
                    name: "Iris Shaders".into(),
                    optional: Some(OptionalChoice {
                        enabled: false,
                        description: Some("Shaders, for strong computers".into()),
                    }),
                },
            ],
            additions: vec![LocalMod {
                file_name: "zoomify-2.11.2.jar".into(),
                enabled: true,
                size: 524_288,
            }],
        },
    );
    check(
        "manual_progress",
        ManualProgress {
            found: 1,
            total: 2,
            remaining: vec![sample_manual()],
        },
    );
    check(
        "instance_art",
        InstanceArtData {
            icon: Some("data:image/png;base64,iVBORw0KGgo=".into()),
            banner: None,
            pack_banner: false,
            pack_icon: false,
        },
    );
    check(
        "art_choices",
        vec![
            ArtChoice::Generated {
                seed: "dunes".into(),
            },
            ArtChoice::Pack,
            ArtChoice::Upload {
                path: PathBuf::from("C:/Users/player/Pictures/my island.png"),
            },
            ArtChoice::Screenshot {
                name: "2026-10-17_12.34.56.png".into(),
            },
        ],
    );
    check(
        "banner_views",
        vec![
            BannerView {
                focus: None,
                zoom: None,
                edges: None,
                aspect: None,
            },
            BannerView {
                focus: Some(Focus { x: 70, y: 40 }),
                zoom: Some(60),
                edges: Some(BannerEdges::Pixel),
                aspect: Some(1500),
            },
            BannerView {
                focus: Some(Focus { x: 0, y: 100 }),
                zoom: Some(300),
                edges: Some(BannerEdges::Dark),
                aspect: None,
            },
        ],
    );
    check(
        "icon_choices",
        vec![
            IconChoice::Generated,
            IconChoice::Pack,
            IconChoice::Upload {
                path: PathBuf::from("C:/Users/player/Pictures/my icon.png"),
            },
        ],
    );
    check(
        "pack_add_requests",
        vec![
            PackAddRequest::Link {
                url: "https://perlanddev.github.io/asalith-modpack/pack.toml".into(),
            },
            PackAddRequest::File {
                path: PathBuf::from("C:/Users/player/Downloads/Sky Islands 1.0.4.mrpack"),
            },
        ],
    );
    check(
        "search_page",
        SearchPage {
            hits: vec![sample_hit()],
            total: 1,
            offset: 0,
        },
    );
    check("project_detail", sample_project());
    check("versions", sample_versions());
    check("install_plans", sample_plan_views());
    check(
        "install_result",
        InstallResult {
            instance: fabric_instance(),
            added: vec!["sodium-fabric-0.5.11+mc1.20.1.jar".into()],
        },
    );
    check(
        "search_requests",
        vec![SearchRequest {
            query: "sodium".into(),
            kind: ContentKind::Mod,
            instance: Some("asalith-fields".into()),
            minecraft: None,
            loader: None,
            categories: vec!["optimization".into()],
            sort: SortIndex::Relevance,
            offset: 0,
        }],
    );
    check(
        "list_queries",
        vec![
            ListQuery::default(),
            ListQuery {
                sort: ListSort::Newest,
                modded: Some(true),
                minecraft: Some("1.20.1".into()),
                has_room: true,
                category: Some("survival".into()),
                language: Some("es".into()),
                region: Some("sa".into()),
                offset: 50,
            },
        ],
    );
    check(
        "plan_requests",
        vec![
            BrowsePlanRequest {
                project: "sodium".into(),
                version: None,
                target: PlanTargetRequest::Instance {
                    id: "asalith-fields".into(),
                },
            },
            BrowsePlanRequest {
                project: "complementary".into(),
                version: Some("v5".into()),
                target: PlanTargetRequest::New,
            },
        ],
    );
    check("server_instance", server_instance());
    check("restore_points", restore_points());
    check("public_server_page", public_server_page());
    check("your_servers_page", your_servers_page());
    check("free_server_page", free_server_pages());
    check(
        "free_server_settings",
        vec![
            FreeServerSettings {
                game_mode: Some("hardcore".into()),
                difficulty: Some("hard".into()),
                max_players: Some(4),
                pvp: Some(false),
                whitelist: Some(true),
                seed: Some("perla".into()),
                motd: Some("Hola amigos".into()),
                online_mode: None,
            },
            FreeServerSettings {
                pvp: Some(false),
                ..FreeServerSettings::default()
            },
            // A team server's: free servers stay in online mode.
            FreeServerSettings {
                online_mode: Some(false),
                ..FreeServerSettings::default()
            },
            FreeServerSettings::default(),
        ],
    );
    check("server_news", server_news());
    check_store();
    check(
        "trust_prompts",
        vec![
            Some(TrustPrompt {
                name: "Survival con los panas".into(),
                team: Some("Acme".into()),
                pack: Some("Survival Pack".into()),
                mod_count: 42,
                sources: Some(ModSourceCounts {
                    modrinth: 30,
                    curseforge: 8,
                    web: 1,
                    uploaded: 3,
                    other: 0,
                }),
                modrinth_pack: false,
                auto_update: true,
            }),
            Some(TrustPrompt {
                name: "Cobblemon".into(),
                team: None,
                pack: None,
                mod_count: 0,
                sources: None,
                modrinth_pack: true,
                auto_update: false,
            }),
            None,
        ],
    );
    check(
        "join_preview",
        vec![
            JoinPreview {
                host: "play.example.com".into(),
                name: "survival".into(),
                motd: "§6Survival§r
with friends"
                    .into(),
                kind: "stack".into(),
                status: Some(ServerStatus::Online),
                players: Some(ServerPlayers {
                    online: 3,
                    max: Some(20),
                }),
                game: ServerGame {
                    version: Some("1.20.1".into()),
                    loader: Some("fabric".into()),
                    loader_version: Some("0.16.14".into()),
                },
                pack: Some(ServerPack {
                    name: "Survival Pack".into(),
                    version: Some("1.0.4".into()),
                    mod_count: 142,
                    state: "ready".into(),
                }),
                whitelisted: false,
                team: Some(ServerTeam {
                    display_name: "Acme".into(),
                    accent: Some("violet".into()),
                }),
                address: Some(ServerAddress {
                    host: "survival.perland.world".into(),
                    port: 25565,
                }),
                join: Some("survival.perland.world".into()),
                icon: Some("data:image/png;base64,iVBORw0KGgo=".into()),
                existing: None,
            },
            JoinPreview {
                host: "play.example.com".into(),
                name: "creative".into(),
                motd: "Build".into(),
                kind: "stack".into(),
                status: Some(ServerStatus::Sleeping),
                players: None,
                game: ServerGame {
                    version: Some("1.21.1".into()),
                    loader: None,
                    loader_version: None,
                },
                pack: None,
                whitelisted: true,
                team: None,
                address: Some(ServerAddress {
                    host: "play.example.com".into(),
                    port: 25570,
                }),
                join: None,
                icon: None,
                existing: Some("creative".into()),
            },
        ],
    );
    check(
        "server_status",
        vec![
            ServerStatusView {
                status: Some(ServerStatus::Online),
                players: Some(ServerPlayers {
                    online: 3,
                    max: Some(20),
                }),
                whitelisted: false,
                pack_state: Some("ready".into()),
                gone: false,
                address: Some(ServerAddress {
                    host: "survival.perland.world".into(),
                    port: 25565,
                }),
                join: Some("survival.perland.world".into()),
            },
            ServerStatusView {
                status: None,
                players: None,
                whitelisted: true,
                pack_state: None,
                gone: true,
                address: Some(sample_address()),
                join: None,
            },
        ],
    );
    check(
        "deep_links",
        vec![
            DeepLink::Pack {
                url: "https://perlanddev.github.io/asalith-modpack/pack.toml".into(),
            },
            DeepLink::Join {
                invite: sample_invite(),
            },
        ],
    );
    check("invite_links", invite_link_cases());
    check_manage();
    check_team_create();
    check(
        "update_states",
        vec![
            UpdateState::Off,
            UpdateState::Idle,
            UpdateState::Checking,
            UpdateState::Downloading { percent: Some(40) },
            UpdateState::Downloading { percent: None },
            UpdateState::Ready {
                version: "0.2.0-beta.2".into(),
            },
            UpdateState::UpToDate,
            UpdateState::Failed {
                error: LauncherError::network(
                    ErrorCode::LauncherUpdateFailed,
                    "Couldn't check for launcher updates",
                )
                .with_fix("You can keep playing. It tries again next time you open the launcher"),
            },
        ],
    );
}

fn manage_settings() -> ManageSettings {
    ManageSettings {
        revision: "rev-7".into(),
        motd: "Welcome to My world".into(),
        motd_read_only: false,
        mode: "survival".into(),
        difficulty: "normal".into(),
        max_players: Some(10),
        pvp: true,
        enable_whitelist: false,
        version: "1.21.1".into(),
        version_locked: false,
        pending_restart: false,
    }
}

/// Manage: the servers, one detail per state word, the diagnosis, players, settings, a save,
/// a change's results and a console reply.
fn check_manage() {
    check(
        "managed_servers",
        vec![
            ManagedServer {
                tenant_id: "t-f".into(),
                team_name: "Perland".into(),
                stack: "Steve".into(),
                name: "Steve".into(),
                state: "running".into(),
                address: Some("play.example.com:25570".into()),
                free: true,
            },
            ManagedServer {
                tenant_id: "t-2".into(),
                team_name: "Builders".into(),
                stack: "creative".into(),
                name: "creative".into(),
                state: "stopped".into(),
                address: None,
                free: false,
            },
        ],
    );
    let detail = |state: &str| {
        let running = state == "running";
        ManageDetail {
            tenant_id: "t-1".into(),
            stack: "my-world".into(),
            state: state.into(),
            address: Some("my-world.perland.world".into()),
            online: running.then_some(2),
            max: running.then_some(10),
            players: if running {
                vec!["Steve".into(), "Alex".into()]
            } else {
                vec![]
            },
            pending_restart: running,
            version: "1.21.1".into(),
            stops_at: running.then(|| "2026-10-21T12:15:00Z".into()),
        }
    };
    check(
        "manage_detail",
        [
            "running", "asleep", "starting", "stopping", "stopped", "unknown",
        ]
        .into_iter()
        .map(detail)
        .collect::<Vec<_>>(),
    );
    check(
        "manage_diagnosis",
        vec![
            ManageDiagnosis {
                failed: true,
                oom_killed: true,
                cause: Some(ManageCause {
                    code: "out_of_memory".into(),
                    known: true,
                    subject: None,
                    params: BTreeMap::new(),
                }),
            },
            ManageDiagnosis {
                failed: true,
                oom_killed: false,
                cause: Some(ManageCause {
                    code: "plugin_load_failed".into(),
                    known: true,
                    subject: Some("EssentialsX".into()),
                    params: BTreeMap::from([("minecraft".into(), "1.21.1".into())]),
                }),
            },
            ManageDiagnosis {
                failed: false,
                oom_killed: false,
                cause: None,
            },
        ],
    );
    check(
        "manage_players",
        ManagePlayers {
            running: true,
            online: vec!["Steve".into()],
            whitelist: vec!["Steve".into(), "Alex".into()],
            admins: vec!["Steve".into()],
            bans: vec![
                ManageBan {
                    name: "Griefer".into(),
                    reason: Some("Broke the spawn".into()),
                },
                ManageBan {
                    name: "Spammer".into(),
                    reason: None,
                },
            ],
            unreadable: false,
        },
    );
    check(
        "manage_change_results",
        vec![
            ManageChangeResult {
                name: "Alex".into(),
                status: "added".into(),
                message: None,
            },
            ManageChangeResult {
                name: "Nobody".into(),
                status: "not_found".into(),
                message: Some("No player has that name".into()),
            },
        ],
    );
    check("manage_settings", manage_settings());
    check(
        "manage_saved",
        ManageSaved {
            settings: ManageSettings {
                revision: "rev-8".into(),
                pending_restart: true,
                ..manage_settings()
            },
            restarted: false,
            pending: true,
        },
    );
    check(
        "manage_console_reply",
        vec![
            ManageConsoleReply {
                ok: true,
                output: "There are 1 of a max of 10 players online: Steve".into(),
            },
            ManageConsoleReply {
                ok: false,
                output: "Unknown command".into(),
            },
        ],
    );
}

/// Create a server on a team: the teams, a team's room, a version list, both requests and the
/// answers (started, and made without room to run).
fn check_team_create() {
    check(
        "creatable_teams",
        vec![CreatableTeam {
            tenant_id: "t-2".into(),
            name: "Builders".into(),
        }],
    );
    check(
        "team_room",
        TeamRoom {
            memory_gb: vec![1, 2, 3, 4, 5, 6],
            default_gb: 4,
            cpu: 1.5,
            servers_left: Some(2),
        },
    );
    check(
        "team_versions",
        vec![
            EngineVersion {
                id: "47.3.0".into(),
                stable: true,
                recommended: true,
            },
            EngineVersion {
                id: "1.21.2-rc1".into(),
                stable: false,
                recommended: false,
            },
        ],
    );
    check(
        "team_create_requests",
        vec![
            TeamCreateRequest {
                tenant_id: "t-2".into(),
                name: "Amigos".into(),
                r#type: "fabric".into(),
                version: "1.20.1".into(),
                loader_version: Some("0.16.14".into()),
                memory_gb: 4,
                settings: Some(FreeServerSettings {
                    game_mode: Some("creative".into()),
                    ..FreeServerSettings::default()
                }),
            },
            TeamCreateRequest {
                tenant_id: "t-2".into(),
                name: "Amigos".into(),
                r#type: "vanilla".into(),
                version: "1.21.1".into(),
                loader_version: None,
                memory_gb: 2,
                settings: None,
            },
        ],
    );
    check(
        "team_instance_requests",
        vec![TeamInstanceRequest {
            tenant_id: "t-2".into(),
            id: "asalith-fields".into(),
            name: "Amigos".into(),
            memory_gb: 6,
            settings: None,
        }],
    );
    check(
        "team_server_created",
        vec![
            TeamServerCreated {
                tenant_id: "t-2".into(),
                stack: "Amigos".into(),
                started: true,
                not_started_reason: None,
                address: Some("play.example.com:25571".into()),
            },
            TeamServerCreated {
                tenant_id: "t-2".into(),
                stack: "Amigos".into(),
                started: false,
                not_started_reason: Some("quota_exceeded".into()),
                address: None,
            },
        ],
    );
}

fn check_store() {
    use launcher_app::dto::{
        AnnouncementView, BuyStarted, DeliveriesView, FaqView, GoalView, LinkOutView, PackageView,
        PurchaseView, ReceiptView, RecentBuyView, RoomPageView, ServerSiteView,
    };
    let package = |id: &str, kind: &str, interval: Option<&str>, days: Option<u32>| PackageView {
        id: id.into(),
        name: "Ember VIP".into(),
        description: "- Fly in the lobby\n- A kit every week".into(),
        category: "rank".into(),
        kind: kind.into(),
        currency: "usd".into(),
        price_minor: 499,
        duration_days: days,
        interval: interval.map(str::to_string),
        image_version: Some("3".into()),
        bedrock: false,
        featured: true,
    };
    let premium = ServerSiteView {
        name: "Emberfall".into(),
        team: "Ember Team".into(),
        room: Some("nether".into()),
        server_colour: Some("#ff7a3d".into()),
        crest_url: Some("data:image/png;base64,iVBORw0KGgo=".into()),
        banner_url: Some("data:image/jpeg;base64,/9j/4A==".into()),
        page: RoomPageView {
            tagline: Some("A volcanic survival server".into()),
            featured_package_id: Some("vip".into()),
            announcements: vec![AnnouncementView {
                text: "Dragon hunt on Saturday".into(),
                tone: "event".into(),
                ends_at: Some("2026-12-05T20:00:00Z".into()),
                is_event: true,
            }],
            goal: Some(GoalView {
                title: "New spawn".into(),
                text: "Help us build it".into(),
                percent: 62.5,
            }),
            supporters: vec!["Ana".into(), "Bo".into()],
            recent: vec![RecentBuyView {
                player_name: "Ana".into(),
                package_name: "Ember VIP".into(),
                at: "2026-11-28T10:00:00Z".into(),
            }],
            discord: Some(LinkOutView {
                label: "Join us".into(),
                url: "https://discord.gg/emberfall".into(),
                host: "discord.gg".into(),
            }),
            faq: vec![FaqView {
                question: "Is it free?".into(),
                answer: "Yes.\n- Ranks are cosmetic".into(),
            }],
            rules: vec!["Be kind".into()],
            while_you_wait: true,
            community_tab: true,
            language: Some("en".into()),
        },
        packages: vec![
            package("vip", "recurring", Some("month"), None),
            package("boost", "fixed", None, Some(30)),
            package("torch", "one_time", None, None),
        ],
        selling: true,
        launcher: true,
    };
    let plain = ServerSiteView {
        name: "Greenhollow".into(),
        team: "Hollow Crew".into(),
        room: None,
        server_colour: None,
        crest_url: None,
        banner_url: None,
        page: RoomPageView {
            tagline: None,
            featured_package_id: None,
            announcements: vec![],
            goal: None,
            supporters: vec![],
            recent: vec![],
            discord: None,
            faq: vec![],
            rules: vec![],
            while_you_wait: true,
            community_tab: false,
            language: None,
        },
        packages: vec![],
        selling: true,
        launcher: false,
    };
    // A site whose theme the launcher doesn't know: the player's room, no colour.
    let unknown_theme = ServerSiteView {
        room: None,
        server_colour: None,
        ..premium.clone()
    };
    check(
        "server_sites",
        vec![Some(premium), Some(unknown_theme), Some(plain), None],
    );
    check(
        "buy_started",
        BuyStarted {
            receipt_key: "k3Jd9sQ2mX7pL1vB0aZ4cw".into(),
        },
    );
    let deliveries = DeliveriesView {
        pending: 1,
        done: 2,
        failed: 0,
    };
    check(
        "receipt_views",
        ["pending", "paid", "failed", "refunded", "unknown"]
            .iter()
            .map(|status| ReceiptView {
                package_name: "Ember VIP".into(),
                player_name: "Steve".into(),
                status: status.to_string(),
                deliveries,
            })
            .collect::<Vec<_>>(),
    );
    check(
        "purchase_views",
        vec![
            PurchaseView {
                id: "8c0b6f1e-0000-4000-8000-000000000001".into(),
                store: "emberfall".into(),
                package_name: "Ember VIP".into(),
                kind: "recurring".into(),
                player_name: "Steve".into(),
                amount_minor: 499,
                refunded_minor: 0,
                currency: "usd".into(),
                status: "paid".into(),
                created_at: "2026-11-20T10:00:00Z".into(),
                paid_at: Some("2026-11-20T10:01:00Z".into()),
                active: true,
                ends_at: None,
                subscription_status: Some("active".into()),
                cancel_at_period_end: false,
                cancelable: true,
                deliveries,
            },
            PurchaseView {
                id: "8c0b6f1e-0000-4000-8000-000000000002".into(),
                store: "".into(),
                package_name: "Torch".into(),
                kind: "one_time".into(),
                player_name: "Steve".into(),
                amount_minor: 99,
                refunded_minor: 99,
                currency: "eur".into(),
                status: "refunded".into(),
                created_at: "2026-11-01T10:00:00Z".into(),
                paid_at: None,
                active: false,
                ends_at: Some("2026-12-01T10:00:00Z".into()),
                subscription_status: None,
                cancel_at_period_end: false,
                cancelable: false,
                deliveries,
            },
        ],
    );
}
