//! Fakes for the app tests: a runner whose preparing and exits the test controls, and a host
//! that records everything it was told.
use std::{
    collections::{BTreeMap, HashMap, VecDeque},
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, AtomicUsize, Ordering},
        Arc, Mutex,
    },
    time::Duration,
};

use launcher_core::{
    accounts::Session,
    browse::{
        compat::{ContentKind, Target},
        identify::Installed,
        images::{Image, ImageKind},
        plan::{
            InstallPlan, ItemReason, NewInstancePlan, PlanItem, PlanRequest, PlanSkip, PlannedFile,
            SkipReason,
        },
        project::{ProjectDetail, VersionInfo},
        search::{SearchPage, SearchQuery},
    },
    download::{hash::sha1_hex, Hashes},
    events::{Event, EventSink, TaskId},
    instances::{GameSpec, Instance, InstanceStore, ServerAddress, SourceRef, UpdatePolicy},
    invite::{
        pack_link_refused, EngineInviteLink, EngineView, InviteAddress, InviteGame, InviteLink,
        InviteMod, InviteModrinth, InviteMods, InvitePack, InvitePlayers, InviteTeam, InviteView,
        ModSource, Url,
    },
    launch::GameExit,
    locks::InstanceLock,
    meta::loaders::LoaderKind,
    msa::{
        minecraft::{McProfile, McToken, SignedIn},
        MsaStep,
    },
    news::NewsPage,
    perland::{
        Apply, BanList, ConsoleReply, CreateAllowance, CreateFreeServer, CreateServer,
        CreatedServer, Diagnosis, DiscordAccount, Discovery, Disk, EmailStarted, EngineVersion,
        FreeLimits, FreeServer, FreeServerSettings, FreeServerState, Handoff, Lifecycle, LinkCode,
        ListKind, MedalEntry, Membership, MemoryLimits, NameList, NameResult, Online, Pkce, Player,
        PlayerConfig, PlayerStats, Purchase, SessionJwt, SettingsDoc, SettingsSaved, SignInMethod,
        StackDetail, StackItem, TeamUsage, TokenAnswer, YourServer,
    },
    public_list::{FetchedPage, ListQuery, PublicServer},
    server_wake::{Knock, Ping, WaitEnd},
    skin_catalog::{CatalogStatus, Manifest},
    skins_library::SkinModel,
    sources::{
        DesiredState, FileMode, FileSource, OptionalFile, PackAbout, PackFile, PackInput, Side,
        UpdateCheck,
    },
    store::{Checkout, PublicStore, Receipt, ReportReason, Secret},
    sync::{
        lockfile::{self, Managed, ManagedFile},
        plan::{ChangedFile, Changes, FileChange, FileFrom},
        Cancel, Ensured, ManualFile, PendingUpdate, SyncOutcome, SyncReport,
    },
    ErrorCode, LauncherError, Result,
};
use tokio::sync::{mpsc, oneshot, watch, Notify, Semaphore};

use crate::{
    app::AppCore,
    browser::Browser,
    dto::{NewInstance, PackUpdate},
    events::{AppEvent, ExitInfo, Host, RunStateKind},
    manage::StackApi,
    msa::MsaApi,
    perland::PlayerApi,
    runner::{BoxFuture, CatalogApi, Kill, Runner, RunningGame},
};

pub(crate) fn exit(code: Option<i32>) -> GameExit {
    GameExit {
        code,
        killed: false,
        tail: vec![],
        crash: None,
    }
}

pub(crate) fn up_to_date() -> Ensured {
    Ensured {
        outcome: SyncOutcome::Done(SyncReport {
            up_to_date: true,
            ..SyncReport::default()
        }),
        warning: None,
    }
}

pub(crate) fn pack_file(path: &str, name: &str, optional: Option<bool>) -> PackFile {
    PackFile {
        path: path.into(),
        name: name.into(),
        source: FileSource::Remote { urls: vec![] },
        hashes: Hashes::sha1("a".repeat(40)),
        size: Some(1),
        side: Side::Both,
        optional: optional.map(|default| OptionalFile {
            default,
            description: Some(format!("Optional {name}")),
        }),
        mode: FileMode::Replace,
        manual: None,
    }
}

pub(crate) fn desired(version: &str, files: Vec<PackFile>) -> DesiredState {
    DesiredState {
        name: "Sky Islands".into(),
        pack_version: version.into(),
        minecraft: "1.20.1".into(),
        loader: None,
        files,
        stamp: format!("stamp-{version}"),
        about: PackAbout::default(),
        archive: None,
    }
}

pub(crate) fn pending(from: &str, to: &str) -> PendingUpdate {
    PendingUpdate {
        source: SourceRef::Packwiz {
            url: "https://example.com/pack.toml".into(),
        },
        desired: desired(to, vec![]),
        changes: Changes {
            from_version: Some(from.into()),
            to_version: to.into(),
            added: vec!["JEI".into()],
            updated: vec![],
            removed: vec!["Zoomify".into()],
        },
        kept: vec![],
        files: vec![ChangedFile {
            name: "JEI".into(),
            path: "mods/jei.jar".into(),
            change: FileChange::Added,
            from: FileFrom::Host("cdn.modrinth.com".into()),
        }],
    }
}

pub(crate) fn manual_file(file_name: &str, body: &[u8]) -> ManualFile {
    ManualFile {
        path: format!("mods/{file_name}"),
        name: file_name.trim_end_matches(".jar").into(),
        file_name: file_name.into(),
        page_url: "https://www.curseforge.com/projects/1".into(),
        hashes: Hashes::sha1(sha1_hex(body)),
    }
}

/// A lockfile that says sync wrote each of `paths`.
pub(crate) fn managed_for(paths: &[&str]) -> Managed {
    Managed {
        version: Managed::VERSION,
        stamp: "stamp-1.0.3".into(),
        pack_version: "1.0.3".into(),
        choices: BTreeMap::new(),
        files: paths
            .iter()
            .map(|p| {
                (
                    p.to_string(),
                    ManagedFile {
                        name: p.to_string(),
                        sha1: "a".repeat(40),
                        size: 1,
                        mode: FileMode::Replace,
                        declared: Hashes::sha1("a".repeat(40)),
                    },
                )
            })
            .collect(),
    }
}

/// A packwiz instance named `name`; `installed` becomes its `pack.json` (as if it had synced).
pub(crate) async fn pack_instance(
    core: &AppCore<FakeRunner, RecordingHost>,
    name: &str,
    installed: Option<&DesiredState>,
) -> Instance {
    let mut instance = core
        .instance_create(NewInstance {
            name: name.into(),
            minecraft: "1.20.1".into(),
            loader: None,
        })
        .await
        .unwrap();
    instance.source = SourceRef::Packwiz {
        url: "https://example.com/pack.toml".into(),
    };
    core.instances.save(&instance).await.unwrap();
    if let Some(d) = installed {
        lockfile::save_pack(&core.instances.perland_dir(&instance.id), d)
            .await
            .unwrap();
    }
    instance
}

/// An invite link with a fake token of 43 × `c`.
/// One `store_checkout` call: (canonical invite, package, name, device token).
pub(crate) type CheckoutCall = (String, String, String, Option<String>);

pub(crate) fn invite(c: char) -> String {
    format!("https://play.example.com/{}", c.to_string().repeat(43))
}

/// A modded server that is online with 3 of 20 players, at play.example.com:25566.
pub(crate) fn server_view(name: &str) -> EngineView {
    EngineView {
        engine: Url::parse("https://api.example.com").unwrap(),
        view: InviteView {
            kind: "stack".into(),
            name: name.into(),
            motd: "§6Survival§r with friends".into(),
            address: InviteAddress {
                host: Some("play.example.com".into()),
                port: 25566,
                display: Some("play.example.com:25566".into()),
                join: None,
            },
            game: InviteGame {
                kind: "fabric".into(),
                version: Some("1.20.1".into()),
                loader: Some("fabric".into()),
                loader_version: Some("0.16.14".into()),
            },
            status: "online".into(),
            players: Some(InvitePlayers {
                online: 3,
                max: Some(20),
            }),
            pack: Some(InvitePack {
                name: "Survival Pack".into(),
                version: Some("1.0.4".into()),
                minecraft: "1.20.1".into(),
                loader: Some("fabric".into()),
                loader_version: Some("0.16.14".into()),
                mod_count: 2,
                state: "ready".into(),
                zip_state: Some("ready".into()),
                commit: Some("c1".into()),
                stamp: None,
            }),
            team: InviteTeam {
                display_name: "Acme".into(),
                accent: "violet".into(),
            },
            ..InviteView::default()
        },
    }
}

/// What `invite_view` answers for `invite` from now on.
/// The mods `invite`'s server lists: `(name, source)`, all on both sides.
pub(crate) fn serve_mods(runner: &FakeRunner, invite: &str, list: &[(&str, ModSource)]) {
    let key = InviteLink::parse(invite).unwrap().canonical();
    let mods = InviteMods {
        commit: "c".into(),
        mods: list
            .iter()
            .map(|(name, source)| InviteMod {
                name: (*name).into(),
                side: "both".into(),
                folder: "mods".into(),
                source: *source,
            })
            .collect(),
    };
    runner.mods.lock().unwrap().insert(key, Ok(mods));
}

pub(crate) fn serve(runner: &FakeRunner, invite: &str, view: Result<EngineView>) {
    let key = InviteLink::parse(invite).unwrap().canonical();
    runner.views.lock().unwrap().insert(key, view);
}

#[derive(Default)]
pub(crate) struct RecordingHost {
    pub events: Mutex<Vec<AppEvent>>,
    pub minimized: AtomicUsize,
    pub restored: AtomicUsize,
    /// One-shot: the next final `idle` is held back this long before it is recorded, to widen
    /// the window between a run leaving the map and its final state being reported.
    pub idle_delay: Mutex<Option<Duration>>,
    /// Called with every event as it is emitted (before it is recorded).
    pub on_emit: Mutex<Option<EmitHook>>,
    /// Every URL the app asked the browser to open.
    pub opened: Mutex<Vec<String>>,
    /// Every sign-in window the app opened: its URL, title and `done` test.
    pub windows: Mutex<Vec<OpenedWindow>>,
    /// The answer of the sign-in window open now (see `land_window`).
    window_answer: Mutex<Option<oneshot::Sender<Option<String>>>>,
    /// How many sign-in windows the app dropped before they answered (which closes them).
    pub windows_closed: Arc<AtomicUsize>,
}

/// Counts a sign-in window dropped before it answered.
struct WindowGuard {
    closed: Arc<AtomicUsize>,
    answered: bool,
}

impl Drop for WindowGuard {
    fn drop(&mut self) {
        if !self.answered {
            self.closed.fetch_add(1, Ordering::SeqCst);
        }
    }
}

/// A sign-in window `RecordingHost` was asked to open.
#[derive(Clone)]
pub(crate) struct OpenedWindow {
    pub url: String,
    pub title: &'static str,
    pub done: fn(&str) -> bool,
}

pub(crate) type EmitHook = Arc<dyn Fn(&AppEvent) + Send + Sync>;

impl RecordingHost {
    pub fn new() -> Arc<Self> {
        Arc::new(Self::default())
    }

    pub fn states(&self, id: &str) -> Vec<RunStateKind> {
        self.events
            .lock()
            .unwrap()
            .iter()
            .filter_map(|e| match e {
                AppEvent::RunState {
                    instance, state, ..
                } if instance == id => Some(*state),
                _ => None,
            })
            .collect()
    }

    pub fn last_exit(&self, id: &str) -> Option<ExitInfo> {
        self.events
            .lock()
            .unwrap()
            .iter()
            .rev()
            .find_map(|e| match e {
                AppEvent::RunState {
                    instance,
                    exit: Some(exit),
                    ..
                } if instance == id => Some(exit.clone()),
                _ => None,
            })
    }

    pub fn log_lines(&self, id: &str) -> Vec<String> {
        self.events
            .lock()
            .unwrap()
            .iter()
            .filter_map(|e| match e {
                AppEvent::Log { instance, lines } if instance == id => Some(lines.clone()),
                _ => None,
            })
            .flatten()
            .collect()
    }

    pub fn progress_count(&self, id: &str) -> usize {
        self.events
            .lock()
            .unwrap()
            .iter()
            .filter(|e| matches!(e, AppEvent::Progress { instance: Some(i), .. } if i == id))
            .count()
    }

    pub fn warnings(&self) -> Vec<ErrorCode> {
        self.events
            .lock()
            .unwrap()
            .iter()
            .filter_map(|e| match e {
                AppEvent::Warning { error, .. } => Some(error.code),
                _ => None,
            })
            .collect()
    }

    pub fn last_update(&self, id: &str) -> Option<PackUpdate> {
        self.events
            .lock()
            .unwrap()
            .iter()
            .rev()
            .find_map(|e| match e {
                AppEvent::RunState {
                    instance,
                    update: Some(update),
                    ..
                } if instance == id => Some(update.clone()),
                _ => None,
            })
    }

    /// Wait until `id` has reported `state` at least `n` times (panics after 5 s).
    pub async fn wait_for_nth(&self, id: &str, state: RunStateKind, n: usize) {
        let deadline = tokio::time::Instant::now() + Duration::from_secs(5);
        while self.states(id).iter().filter(|s| **s == state).count() < n {
            assert!(
                tokio::time::Instant::now() < deadline,
                "{id} never reached {state:?} {n} times; saw {:?}",
                self.states(id)
            );
            tokio::time::sleep(Duration::from_millis(2)).await;
        }
    }

    /// Wait until the app has opened `n` URLs, and return them (panics after 5 s).
    /// Wait until `n` sign-in windows were opened (panics after 5 s).
    pub async fn wait_for_windows(&self, n: usize) -> Vec<OpenedWindow> {
        let deadline = tokio::time::Instant::now() + Duration::from_secs(5);
        loop {
            let windows = self.windows.lock().unwrap().clone();
            if windows.len() >= n {
                return windows;
            }
            assert!(
                tokio::time::Instant::now() < deadline,
                "only {} sign-in windows were opened",
                windows.len()
            );
            tokio::time::sleep(Duration::from_millis(2)).await;
        }
    }

    /// Plays the sign-in window open now: it navigated to `url` (one its `done` accepted), or
    /// the player closed it (`None`).
    pub fn land_window(&self, url: Option<&str>) {
        let answer = self
            .window_answer
            .lock()
            .unwrap()
            .take()
            .expect("a sign-in window is open");
        let _ = answer.send(url.map(str::to_string));
    }

    pub async fn wait_for_opened(&self, n: usize) -> Vec<String> {
        let deadline = tokio::time::Instant::now() + Duration::from_secs(5);
        loop {
            let opened = self.opened.lock().unwrap().clone();
            if opened.len() >= n {
                return opened;
            }
            assert!(
                tokio::time::Instant::now() < deadline,
                "only {} URLs were opened",
                opened.len()
            );
            tokio::time::sleep(Duration::from_millis(2)).await;
        }
    }

    /// Wait until `id` has reported `state` (panics after 5 s).
    pub async fn wait_for(&self, id: &str, state: RunStateKind) {
        let deadline = tokio::time::Instant::now() + Duration::from_secs(5);
        while !self.states(id).contains(&state) {
            assert!(
                tokio::time::Instant::now() < deadline,
                "{id} never reached {state:?}; saw {:?}",
                self.states(id)
            );
            tokio::time::sleep(Duration::from_millis(2)).await;
        }
    }
}

impl Host for RecordingHost {
    fn emit(&self, event: AppEvent) {
        if matches!(
            event,
            AppEvent::RunState {
                state: RunStateKind::Idle,
                exit: Some(_),
                ..
            }
        ) {
            let delay = self.idle_delay.lock().unwrap().take();
            if let Some(delay) = delay {
                std::thread::sleep(delay);
            }
        }
        let hook = self.on_emit.lock().unwrap().clone();
        if let Some(hook) = hook {
            hook(&event);
        }
        self.events.lock().unwrap().push(event);
    }
    fn minimize(&self) {
        self.minimized.fetch_add(1, Ordering::SeqCst);
    }
    fn restore(&self) {
        self.restored.fetch_add(1, Ordering::SeqCst);
    }
    fn open_url(&self, url: &str) {
        self.opened.lock().unwrap().push(url.to_string());
    }
    fn open_sign_in_window(
        &self,
        window: crate::events::SignInWindow,
    ) -> BoxFuture<Option<String>> {
        let (answer, answered) = oneshot::channel();
        // As the real window: a new one replaces the one before, which answers `None`.
        if let Some(old) = self.window_answer.lock().unwrap().replace(answer) {
            let _ = old.send(None);
        }
        self.windows.lock().unwrap().push(OpenedWindow {
            url: window.url.to_string(),
            title: window.title,
            done: window.done,
        });
        let closed = WindowGuard {
            closed: self.windows_closed.clone(),
            answered: false,
        };
        Box::pin(async move {
            let mut closed = closed;
            let landed = answered.await.ok().flatten();
            closed.answered = true;
            landed
        })
    }
}

type ExitSlot = Arc<Mutex<Option<oneshot::Sender<GameExit>>>>;

/// `prepare` emits `progress_steps + 1` progress events, then waits for one gate permit.
/// `start` emits `start_lines` as log output; the game runs until `finish` or a kill.
/// The pack methods record what they were asked and answer from what the test scripted.
pub(crate) struct FakeRunner {
    gate: Arc<Semaphore>,
    pub prepare_error: Mutex<Option<LauncherError>>,
    pub progress_steps: Mutex<u64>,
    pub start_lines: Mutex<Vec<String>>,
    exits: Mutex<HashMap<String, ExitSlot>>,
    /// Where `add_pack` creates instances (`tests::core` sets it).
    pub instances_dir: Mutex<Option<PathBuf>>,
    pub added: Mutex<Vec<PackInput>>,
    /// The update `find_update` reports per instance id (none: up to date).
    pub updates: Mutex<HashMap<String, Result<Option<PendingUpdate>>>>,
    pub checks: AtomicUsize,
    /// What successive `sync` calls return (empty: up to date).
    pub sync_results: Mutex<VecDeque<Result<Ensured>>>,
    /// Each `sync` call: (instance id, version it was told to accept).
    pub syncs: Mutex<Vec<(String, Option<String>)>>,
    /// While set, `sync` waits for a permit from `open_sync_gate` (or a cancel).
    pub hold_sync: AtomicBool,
    sync_gate: Arc<Semaphore>,
    /// One-shot: the game spec the next `sync` writes into the instance, as a pack that
    /// changed its Minecraft version would.
    pub sync_game: Mutex<Option<GameSpec>>,
    pub imported: Mutex<Vec<ManualFile>>,
    /// The game spec of each instance `prepare` was called for.
    pub prepared: Mutex<Vec<GameSpec>>,
    pub browser: Arc<FakeBrowser>,
    /// What `invite_view` answers, by canonical invite (missing: `invite_gone`).
    pub views: Mutex<HashMap<String, Result<EngineView>>>,
    pub view_reads: AtomicUsize,
    /// The Engine each `invite_view` call was seeded with.
    pub engine_hints: Mutex<Vec<Option<String>>>,
    /// The `repair` flag of every prepare, in order.
    pub repairs: Mutex<Vec<bool>>,
    /// What `invite_icon` answers.
    pub icon: Mutex<Option<Vec<u8>>>,
    /// What `invite_mods` answers, by canonical invite (none: the Engine has no list, 404).
    pub mods: Mutex<HashMap<String, Result<launcher_core::invite::InviteMods>>>,
    pub mods_reads: AtomicUsize,
    /// What `skin_texture` answers (none: no skin of its own).
    pub skin: Mutex<Option<Result<Option<Vec<u8>>>>>,
    /// The profiles `skin_texture` was asked for.
    pub skin_asks: Mutex<Vec<String>>,
    /// The skin catalog.
    pub catalog: Arc<FakeCatalog>,
    /// What `public_page` answers (none: `server_list_closed`).
    pub public_page: Mutex<Option<Result<FetchedPage>>>,
    /// The queries `public_page` was asked.
    pub public_queries: Mutex<Vec<ListQuery>>,
    /// Whether `public_invite` and `engine_invite` find a link (they build
    /// `play.example.com/<token>`); `engine_invite` otherwise answers `invite_pack_link`.
    pub public_invites: Mutex<bool>,
    /// What `news_page` answers (none: no news here).
    pub news_page: Mutex<Option<Result<Option<NewsPage>>>>,
    /// Each (canonical invite, limit, before) `news_page` was asked.
    pub news_calls: Mutex<Vec<(String, u8, Option<String>)>>,
    /// What `news_image` answers.
    pub news_image: Mutex<Option<Vec<u8>>>,
    /// Each (canonical invite, post id, image version) `news_image` was asked.
    pub news_image_calls: Mutex<Vec<(String, String, String)>>,
    /// What `public_store` answers, by canonical invite (missing: no store).
    pub stores: Mutex<HashMap<String, Result<Option<PublicStore>>>>,
    /// What `store_image` answers, and each image id it was asked.
    pub store_image: Mutex<Option<Vec<u8>>>,
    pub store_image_calls: Mutex<Vec<String>>,
    /// What `package_image` answers, and each package id it was asked.
    pub package_image: Mutex<Option<Vec<u8>>>,
    pub package_image_calls: Mutex<Vec<String>>,
    /// What `store_checkout` answers (default: `store_not_selling`).
    pub checkout: Mutex<Option<Result<Checkout>>>,
    /// Each (canonical invite, package, name, device token) `store_checkout` was asked.
    pub checkouts: Mutex<Vec<CheckoutCall>>,
    /// What `store_receipt` answers (default: a pending receipt), and each receipt token asked.
    pub receipt: Mutex<Option<Result<Receipt>>>,
    pub receipt_calls: Mutex<Vec<(String, String)>>,
    /// Each (canonical invite, reason, note) `store_report` sent.
    pub reports: Mutex<Vec<(String, ReportReason, String)>>,
    /// The server each `start` was told to join.
    pub started_joins: Mutex<Vec<Option<ServerAddress>>>,
    pub started_worlds: Mutex<Vec<Option<String>>>,
    /// What `check_update` reports per instance id (none: up to date).
    pub update_checks: Mutex<HashMap<String, UpdateCheck>>,
    /// What `server_ping` answers (default: nobody), and each address it was asked.
    pub ping_answer: Mutex<Ping>,
    pub pings: Mutex<Vec<ServerAddress>>,
    /// What `server_knock` answers (default: woken), and each (address, name) it was asked.
    pub knock_answer: Mutex<Result<Knock>>,
    pub knocks: Mutex<Vec<(ServerAddress, String)>>,
    /// Signalled by each `server_knock` call.
    pub knocked: Notify,
    /// While set, `server_knock` never returns.
    pub hold_knock: AtomicBool,
    /// What `server_wait` answers (default: up), and each address it waited on.
    pub wait_answer: Mutex<WaitEnd>,
    pub waits: Mutex<Vec<ServerAddress>>,
    /// While set, `server_wait` waits for a permit from `open_wait_gate` (or a cancel).
    pub hold_wait: AtomicBool,
    wait_gate: Arc<Semaphore>,
    /// Signalled once a held `server_wait` is parked.
    pub waiting: Arc<Notify>,
    pub player: Arc<FakePlayer>,
    pub stack: Arc<FakeStack>,
    pub msa: Arc<FakeMsa>,
    /// The session each `start` was given.
    pub started_sessions: Mutex<Vec<Session>>,
}

impl FakeRunner {
    pub fn new() -> Arc<Self> {
        Arc::new(Self {
            gate: Arc::new(Semaphore::new(0)),
            prepare_error: Mutex::new(None),
            progress_steps: Mutex::new(0),
            start_lines: Mutex::new(Vec::new()),
            exits: Mutex::new(HashMap::new()),
            instances_dir: Mutex::new(None),
            added: Mutex::new(Vec::new()),
            updates: Mutex::new(HashMap::new()),
            checks: AtomicUsize::new(0),
            sync_results: Mutex::new(VecDeque::new()),
            syncs: Mutex::new(Vec::new()),
            hold_sync: AtomicBool::new(false),
            sync_gate: Arc::new(Semaphore::new(0)),
            sync_game: Mutex::new(None),
            imported: Mutex::new(Vec::new()),
            prepared: Mutex::new(Vec::new()),
            browser: FakeBrowser::new(),
            views: Mutex::new(HashMap::new()),
            view_reads: AtomicUsize::new(0),
            engine_hints: Mutex::new(Vec::new()),
            repairs: Mutex::new(Vec::new()),
            icon: Mutex::new(None),
            mods: Mutex::new(HashMap::new()),
            mods_reads: AtomicUsize::new(0),
            skin: Mutex::new(None),
            skin_asks: Mutex::new(Vec::new()),
            catalog: Arc::new(FakeCatalog::default()),
            public_page: Mutex::new(None),
            public_queries: Mutex::new(Vec::new()),
            public_invites: Mutex::new(true),
            news_page: Mutex::new(None),
            news_calls: Mutex::new(Vec::new()),
            news_image: Mutex::new(None),
            news_image_calls: Mutex::new(Vec::new()),
            stores: Mutex::new(HashMap::new()),
            store_image: Mutex::new(None),
            store_image_calls: Mutex::new(Vec::new()),
            package_image: Mutex::new(None),
            package_image_calls: Mutex::new(Vec::new()),
            checkout: Mutex::new(None),
            checkouts: Mutex::new(Vec::new()),
            receipt: Mutex::new(None),
            receipt_calls: Mutex::new(Vec::new()),
            reports: Mutex::new(Vec::new()),
            started_joins: Mutex::new(Vec::new()),
            started_worlds: Mutex::new(Vec::new()),
            update_checks: Mutex::new(HashMap::new()),
            ping_answer: Mutex::new(Ping::NoAnswer),
            pings: Mutex::new(Vec::new()),
            knock_answer: Mutex::new(Ok(Knock::Woken)),
            knocks: Mutex::new(Vec::new()),
            knocked: Notify::new(),
            hold_knock: AtomicBool::new(false),
            wait_answer: Mutex::new(WaitEnd::Up),
            waits: Mutex::new(Vec::new()),
            hold_wait: AtomicBool::new(false),
            wait_gate: Arc::new(Semaphore::new(0)),
            waiting: Arc::new(Notify::new()),
            player: FakePlayer::new(),
            stack: FakeStack::new(),
            msa: FakeMsa::new(),
            started_sessions: Mutex::new(Vec::new()),
        })
    }

    /// Let `n` held waits finish (see `hold_wait`).
    pub fn open_wait_gate(&self, n: usize) {
        self.wait_gate.add_permits(n);
    }

    /// Let `n` held syncs finish (see `hold_sync`).
    pub fn open_sync_gate(&self, n: usize) {
        self.sync_gate.add_permits(n);
    }

    /// Let `n` waiting (or future) prepares finish.
    pub fn open_gate(&self, n: usize) {
        self.gate.add_permits(n);
    }

    /// Lose a running fake game: its `wait` fails instead of reporting an exit.
    pub fn lose(&self, id: &str) {
        let slot = self
            .exits
            .lock()
            .unwrap()
            .get(id)
            .cloned()
            .expect("game started");
        drop(slot.lock().unwrap().take());
    }

    /// End a running fake game with this exit.
    pub fn finish(&self, id: &str, exit: GameExit) {
        let slot = self
            .exits
            .lock()
            .unwrap()
            .get(id)
            .cloned()
            .expect("game started");
        let tx = slot.lock().unwrap().take();
        if let Some(tx) = tx {
            let _ = tx.send(exit);
        }
    }
}

impl Runner for FakeRunner {
    type Prepared = ();

    fn prepare(&self, instance: Instance, repair: bool, sink: EventSink) -> BoxFuture<Result<()>> {
        self.prepared.lock().unwrap().push(instance.game.clone());
        self.repairs.lock().unwrap().push(repair);
        let gate = self.gate.clone();
        let error = self.prepare_error.lock().unwrap().take();
        let steps = *self.progress_steps.lock().unwrap();
        Box::pin(async move {
            for done in 0..=steps {
                sink(Event::Progress {
                    task: TaskId::new("install_minecraft")
                        .with("version", &instance.game.minecraft),
                    done,
                    total: steps,
                    bytes: done,
                });
            }
            gate.acquire().await.expect("gate is never closed").forget();
            match error {
                Some(e) => Err(e),
                None => Ok(()),
            }
        })
    }

    fn start(
        &self,
        instance: Instance,
        _prepared: (),
        session: Session,
        join: Option<ServerAddress>,
        world: Option<String>,
        sink: EventSink,
    ) -> BoxFuture<Result<Box<dyn RunningGame>>> {
        // The game's output goes through the redactor the real start uses.
        let redactor = launcher_core::play::session_redactor(&instance, &session);
        self.started_sessions.lock().unwrap().push(session);
        self.started_joins.lock().unwrap().push(join);
        self.started_worlds.lock().unwrap().push(world);
        let lines = self.start_lines.lock().unwrap().clone();
        let (tx, rx) = oneshot::channel();
        let slot: ExitSlot = Arc::new(Mutex::new(Some(tx)));
        self.exits
            .lock()
            .unwrap()
            .insert(instance.id.clone(), slot.clone());
        Box::pin(async move {
            for line in lines {
                sink(Event::Log {
                    line: redactor.redact(&line),
                });
            }
            Ok(Box::new(FakeGame { rx, slot, sink }) as Box<dyn RunningGame>)
        })
    }

    fn add_pack(&self, input: PackInput) -> BoxFuture<Result<Instance>> {
        self.added.lock().unwrap().push(input.clone());
        let dir = self
            .instances_dir
            .lock()
            .unwrap()
            .clone()
            .expect("tests::core sets instances_dir");
        Box::pin(async move {
            let store = InstanceStore::new(dir);
            let mut instance = store
                .create(
                    if matches!(input, PackInput::Perland { .. }) {
                        "Survival"
                    } else {
                        "Sky Islands"
                    },
                    GameSpec {
                        minecraft: "1.20.1".into(),
                        loader: None,
                    },
                )
                .await?;
            instance.source = match input {
                PackInput::Packwiz { url } => SourceRef::Packwiz { url },
                PackInput::MrpackFile { path } => SourceRef::Mrpack {
                    name: path
                        .file_name()
                        .map(|n| n.to_string_lossy().into_owned())
                        .unwrap_or_default(),
                    sha1: "0".repeat(40),
                },
                PackInput::Modrinth { project, version } => SourceRef::Modrinth {
                    project_id: project,
                    version_id: version.unwrap_or_else(|| "v1".into()),
                },
                PackInput::Perland { link } => SourceRef::Perland {
                    invite: link.canonical(),
                    engine: "https://api.example.com/".into(),
                },
            };
            if matches!(instance.source, SourceRef::Perland { .. }) {
                instance.update_policy = UpdatePolicy::Auto;
            }
            store.save(&instance).await?;
            Ok(instance)
        })
    }

    fn find_update(
        &self,
        instance: Instance,
        _sink: EventSink,
    ) -> BoxFuture<Result<Option<PendingUpdate>>> {
        self.checks.fetch_add(1, Ordering::SeqCst);
        let answer = self
            .updates
            .lock()
            .unwrap()
            .get(&instance.id)
            .cloned()
            .unwrap_or(Ok(None));
        Box::pin(async move { answer })
    }

    fn check_update(&self, instance: Instance) -> BoxFuture<UpdateCheck> {
        let answer = self
            .update_checks
            .lock()
            .unwrap()
            .get(&instance.id)
            .cloned()
            .unwrap_or(UpdateCheck::UpToDate);
        Box::pin(async move { answer })
    }

    fn sync(
        &self,
        _lock: Arc<InstanceLock>,
        id: String,
        accept: Option<PendingUpdate>,
        cancel: Cancel,
        sink: EventSink,
    ) -> BoxFuture<Result<Ensured>> {
        self.syncs
            .lock()
            .unwrap()
            .push((id.clone(), accept.map(|u| u.desired.pack_version)));
        let result = self
            .sync_results
            .lock()
            .unwrap()
            .pop_front()
            .unwrap_or_else(|| Ok(up_to_date()));
        let hold = self.hold_sync.load(Ordering::SeqCst);
        let gate = self.sync_gate.clone();
        let game = self.sync_game.lock().unwrap().take();
        let dir = self.instances_dir.lock().unwrap().clone();
        Box::pin(async move {
            sink(Event::Progress {
                task: TaskId::new("sync_pack").with("name", "Sky Islands"),
                done: 0,
                total: 1,
                bytes: 0,
            });
            if hold {
                loop {
                    if cancel.is_cancelled() {
                        return Err(LauncherError::pack(ErrorCode::SyncCancelled, "cancelled"));
                    }
                    if let Ok(permit) = gate.try_acquire() {
                        permit.forget();
                        break;
                    }
                    tokio::time::sleep(Duration::from_millis(2)).await;
                }
            }
            if let (Some(game), Some(dir)) = (game, dir) {
                let store = InstanceStore::new(dir);
                let mut instance = store.load(&id).await?;
                instance.game = game;
                store.save(&instance).await?;
            }
            result
        })
    }

    fn import_manual(
        &self,
        _id: String,
        found: Vec<(ManualFile, PathBuf)>,
    ) -> BoxFuture<Result<()>> {
        self.imported
            .lock()
            .unwrap()
            .extend(found.into_iter().map(|(file, _)| file));
        Box::pin(async { Ok(()) })
    }

    fn invite_view(
        &self,
        link: InviteLink,
        engine: Option<String>,
    ) -> BoxFuture<Result<EngineView>> {
        self.view_reads.fetch_add(1, Ordering::SeqCst);
        self.engine_hints.lock().unwrap().push(engine);
        let answer = self
            .views
            .lock()
            .unwrap()
            .get(&link.canonical())
            .cloned()
            .unwrap_or_else(|| Err(LauncherError::pack(ErrorCode::InviteGone, "gone")));
        Box::pin(async move { answer })
    }

    fn invite_icon(&self, _link: InviteLink) -> BoxFuture<Option<Vec<u8>>> {
        let icon = self.icon.lock().unwrap().clone();
        Box::pin(async move { icon })
    }

    fn invite_mods(
        &self,
        link: InviteLink,
        _engine: Option<String>,
    ) -> BoxFuture<Result<launcher_core::invite::InviteMods>> {
        self.mods_reads.fetch_add(1, Ordering::SeqCst);
        let answer = self
            .mods
            .lock()
            .unwrap()
            .get(&link.canonical())
            .cloned()
            .unwrap_or_else(|| {
                Err(LauncherError::pack(
                    ErrorCode::InviteGone,
                    "This invite link doesn't work anymore",
                ))
            });
        Box::pin(async move { answer })
    }

    fn public_page(&self, query: ListQuery) -> BoxFuture<Result<FetchedPage>> {
        self.public_queries.lock().unwrap().push(query);
        let answer = self.public_page.lock().unwrap().clone().unwrap_or_else(|| {
            Err(LauncherError::pack(
                ErrorCode::ServerListClosed,
                "The server list isn't open yet",
            ))
        });
        Box::pin(async move { answer })
    }

    fn public_icon(&self, _token: String, _icon_version: String) -> BoxFuture<Option<Vec<u8>>> {
        let icon = self.icon.lock().unwrap().clone();
        Box::pin(async move { icon })
    }

    fn public_invite(&self, server: &PublicServer) -> Option<InviteLink> {
        if !*self.public_invites.lock().unwrap() {
            return None;
        }
        InviteLink::parse(&format!("https://play.example.com/{}", server.token)).ok()
    }

    fn engine_invite(&self, input: String) -> BoxFuture<Result<Option<InviteLink>>> {
        let answer = match EngineInviteLink::parse(&input) {
            None => Ok(None),
            Some(link) if *self.public_invites.lock().unwrap() => {
                Ok(InviteLink::parse(&format!("https://play.example.com/{}", link.token())).ok())
            }
            Some(_) => Err(pack_link_refused()),
        };
        Box::pin(async move { answer })
    }

    fn news_page(
        &self,
        link: InviteLink,
        limit: u8,
        before: Option<String>,
    ) -> BoxFuture<Result<Option<NewsPage>>> {
        self.news_calls
            .lock()
            .unwrap()
            .push((link.canonical(), limit, before));
        let answer = self.news_page.lock().unwrap().clone().unwrap_or(Ok(None));
        Box::pin(async move { answer })
    }

    fn news_image(
        &self,
        link: InviteLink,
        post_id: String,
        image_version: String,
    ) -> BoxFuture<Option<Vec<u8>>> {
        self.news_image_calls
            .lock()
            .unwrap()
            .push((link.canonical(), post_id, image_version));
        let image = self.news_image.lock().unwrap().clone();
        Box::pin(async move { image })
    }

    fn browser(&self) -> Arc<dyn Browser> {
        self.browser.clone()
    }

    fn public_store(&self, link: InviteLink) -> BoxFuture<Result<Option<PublicStore>>> {
        let answer = self
            .stores
            .lock()
            .unwrap()
            .get(&link.canonical())
            .cloned()
            .unwrap_or(Ok(None));
        Box::pin(async move { answer })
    }

    fn store_image(&self, _link: InviteLink, image_id: String) -> BoxFuture<Option<Vec<u8>>> {
        self.store_image_calls.lock().unwrap().push(image_id);
        let image = self.store_image.lock().unwrap().clone();
        Box::pin(async move { image })
    }

    fn package_image(&self, _link: InviteLink, package_id: String) -> BoxFuture<Option<Vec<u8>>> {
        self.package_image_calls.lock().unwrap().push(package_id);
        let image = self.package_image.lock().unwrap().clone();
        Box::pin(async move { image })
    }

    fn store_checkout(
        &self,
        link: InviteLink,
        package_id: String,
        minecraft_name: String,
        device_token: Option<String>,
    ) -> BoxFuture<Result<Checkout>> {
        self.checkouts.lock().unwrap().push((
            link.canonical(),
            package_id,
            minecraft_name,
            device_token,
        ));
        let answer = self.checkout.lock().unwrap().clone().unwrap_or_else(|| {
            Err(LauncherError::network(
                ErrorCode::StoreNotSelling,
                "This store isn't selling right now.",
            ))
        });
        Box::pin(async move { answer })
    }

    fn store_receipt(
        &self,
        link: InviteLink,
        receipt: Secret<String>,
    ) -> BoxFuture<Result<Receipt>> {
        self.receipt_calls
            .lock()
            .unwrap()
            .push((link.canonical(), receipt.expose().clone()));
        let answer = self
            .receipt
            .lock()
            .unwrap()
            .clone()
            .unwrap_or_else(|| Ok(Receipt::default()));
        Box::pin(async move { answer })
    }

    fn store_report(
        &self,
        link: InviteLink,
        reason: ReportReason,
        note: String,
    ) -> BoxFuture<Result<()>> {
        self.reports
            .lock()
            .unwrap()
            .push((link.canonical(), reason, note));
        Box::pin(async { Ok(()) })
    }

    fn server_ping(&self, address: ServerAddress) -> BoxFuture<Ping> {
        self.pings.lock().unwrap().push(address);
        let answer = *self.ping_answer.lock().unwrap();
        Box::pin(async move { answer })
    }

    fn server_knock(&self, address: ServerAddress, name: String) -> BoxFuture<Result<Knock>> {
        self.knocks.lock().unwrap().push((address, name));
        self.knocked.notify_one();
        let answer = self.knock_answer.lock().unwrap().clone();
        let hold = self.hold_knock.load(Ordering::SeqCst);
        Box::pin(async move {
            if hold {
                std::future::pending::<()>().await;
            }
            answer
        })
    }

    fn server_wait(&self, address: ServerAddress, cancel: Cancel) -> BoxFuture<WaitEnd> {
        self.waits.lock().unwrap().push(address);
        let answer = *self.wait_answer.lock().unwrap();
        let hold = self.hold_wait.load(Ordering::SeqCst);
        let (gate, waiting) = (self.wait_gate.clone(), self.waiting.clone());
        Box::pin(async move {
            if hold {
                waiting.notify_one();
                tokio::select! {
                    permit = gate.acquire() => permit.expect("gate is never closed").forget(),
                    _ = cancel.cancelled() => return WaitEnd::Cancelled,
                }
            }
            answer
        })
    }

    fn player(&self) -> Arc<dyn PlayerApi> {
        self.player.clone()
    }

    fn stack(&self) -> Arc<dyn StackApi> {
        self.stack.clone()
    }

    fn msa(&self) -> Arc<dyn MsaApi> {
        self.msa.clone()
    }

    fn skin_texture(&self, uuid: String) -> BoxFuture<Result<Option<Vec<u8>>>> {
        self.skin_asks.lock().unwrap().push(uuid);
        let answer = self.skin.lock().unwrap().clone().unwrap_or(Ok(None));
        Box::pin(async move { answer })
    }

    fn catalog(&self) -> Arc<dyn CatalogApi> {
        Arc::new(self.catalog.clone())
    }
}

/// A skin catalog the test controls: what `load` answers, the files it has, and the prunes asked.
pub(crate) struct FakeCatalog {
    pub load: Mutex<(Option<Manifest>, CatalogStatus)>,
    pub files: Mutex<HashMap<String, Vec<u8>>>,
    pub loads: AtomicUsize,
    pub prunes: Mutex<Vec<std::collections::BTreeSet<String>>>,
}

impl Default for FakeCatalog {
    fn default() -> Self {
        Self {
            load: Mutex::new((None, CatalogStatus::Unavailable)),
            files: Mutex::new(HashMap::new()),
            loads: AtomicUsize::new(0),
            prunes: Mutex::new(Vec::new()),
        }
    }
}

impl CatalogApi for Arc<FakeCatalog> {
    fn load(&self) -> BoxFuture<(Option<Manifest>, CatalogStatus)> {
        self.loads.fetch_add(1, Ordering::SeqCst);
        let answer = self.load.lock().unwrap().clone();
        Box::pin(async move { answer })
    }
    fn file(&self, sha256: String) -> BoxFuture<Result<Vec<u8>>> {
        let found = self.files.lock().unwrap().get(&sha256).cloned();
        Box::pin(async move {
            found.ok_or_else(|| {
                LauncherError::network(ErrorCode::SkinCatalogUnavailable, "catalog unavailable")
            })
        })
    }
    fn prune(&self, keep: std::collections::BTreeSet<String>) -> BoxFuture<Result<usize>> {
        self.prunes.lock().unwrap().push(keep);
        Box::pin(async { Ok(0) })
    }
}

/// The client id `FakeMsa` has by default.
pub(crate) const MS_CLIENT_ID: &str = "00000000-0000-4000-8000-0000000000aa";

/// A finished Microsoft sign-in of `name` (profile id `id`): refresh token `refresh-<name>`,
/// Minecraft token `mc-<name>` valid for an hour from now, xuid `xuid-<name>`.
pub(crate) fn signed_in(name: &str, id: &str) -> SignedIn {
    SignedIn {
        profile: McProfile {
            id: id.into(),
            name: name.into(),
        },
        refresh_token: format!("refresh-{name}"),
        minecraft: McToken {
            access_token: format!("mc-{name}"),
            // A day, as Minecraft's tokens last. Not 3600: that is exactly the life a cached token needs
            // (`MIN_TOKEN_LIFE`), so one read a second later counted as stale and refreshed again.
            expires_at: crate::restore::now_secs() + 86_400,
        },
        xuid: Some(format!("xuid-{name}")),
    }
}

/// One call `FakeMsa` saw: the method and its arguments.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct MsaCall {
    pub method: &'static str,
    pub args: Vec<String>,
}

/// Microsoft services, answered from what the test scripted. Each call is recorded.
pub(crate) struct FakeMsa {
    /// Default `MS_CLIENT_ID`; `None` makes every call answer `microsoft_not_configured`.
    pub client_id: Mutex<Option<String>>,
    /// Signs in in the launcher's window on login.live.com (the Minecraft Launcher's client)
    /// instead of the browser. Default off.
    pub live: AtomicBool,
    /// What each `redeem` answers, in order; when none is left, Alex signed in.
    pub redeems: Mutex<VecDeque<Result<SignedIn>>>,
    /// What each `refresh` answers, in order; when none is left, Alex signed in.
    pub refreshes: Mutex<VecDeque<Result<SignedIn>>>,
    /// What each `profile` answers, in order; when none is left, Alex's profile.
    pub profiles: Mutex<VecDeque<Result<Option<McProfile>>>>,
    /// What each `skin_model` answers, in order; when none is left, no skin.
    pub skin_models: Mutex<VecDeque<Result<Option<SkinModel>>>>,
    /// What each `upload_skin` answers, in order; when none is left, it works.
    pub uploads: Mutex<VecDeque<Result<()>>>,
    pub calls: Mutex<Vec<MsaCall>>,
    /// Methods whose calls wait for a permit of their gate (see `hold`).
    holds: Mutex<HashMap<&'static str, Arc<Semaphore>>>,
}

/// Alex's profile id.
const FAKE_MSA_ID: &str = "0123456789abcdef0123456789abcdef";

impl FakeMsa {
    pub fn new() -> Arc<Self> {
        Arc::new(Self {
            client_id: Mutex::new(Some(MS_CLIENT_ID.into())),
            live: AtomicBool::new(false),
            redeems: Mutex::new(VecDeque::new()),
            refreshes: Mutex::new(VecDeque::new()),
            profiles: Mutex::new(VecDeque::new()),
            skin_models: Mutex::new(VecDeque::new()),
            uploads: Mutex::new(VecDeque::new()),
            calls: Mutex::new(Vec::new()),
            holds: Mutex::new(HashMap::new()),
        })
    }

    /// From now on each call to `method` is recorded at once but answers only after a permit
    /// of the returned gate (`add_permits`).
    pub fn hold(&self, method: &'static str) -> Arc<Semaphore> {
        let gate = Arc::new(Semaphore::new(0));
        self.holds.lock().unwrap().insert(method, gate.clone());
        gate
    }

    /// Wait until `method` was called `n` times (panics after 5 s).
    pub async fn wait_for_calls(&self, method: &str, n: usize) {
        let deadline = tokio::time::Instant::now() + Duration::from_secs(5);
        while self.calls_to(method).len() < n {
            assert!(
                tokio::time::Instant::now() < deadline,
                "{method} was never called {n} times"
            );
            tokio::time::sleep(Duration::from_millis(2)).await;
        }
    }

    /// The calls made to `method`.
    pub fn calls_to(&self, method: &str) -> Vec<MsaCall> {
        self.calls
            .lock()
            .unwrap()
            .iter()
            .filter(|c| c.method == method)
            .cloned()
            .collect()
    }

    fn configured(&self) -> Result<()> {
        match *self.client_id.lock().unwrap() {
            Some(_) => Ok(()),
            None => Err(crate::msa::not_configured()),
        }
    }

    fn answer<T: Send + 'static>(
        &self,
        method: &'static str,
        args: &[&str],
        scripted: &Mutex<VecDeque<Result<T>>>,
        default: impl FnOnce() -> T,
    ) -> BoxFuture<Result<T>> {
        self.calls.lock().unwrap().push(MsaCall {
            method,
            args: args.iter().map(|a| a.to_string()).collect(),
        });
        let answer = match self.configured() {
            Err(e) => Err(e),
            Ok(()) => scripted
                .lock()
                .unwrap()
                .pop_front()
                .unwrap_or_else(|| Ok(default())),
        };
        let gate = self.holds.lock().unwrap().get(method).cloned();
        Box::pin(async move {
            if let Some(gate) = gate {
                gate.acquire().await.expect("gate is never closed").forget();
            }
            answer
        })
    }
}

/// The page `FakeMsa` opens for a sign-in in the launcher's window.
pub(crate) const FAKE_LIVE_AUTHORIZE: &str = "https://login.example.com/live?client_id=live";

impl MsaApi for FakeMsa {
    fn client_id(&self) -> Option<String> {
        self.client_id.lock().unwrap().clone()
    }

    fn live(&self) -> bool {
        self.live.load(Ordering::SeqCst)
    }

    fn live_authorize_url(&self) -> Result<String> {
        self.configured()?;
        Ok(FAKE_LIVE_AUTHORIZE.into())
    }

    fn redeem_live(
        &self,
        code: String,
        step: crate::msa::StepReport,
    ) -> BoxFuture<Result<SignedIn>> {
        for each in [
            MsaStep::Microsoft,
            MsaStep::Xbox,
            MsaStep::Xsts,
            MsaStep::Minecraft,
            MsaStep::Profile,
        ] {
            step(each);
        }
        self.answer("redeem_live", &[&code], &self.redeems, || {
            signed_in("Alex", FAKE_MSA_ID)
        })
    }

    fn authorize_url(&self, redirect: &str, pkce: &Pkce) -> Result<String> {
        self.configured()?;
        let mut url = Url::parse("https://login.example.com/authorize").unwrap();
        url.query_pairs_mut()
            .append_pair("client_id", &self.client_id().unwrap_or_default())
            .append_pair("redirect_uri", redirect)
            .append_pair("code_challenge", &pkce.challenge)
            .append_pair("state", &pkce.state);
        Ok(url.to_string())
    }

    fn redeem(
        &self,
        code: String,
        verifier: String,
        redirect: String,
        step: crate::msa::StepReport,
    ) -> BoxFuture<Result<SignedIn>> {
        // The fake reports every step of the chain, as a sign-in that got to the end would.
        for each in [
            MsaStep::Microsoft,
            MsaStep::Xbox,
            MsaStep::Xsts,
            MsaStep::Minecraft,
            MsaStep::Profile,
        ] {
            step(each);
        }
        self.answer(
            "redeem",
            &[&code, &verifier, &redirect],
            &self.redeems,
            || signed_in("Alex", FAKE_MSA_ID),
        )
    }

    fn refresh(&self, refresh_token: String) -> BoxFuture<Result<SignedIn>> {
        self.answer("refresh", &[&refresh_token], &self.refreshes, || {
            signed_in("Alex", FAKE_MSA_ID)
        })
    }

    fn profile(&self, token: McToken) -> BoxFuture<Result<Option<McProfile>>> {
        self.answer("profile", &[&token.access_token], &self.profiles, || {
            Some(signed_in("Alex", FAKE_MSA_ID).profile)
        })
    }

    fn skin_model(&self, token: McToken) -> BoxFuture<Result<Option<SkinModel>>> {
        self.answer(
            "skin_model",
            &[&token.access_token],
            &self.skin_models,
            || None,
        )
    }

    fn upload_skin(&self, token: McToken, png: Vec<u8>, model: SkinModel) -> BoxFuture<Result<()>> {
        let size = png.len().to_string();
        self.answer(
            "upload_skin",
            &[&token.access_token, model.variant(), &size],
            &self.uploads,
            || (),
        )
    }
}

/// A fake player token: `plt_` and 43 × `c`.
pub(crate) fn player_token(c: char) -> String {
    format!("plt_{}", c.to_string().repeat(43))
}

/// Steve, signed in with Discord and an email.
pub(crate) fn sample_player() -> Player {
    Player {
        id: "p1".into(),
        display_name: "Steve".into(),
        email: Some("steve@example.com".into()),
        discord: Some(DiscordAccount {
            id: "d1".into(),
            username: "steve".into(),
            global_name: Some("Steve".into()),
        }),
        github: None,
        minecraft: None,
        created_at: "2026-10-17T00:00:00Z".into(),
    }
}

/// One call `FakePlayer` saw: the route, the Engine it went to and its arguments.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct PlayerCall {
    pub route: &'static str,
    pub engine: Url,
    pub args: Vec<String>,
}

/// The player routes, answered from what the test scripted. Each call is recorded.
pub(crate) struct FakePlayer {
    /// What `site_engine` (and `engine_for`) answers. Default `https://api.example.com`.
    pub site: Mutex<Result<Url>>,
    /// Default: accounts on, Discord and email.
    pub config: Mutex<Result<PlayerConfig>>,
    /// What `oauth_token` answers. Default: Steve, `player_token('x')`, new.
    pub token_answer: Mutex<Result<TokenAnswer>>,
    /// What `discover` answers. Default: the Perland page at
    /// `https://panel.example.com/oauth/authorize`.
    pub discovery: Mutex<Result<Option<Discovery>>>,
    pub revoke: Mutex<Result<()>>,
    /// Default: Steve.
    pub me: Mutex<Result<Player>>,
    pub sign_out: Mutex<Result<()>>,
    pub servers: Mutex<Result<Vec<YourServer>>>,
    /// What `follow`, `unfollow`, `joined` and `forget` answer.
    pub relation: Mutex<Result<()>>,
    /// What `free_server` answers. Default: the feature is off (`None`).
    pub free: Mutex<Result<Option<FreeServerState>>>,
    /// What `create_free_server` answers. Default: `free_view("starting")`.
    pub created: Mutex<Result<FreeServer>>,
    /// The requests `create_free_server` received.
    pub create_requests: Mutex<Vec<CreateFreeServer>>,
    /// The packs `create_free_server_from_pack` received.
    pub uploaded: Mutex<Vec<Vec<u8>>>,
    /// The settings `create_free_server_from_pack` received, one per upload.
    pub uploaded_settings: Mutex<Vec<Option<FreeServerSettings>>>,
    /// What `start_free_server` answers. Default: `free_view("starting")`.
    pub started: Mutex<Result<FreeServer>>,
    /// What `delete_free_server` answers. Default: deleted.
    pub deleted: Mutex<Result<bool>>,
    /// Default: `ABCD-EFGH`, for 600 s.
    pub link_code: Mutex<Result<LinkCode>>,
    pub unlink: Mutex<Result<()>>,
    /// Default: no Minecraft account linked, no servers.
    pub stats: Mutex<Result<Option<PlayerStats>>>,
    /// Default: an Engine without medals (`None`). `save_medals` answers this too, after
    /// recording what was sent in `saved_medals`.
    pub medals: Mutex<Result<Option<Vec<MedalEntry>>>>,
    pub saved_medals: Mutex<Vec<Vec<MedalEntry>>>,
    /// Default: no purchases.
    pub purchases: Mutex<Result<Vec<Purchase>>>,
    /// What `cancel_purchase` answers (default: done).
    pub cancel_purchase: Mutex<Result<()>>,
    /// Default: a code that may be asked for again in 60 s.
    pub email_started: Mutex<Result<EmailStarted>>,
    /// Default: `new@example.com`.
    pub email_verified: Mutex<Result<String>>,
    pub calls: Mutex<Vec<PlayerCall>>,
    /// Routes whose calls wait for a permit of their gate (see `hold`).
    holds: Mutex<HashMap<&'static str, Arc<Semaphore>>>,
}

impl FakePlayer {
    pub fn new() -> Arc<Self> {
        Arc::new(Self {
            site: Mutex::new(Ok(Url::parse("https://api.example.com").unwrap())),
            config: Mutex::new(Ok(PlayerConfig {
                enabled: true,
                methods: vec![SignInMethod::Discord, SignInMethod::Email],
            })),
            token_answer: Mutex::new(Ok(TokenAnswer {
                token: player_token('x'),
                player: sample_player(),
                new_player: true,
            })),
            discovery: Mutex::new(Ok(Some(Discovery {
                authorization_endpoint: Url::parse("https://panel.example.com/oauth/authorize")
                    .unwrap(),
            }))),
            revoke: Mutex::new(Ok(())),
            me: Mutex::new(Ok(sample_player())),
            sign_out: Mutex::new(Ok(())),
            servers: Mutex::new(Ok(vec![])),
            relation: Mutex::new(Ok(())),
            free: Mutex::new(Ok(None)),
            created: Mutex::new(Ok(free_view("starting"))),
            create_requests: Mutex::new(Vec::new()),
            uploaded: Mutex::new(Vec::new()),
            uploaded_settings: Mutex::new(Vec::new()),
            started: Mutex::new(Ok(free_view("starting"))),
            deleted: Mutex::new(Ok(true)),
            link_code: Mutex::new(Ok(LinkCode {
                code: "ABCD-EFGH".into(),
                expires_in: 600,
            })),
            unlink: Mutex::new(Ok(())),
            stats: Mutex::new(Ok(Some(PlayerStats::default()))),
            medals: Mutex::new(Ok(None)),
            purchases: Mutex::new(Ok(Vec::new())),
            cancel_purchase: Mutex::new(Ok(())),
            saved_medals: Mutex::new(Vec::new()),
            email_started: Mutex::new(Ok(EmailStarted {
                expires_in: 600,
                resend_in: 60,
            })),
            email_verified: Mutex::new(Ok("new@example.com".into())),
            calls: Mutex::new(Vec::new()),
            holds: Mutex::new(HashMap::new()),
        })
    }

    /// From now on each call to `route` is recorded at once but answers only after a permit
    /// of the returned gate (`add_permits`).
    pub fn hold(&self, route: &'static str) -> Arc<Semaphore> {
        let gate = Arc::new(Semaphore::new(0));
        self.holds.lock().unwrap().insert(route, gate.clone());
        gate
    }

    /// Wait until `route` was called `n` times (panics after 5 s).
    pub async fn wait_for_calls(&self, route: &str, n: usize) {
        let deadline = tokio::time::Instant::now() + Duration::from_secs(5);
        while self.calls_to(route).len() < n {
            assert!(
                tokio::time::Instant::now() < deadline,
                "{route} was never called {n} times"
            );
            tokio::time::sleep(Duration::from_millis(2)).await;
        }
    }

    /// The calls made to `route`.
    pub fn calls_to(&self, route: &str) -> Vec<PlayerCall> {
        self.calls
            .lock()
            .unwrap()
            .iter()
            .filter(|c| c.route == route)
            .cloned()
            .collect()
    }

    fn record<T: Clone + Send + 'static>(
        &self,
        route: &'static str,
        engine: Url,
        args: &[&str],
        answer: &Mutex<Result<T>>,
    ) -> BoxFuture<Result<T>> {
        self.calls.lock().unwrap().push(PlayerCall {
            route,
            engine,
            args: args.iter().map(|a| a.to_string()).collect(),
        });
        let answer = answer.lock().unwrap().clone();
        let gate = self.holds.lock().unwrap().get(route).cloned();
        Box::pin(async move {
            if let Some(gate) = gate {
                gate.acquire().await.expect("gate is never closed").forget();
            }
            answer
        })
    }
}

impl PlayerApi for FakePlayer {
    fn site_engine(&self) -> BoxFuture<Result<Url>> {
        let site = self.site.lock().unwrap().clone();
        Box::pin(async move { site })
    }
    fn engine_for(&self, _link: InviteLink) -> BoxFuture<Result<Url>> {
        self.site_engine()
    }
    fn config(&self, engine: Url) -> BoxFuture<Result<PlayerConfig>> {
        self.record("config", engine, &[], &self.config)
    }
    fn discover(&self, engine: Url) -> BoxFuture<Result<Option<Discovery>>> {
        self.record("discover", engine, &[], &self.discovery)
    }
    fn oauth_token(
        &self,
        engine: Url,
        code: String,
        verifier: String,
        redirect: String,
    ) -> BoxFuture<Result<TokenAnswer>> {
        self.record(
            "oauth_token",
            engine,
            &[&code, &verifier, &redirect],
            &self.token_answer,
        )
    }
    fn revoke(&self, engine: Url, token: String) -> BoxFuture<Result<()>> {
        self.record("revoke", engine, &[&token], &self.revoke)
    }
    fn me(&self, engine: Url, token: String) -> BoxFuture<Result<Player>> {
        self.record("me", engine, &[&token], &self.me)
    }
    fn sign_out(&self, engine: Url, token: String) -> BoxFuture<Result<()>> {
        self.record("sign_out", engine, &[&token], &self.sign_out)
    }
    fn servers(&self, engine: Url, token: String) -> BoxFuture<Result<Vec<YourServer>>> {
        self.record("servers", engine, &[&token], &self.servers)
    }
    fn follow(&self, engine: Url, token: String, invite_token: String) -> BoxFuture<Result<()>> {
        self.record("follow", engine, &[&token, &invite_token], &self.relation)
    }
    fn unfollow(&self, engine: Url, token: String, invite_token: String) -> BoxFuture<Result<()>> {
        self.record("unfollow", engine, &[&token, &invite_token], &self.relation)
    }
    fn joined(&self, engine: Url, token: String, invite_token: String) -> BoxFuture<Result<()>> {
        self.record("joined", engine, &[&token, &invite_token], &self.relation)
    }
    fn forget(&self, engine: Url, token: String, invite_token: String) -> BoxFuture<Result<()>> {
        self.record("forget", engine, &[&token, &invite_token], &self.relation)
    }
    fn link_code(&self, engine: Url, token: String) -> BoxFuture<Result<LinkCode>> {
        self.record("link_code", engine, &[&token], &self.link_code)
    }
    fn unlink(&self, engine: Url, token: String) -> BoxFuture<Result<()>> {
        self.record("unlink", engine, &[&token], &self.unlink)
    }
    fn stats(&self, engine: Url, token: String) -> BoxFuture<Result<Option<PlayerStats>>> {
        self.record("stats", engine, &[&token], &self.stats)
    }
    fn medals(&self, engine: Url, token: String) -> BoxFuture<Result<Option<Vec<MedalEntry>>>> {
        self.record("medals", engine, &[&token], &self.medals)
    }
    fn save_medals(
        &self,
        engine: Url,
        token: String,
        medals: Vec<MedalEntry>,
    ) -> BoxFuture<Result<Option<Vec<MedalEntry>>>> {
        self.saved_medals.lock().unwrap().push(medals);
        self.record("save_medals", engine, &[&token], &self.medals)
    }
    fn purchases(&self, engine: Url, token: String) -> BoxFuture<Result<Vec<Purchase>>> {
        self.record("purchases", engine, &[&token], &self.purchases)
    }
    fn cancel_purchase(&self, engine: Url, token: String, id: String) -> BoxFuture<Result<()>> {
        self.record(
            "cancel_purchase",
            engine,
            &[&token, &id],
            &self.cancel_purchase,
        )
    }
    fn account_email_start(
        &self,
        engine: Url,
        token: String,
        email: String,
        language: String,
    ) -> BoxFuture<Result<EmailStarted>> {
        self.record(
            "account_email_start",
            engine,
            &[&token, &email, &language],
            &self.email_started,
        )
    }
    fn account_email_verify(
        &self,
        engine: Url,
        token: String,
        email: String,
        code: String,
    ) -> BoxFuture<Result<String>> {
        self.record(
            "account_email_verify",
            engine,
            &[&token, &email, &code],
            &self.email_verified,
        )
    }
    fn free_server(
        &self,
        engine: Url,
        token: String,
    ) -> BoxFuture<Result<Option<FreeServerState>>> {
        self.record("free_server", engine, &[&token], &self.free)
    }
    fn create_free_server(
        &self,
        engine: Url,
        token: String,
        request: CreateFreeServer,
    ) -> BoxFuture<Result<FreeServer>> {
        self.create_requests.lock().unwrap().push(request.clone());
        let version = request.modrinth_version_id.unwrap_or_default();
        self.record(
            "create_free_server",
            engine,
            &[
                &token,
                &request.name,
                &request.kind,
                &version,
                &request.language,
            ],
            &self.created,
        )
    }
    fn create_free_server_from_pack(
        &self,
        engine: Url,
        token: String,
        name: String,
        language: String,
        pack: Vec<u8>,
        settings: Option<FreeServerSettings>,
    ) -> BoxFuture<Result<FreeServer>> {
        let sha256 = launcher_core::download::hash::sha256_hex(&pack);
        self.uploaded.lock().unwrap().push(pack);
        self.uploaded_settings.lock().unwrap().push(settings);
        self.record(
            "create_free_server_from_pack",
            engine,
            &[&token, &name, &language, &sha256],
            &self.created,
        )
    }
    fn start_free_server(&self, engine: Url, token: String) -> BoxFuture<Result<FreeServer>> {
        self.record("start_free_server", engine, &[&token], &self.started)
    }
    fn delete_free_server(&self, engine: Url, token: String) -> BoxFuture<Result<bool>> {
        self.record("delete_free_server", engine, &[&token], &self.deleted)
    }
}

/// One call `FakeStack` saw: the route, the Engine, the JWT it carried (with the team that JWT
/// was minted for) and its other arguments.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct StackCall {
    pub route: &'static str,
    pub engine: Url,
    pub jwt: Option<String>,
    /// The team the JWT was scoped to; `None` with no JWT.
    pub tenant: Option<String>,
    pub args: Vec<String>,
}

/// A JWT that `jwt_exp` reads as expiring in 2100, numbered so each one minted differs.
pub(crate) fn fake_jwt(n: usize) -> String {
    use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
    let payload = URL_SAFE_NO_PAD.encode(format!("{{\"exp\":4102444800,\"n\":{n}}}"));
    format!("h.{payload}.s")
}

/// A version list's `(type, minecraft)`.
pub(crate) type VersionsKey = (String, Option<String>);

/// The Engine's auth and server routes, answered from what the test scripted. `select_tenant`
/// mints a new JWT per call; every call is recorded. `memberships` and `select_tenant` record
/// the device token first in `args`.
pub(crate) struct FakeStack {
    /// Default: no teams.
    pub memberships: Mutex<Result<Vec<Membership>>>,
    /// Default: no handoff route (`None`).
    pub handoff: Mutex<Result<Option<Handoff>>>,
    /// What `get_all` answers per team (missing: no servers).
    pub get_all: Mutex<HashMap<String, Result<Vec<StackItem>>>>,
    pub details: Mutex<Result<StackDetail>>,
    pub lifecycle: Mutex<Result<()>>,
    pub diagnosis: Mutex<Result<Diagnosis>>,
    pub online: Mutex<Result<Online>>,
    pub kick: Mutex<Result<Vec<NameResult>>>,
    pub whitelist: Mutex<Result<NameList>>,
    pub ops: Mutex<Result<NameList>>,
    pub bans: Mutex<Result<BanList>>,
    pub change: Mutex<Result<Vec<NameResult>>>,
    pub settings: Mutex<Result<SettingsDoc>>,
    pub put_settings: Mutex<Result<SettingsSaved>>,
    pub console: Mutex<Result<ConsoleReply>>,
    /// Default: a started server named as asked.
    pub create_server: Mutex<Result<CreatedServer>>,
    /// Every create body sent (both routes), and each uploaded pack.
    pub created: Mutex<Vec<CreateServer>>,
    pub uploaded: Mutex<Vec<Vec<u8>>>,
    pub usage: Mutex<Result<TeamUsage>>,
    /// What `versions` answers per `(type, minecraft)`; missing: none.
    pub versions: Mutex<HashMap<VersionsKey, Vec<EngineVersion>>>,
    /// The next `follow_logs` answers this instead of connecting.
    pub logs_refusal: Mutex<Option<LauncherError>>,
    /// Every log stream that connected, oldest first.
    pub log_streams: Mutex<Vec<FakeLogStream>>,
    /// Errors the next calls to a route answer, in order, before its scripted answer.
    fail_next: Mutex<HashMap<&'static str, VecDeque<LauncherError>>>,
    /// Every JWT minted by `select_tenant`, with its team.
    minted: Mutex<HashMap<String, String>>,
    count: AtomicUsize,
    pub calls: Mutex<Vec<StackCall>>,
}

impl FakeStack {
    pub fn new() -> Arc<Self> {
        Arc::new(Self {
            memberships: Mutex::new(Ok(vec![])),
            handoff: Mutex::new(Ok(None)),
            get_all: Mutex::new(HashMap::new()),
            details: Mutex::new(Ok(StackDetail::default())),
            lifecycle: Mutex::new(Ok(())),
            diagnosis: Mutex::new(Ok(Diagnosis::default())),
            online: Mutex::new(Ok(Online::default())),
            kick: Mutex::new(Ok(vec![])),
            whitelist: Mutex::new(Ok(NameList::default())),
            ops: Mutex::new(Ok(NameList::default())),
            bans: Mutex::new(Ok(BanList::default())),
            change: Mutex::new(Ok(vec![])),
            settings: Mutex::new(Ok(SettingsDoc::default())),
            put_settings: Mutex::new(Ok(SettingsSaved::default())),
            console: Mutex::new(Ok(ConsoleReply::default())),
            create_server: Mutex::new(Ok(CreatedServer::default())),
            created: Mutex::new(Vec::new()),
            uploaded: Mutex::new(Vec::new()),
            usage: Mutex::new(Ok(TeamUsage::default())),
            versions: Mutex::new(HashMap::new()),
            logs_refusal: Mutex::new(None),
            log_streams: Mutex::new(Vec::new()),
            fail_next: Mutex::new(HashMap::new()),
            minted: Mutex::new(HashMap::new()),
            count: AtomicUsize::new(0),
            calls: Mutex::new(Vec::new()),
        })
    }

    /// `get_all` with a JWT for `tenant` answers `answer`.
    pub fn serve_all(&self, tenant: &str, answer: Result<Vec<StackItem>>) {
        self.get_all
            .lock()
            .unwrap()
            .insert(tenant.to_string(), answer);
    }

    /// The next call to `route` answers `error` (queued after any already scripted).
    pub fn fail_next(&self, route: &'static str, error: LauncherError) {
        self.fail_next
            .lock()
            .unwrap()
            .entry(route)
            .or_default()
            .push_back(error);
    }

    /// The calls made to `route`.
    pub fn calls_to(&self, route: &str) -> Vec<StackCall> {
        self.calls
            .lock()
            .unwrap()
            .iter()
            .filter(|c| c.route == route)
            .cloned()
            .collect()
    }

    /// The calls made to `route` with a JWT for `tenant`.
    pub fn calls_for_tenant(&self, route: &str, tenant: &str) -> Vec<StackCall> {
        self.calls_to(route)
            .into_iter()
            .filter(|c| c.tenant.as_deref() == Some(tenant))
            .collect()
    }

    /// Feeds `lines` to log stream `n` (in the order streams connected).
    pub fn log_lines(&self, n: usize, lines: &[&str]) {
        let streams = self.log_streams.lock().unwrap();
        let _ = streams[n]
            .sink
            .send(lines.iter().map(|l| l.to_string()).collect());
    }

    /// Ends log stream `n` with `error`, as a refused reconnect would.
    pub fn end_log_stream(&self, n: usize, error: LauncherError) {
        let end = self.log_streams.lock().unwrap()[n].end.take();
        if let Some(end) = end {
            let _ = end.send(error);
        }
    }

    fn mint(&self) -> SessionJwt {
        SessionJwt::new(fake_jwt(self.count.fetch_add(1, Ordering::SeqCst)))
    }

    /// Records the call and takes a queued failure for it, if any.
    fn note(
        &self,
        route: &'static str,
        engine: Url,
        jwt: Option<&SessionJwt>,
        args: &[&str],
    ) -> Option<LauncherError> {
        let tenant = jwt.and_then(|j| self.minted.lock().unwrap().get(j.as_str()).cloned());
        self.calls.lock().unwrap().push(StackCall {
            route,
            engine,
            jwt: jwt.map(|j| j.as_str().to_string()),
            tenant,
            args: args.iter().map(|a| a.to_string()).collect(),
        });
        self.fail_next
            .lock()
            .unwrap()
            .get_mut(route)
            .and_then(VecDeque::pop_front)
    }

    fn answer<T: Clone + Send + 'static>(
        &self,
        route: &'static str,
        engine: Url,
        jwt: SessionJwt,
        args: &[&str],
        answer: &Mutex<Result<T>>,
    ) -> BoxFuture<Result<T>> {
        let answer = match self.note(route, engine, Some(&jwt), args) {
            Some(e) => Err(e),
            None => answer.lock().unwrap().clone(),
        };
        Box::pin(async move { answer })
    }
}

impl FakeStack {
    /// A create on either route: recorded with its body (and pack), then the scripted answer,
    /// named as asked when the script leaves the name out.
    fn create(
        &self,
        route: &'static str,
        engine: Url,
        jwt: SessionJwt,
        server: CreateServer,
        pack: Option<Vec<u8>>,
    ) -> BoxFuture<Result<CreatedServer>> {
        let answer = match self.note(route, engine, Some(&jwt), &[&server.server_name]) {
            Some(e) => Err(e),
            None => self.create_server.lock().unwrap().clone().map(|mut c| {
                if c.server_name.is_empty() {
                    c.server_name = server.server_name.clone();
                }
                c
            }),
        };
        self.created.lock().unwrap().push(server);
        if let Some(pack) = pack {
            self.uploaded.lock().unwrap().push(pack);
        }
        Box::pin(async move { answer })
    }
}

impl StackApi for FakeStack {
    fn memberships(&self, engine: Url, device: String) -> BoxFuture<Result<Vec<Membership>>> {
        let answer = match self.note("memberships", engine, None, &[&device]) {
            Some(e) => Err(e),
            None => self.memberships.lock().unwrap().clone(),
        };
        Box::pin(async move { answer })
    }
    fn select_tenant(
        &self,
        engine: Url,
        device: String,
        tenant: String,
    ) -> BoxFuture<Result<SessionJwt>> {
        let answer = match self.note("select_tenant", engine, None, &[&device, &tenant]) {
            Some(e) => Err(e),
            None => {
                let scoped = self.mint();
                self.minted
                    .lock()
                    .unwrap()
                    .insert(scoped.as_str().to_string(), tenant);
                Ok(scoped)
            }
        };
        Box::pin(async move { answer })
    }
    fn handoff(
        &self,
        engine: Url,
        device: String,
        tenant: String,
    ) -> BoxFuture<Result<Option<Handoff>>> {
        let answer = match self.note("handoff", engine, None, &[&device, &tenant]) {
            Some(e) => Err(e),
            None => self.handoff.lock().unwrap().clone(),
        };
        Box::pin(async move { answer })
    }
    fn get_all(&self, engine: Url, jwt: SessionJwt) -> BoxFuture<Result<Vec<StackItem>>> {
        let tenant = self.minted.lock().unwrap().get(jwt.as_str()).cloned();
        let answer = match self.note("get_all", engine, Some(&jwt), &[]) {
            Some(e) => Err(e),
            None => tenant
                .and_then(|t| self.get_all.lock().unwrap().get(&t).cloned())
                .unwrap_or(Ok(vec![])),
        };
        Box::pin(async move { answer })
    }
    fn details(
        &self,
        engine: Url,
        jwt: SessionJwt,
        stack: String,
    ) -> BoxFuture<Result<StackDetail>> {
        self.answer("details", engine, jwt, &[&stack], &self.details)
    }
    fn lifecycle(
        &self,
        engine: Url,
        jwt: SessionJwt,
        stack: String,
        action: Lifecycle,
    ) -> BoxFuture<Result<()>> {
        let action = format!("{action:?}");
        self.answer(
            "lifecycle",
            engine,
            jwt,
            &[&stack, &action],
            &self.lifecycle,
        )
    }
    fn diagnosis(
        &self,
        engine: Url,
        jwt: SessionJwt,
        stack: String,
    ) -> BoxFuture<Result<Diagnosis>> {
        self.answer("diagnosis", engine, jwt, &[&stack], &self.diagnosis)
    }
    fn online(&self, engine: Url, jwt: SessionJwt, stack: String) -> BoxFuture<Result<Online>> {
        self.answer("online", engine, jwt, &[&stack], &self.online)
    }
    fn kick(
        &self,
        engine: Url,
        jwt: SessionJwt,
        stack: String,
        names: Vec<String>,
    ) -> BoxFuture<Result<Vec<NameResult>>> {
        let mut args = vec![stack.as_str()];
        args.extend(names.iter().map(String::as_str));
        self.answer("kick", engine, jwt, &args, &self.kick)
    }
    fn list(
        &self,
        engine: Url,
        jwt: SessionJwt,
        stack: String,
        kind: ListKind,
    ) -> BoxFuture<Result<NameList>> {
        let kind_name = format!("{kind:?}");
        let answer = match kind {
            ListKind::Whitelist => &self.whitelist,
            ListKind::Ops => &self.ops,
            // As `StackClient::list`: the ban list as names.
            ListKind::Bans => {
                let bans = self.bans.lock().unwrap().clone().map(|b| NameList {
                    running: b.running,
                    offline_mode: false,
                    unreadable: b.unreadable,
                    names: b.bans.into_iter().map(|b| b.name).collect(),
                });
                let answer = match self.note("list", engine, Some(&jwt), &[&stack, &kind_name]) {
                    Some(e) => Err(e),
                    None => bans,
                };
                return Box::pin(async move { answer });
            }
        };
        self.answer("list", engine, jwt, &[&stack, &kind_name], answer)
    }
    fn bans(&self, engine: Url, jwt: SessionJwt, stack: String) -> BoxFuture<Result<BanList>> {
        self.answer("bans", engine, jwt, &[&stack], &self.bans)
    }
    fn change(
        &self,
        engine: Url,
        jwt: SessionJwt,
        stack: String,
        kind: ListKind,
        add: bool,
        names: Vec<String>,
    ) -> BoxFuture<Result<Vec<NameResult>>> {
        let (kind, add) = (format!("{kind:?}"), add.to_string());
        let mut args = vec![stack.as_str(), kind.as_str(), add.as_str()];
        args.extend(names.iter().map(String::as_str));
        self.answer("change", engine, jwt, &args, &self.change)
    }
    fn settings(
        &self,
        engine: Url,
        jwt: SessionJwt,
        stack: String,
    ) -> BoxFuture<Result<SettingsDoc>> {
        self.answer("settings", engine, jwt, &[&stack], &self.settings)
    }
    fn put_settings(
        &self,
        engine: Url,
        jwt: SessionJwt,
        stack: String,
        body: serde_json::Value,
        apply: Apply,
    ) -> BoxFuture<Result<SettingsSaved>> {
        let (body, apply) = (body.to_string(), format!("{apply:?}"));
        self.answer(
            "put_settings",
            engine,
            jwt,
            &[&stack, &body, &apply],
            &self.put_settings,
        )
    }
    fn console(
        &self,
        engine: Url,
        jwt: SessionJwt,
        stack: String,
        command: String,
        confirm: bool,
    ) -> BoxFuture<Result<ConsoleReply>> {
        let confirm = confirm.to_string();
        self.answer(
            "console",
            engine,
            jwt,
            &[&stack, &command, &confirm],
            &self.console,
        )
    }
    fn create_server(
        &self,
        engine: Url,
        jwt: SessionJwt,
        server: CreateServer,
    ) -> BoxFuture<Result<CreatedServer>> {
        self.create("create_server", engine, jwt, server, None)
    }
    fn create_server_from_pack(
        &self,
        engine: Url,
        jwt: SessionJwt,
        server: CreateServer,
        pack: Vec<u8>,
    ) -> BoxFuture<Result<CreatedServer>> {
        self.create("create_server_from_pack", engine, jwt, server, Some(pack))
    }
    fn usage(&self, engine: Url, jwt: SessionJwt) -> BoxFuture<Result<TeamUsage>> {
        self.answer("usage", engine, jwt, &[], &self.usage)
    }
    fn versions(
        &self,
        engine: Url,
        jwt: SessionJwt,
        server_type: String,
        minecraft: Option<String>,
    ) -> BoxFuture<Result<Vec<EngineVersion>>> {
        let shown = minecraft.clone().unwrap_or_default();
        let answer = match self.note("versions", engine, Some(&jwt), &[&server_type, &shown]) {
            Some(e) => Err(e),
            None => Ok(self
                .versions
                .lock()
                .unwrap()
                .get(&(server_type, minecraft))
                .cloned()
                .unwrap_or_default()),
        };
        Box::pin(async move { answer })
    }
    fn follow_logs(
        &self,
        engine: Url,
        jwt: crate::manage::LogJwt,
        stack: String,
        sink: mpsc::UnboundedSender<Vec<String>>,
        connected: oneshot::Sender<()>,
        stop: watch::Receiver<bool>,
    ) -> BoxFuture<Result<()>> {
        let refusal = match self.note("follow_logs", engine, None, &[&stack]) {
            Some(e) => Some(e),
            None => self.logs_refusal.lock().unwrap().take(),
        };
        let (end_tx, end_rx) = oneshot::channel();
        if refusal.is_none() {
            self.log_streams.lock().unwrap().push(FakeLogStream {
                stack,
                sink,
                end: Some(end_tx),
                stop: stop.clone(),
            });
        }
        let mut stop = stop;
        Box::pin(async move {
            jwt(false).await?;
            if let Some(e) = refusal {
                return Err(e);
            }
            let _ = connected.send(());
            let ended = async move {
                match end_rx.await {
                    Ok(e) => e,
                    Err(_) => std::future::pending().await,
                }
            };
            tokio::select! {
                _ = stop.wait_for(|s| *s) => Ok(()),
                e = ended => Err(e),
            }
        })
    }
}

/// A log stream `FakeStack::follow_logs` opened: the test feeds and ends it.
pub(crate) struct FakeLogStream {
    pub stack: String,
    pub sink: mpsc::UnboundedSender<Vec<String>>,
    end: Option<oneshot::Sender<LauncherError>>,
    pub stop: watch::Receiver<bool>,
}

/// The player's free server `Survival` (vanilla 1.21.1) with `status`, its invite
/// `invite('F')`, at play.example.com:25570.
pub(crate) fn free_view(status: &str) -> FreeServer {
    FreeServer {
        name: "Survival".into(),
        kind: "vanilla".into(),
        // A vanilla create sends no version, so the Engine runs (and answers) `LATEST`.
        game: InviteGame {
            kind: "vanilla".into(),
            version: Some("LATEST".into()),
            ..InviteGame::default()
        },
        memory_mb: 2048,
        max_players: 10,
        status: status.into(),
        players: Some(InvitePlayers {
            online: 1,
            max: Some(10),
        }),
        address: Some("play.example.com:25570".into()),
        invite_url: Some(invite('F')),
        join_url: Some(format!(
            "perland://join?invite=https%3A%2F%2Fplay.example.com%2F{}",
            "F".repeat(43)
        )),
        created_at: "2026-10-17T00:00:00Z".into(),
        last_played_at: Some("2026-10-17T01:00:00Z".into()),
        deletion: None,
        disk: Disk {
            used_bytes: 1_000,
            limit_bytes: 10_000,
            checked_at: None,
            over: false,
        },
        ..FreeServer::default()
    }
}

/// A modpack free server as the Engine sends it: the loader in `game.type` only.
pub(crate) fn free_modrinth_view(status: &str) -> FreeServer {
    FreeServer {
        kind: "modrinth".into(),
        game: InviteGame {
            kind: "fabric".into(),
            version: Some("1.20.1".into()),
            ..InviteGame::default()
        },
        modrinth: Some(InviteModrinth {
            project_id: "1KVo5zza".into(),
            version_id: "Yp8wLY1P".into(),
        }),
        memory_mb: 6144,
        ..free_view(status)
    }
}

/// A free-server state that allows a create and holds `server`.
pub(crate) fn free_state(server: Option<FreeServer>) -> FreeServerState {
    FreeServerState {
        limits: FreeLimits {
            max_players: 10,
            memory_mb: MemoryLimits {
                vanilla: 2048,
                modded: 6144,
            },
            disk_bytes: 10_000,
            sleep_minutes: 15,
            unused_days: 30,
            warning_days: 7,
            creates_per_week: 3,
            pack: None,
            settings: None,
        },
        create: CreateAllowance {
            allowed: server.is_none(),
            reason: server.as_ref().map(|_| "free_server_exists".into()),
            retry_after: None,
        },
        server,
    }
}

/// Sodium (requested) and Fabric API (its dependency) for Fabric 1.20.1, with Mod Menu skipped
/// as part of the pack. `new_instance` makes it a plan for a new Fabric 1.21.1 instance.
pub(crate) fn sample_plan(new_instance: bool) -> InstallPlan {
    let file = |name: &str| PlannedFile {
        url: format!("https://cdn.modrinth.com/data/x/{name}"),
        file_name: name.into(),
        size: 100,
        hashes: Hashes::sha1("a".repeat(40)),
    };
    let item = |id: &str, title: &str, name: &str, reason: ItemReason| PlanItem {
        project_id: id.into(),
        title: title.into(),
        kind: ContentKind::Mod,
        version_id: format!("{id}-v"),
        version_number: "1.0".into(),
        reason,
        file: file(name),
    };
    let minecraft = if new_instance { "1.21.1" } else { "1.20.1" };
    InstallPlan {
        target: Target {
            minecraft: minecraft.into(),
            loader: Some(LoaderKind::Fabric),
        },
        new_instance: new_instance.then(|| NewInstancePlan {
            name: "Sodium".into(),
            minecraft: minecraft.into(),
            loader: Some(LoaderKind::Fabric),
        }),
        items: vec![
            item("SOD", "Sodium", "sodium.jar", ItemReason::Requested),
            item(
                "API",
                "Fabric API",
                "fabric-api.jar",
                ItemReason::Dependency {
                    of: "Sodium".into(),
                },
            ),
        ],
        skipped: vec![PlanSkip {
            project_id: "MENU".into(),
            title: "Mod Menu".into(),
            reason: SkipReason::InPack,
        }],
    }
}

/// Browse answers the test scripts. `install` records what it was asked and can be held open.
pub(crate) struct FakeBrowser {
    pub searches: Mutex<Vec<SearchQuery>>,
    pub installed: Mutex<Installed>,
    /// Each `identify` call: (game folder, whether a lockfile was passed).
    pub identified: Mutex<Vec<(PathBuf, bool)>>,
    /// What `plan` returns (none: `sample_plan` for the target it was given).
    pub plan_result: Mutex<Option<Result<InstallPlan>>>,
    pub plans: Mutex<Vec<(PlanRequest, Option<Target>)>>,
    /// Each `install` call: (game folder, file names).
    pub installs: Mutex<Vec<(PathBuf, Vec<String>)>>,
    pub install_error: Mutex<Option<LauncherError>>,
    /// While set, `install` waits for `open_install_gate`.
    pub hold_install: AtomicBool,
    install_gate: Arc<Semaphore>,
    pub image: Mutex<Option<Image>>,
    /// Modrinth project icon URLs by jar sha1, for `project_icon_url`.
    pub icon_urls: Mutex<HashMap<String, String>>,
    /// Each `project_icon_url` call's sha1.
    pub icon_lookups: Mutex<Vec<String>>,
    /// While set, `project_icon_url` fails as if offline.
    pub icon_lookup_fails: AtomicBool,
    /// What `share_lookup` knows, by sha1.
    pub share_linked: Mutex<HashMap<String, launcher_core::share::Linked>>,
    /// Each `share_lookup` call's sha1s.
    pub share_lookups: Mutex<Vec<Vec<String>>>,
    /// While set, `share_lookup` fails as if offline.
    pub share_lookup_fails: AtomicBool,
}

impl FakeBrowser {
    pub fn new() -> Arc<Self> {
        Arc::new(Self {
            searches: Mutex::new(Vec::new()),
            installed: Mutex::new(Installed::default()),
            identified: Mutex::new(Vec::new()),
            plan_result: Mutex::new(None),
            plans: Mutex::new(Vec::new()),
            installs: Mutex::new(Vec::new()),
            install_error: Mutex::new(None),
            hold_install: AtomicBool::new(false),
            install_gate: Arc::new(Semaphore::new(0)),
            image: Mutex::new(None),
            icon_urls: Mutex::new(HashMap::new()),
            icon_lookups: Mutex::new(Vec::new()),
            icon_lookup_fails: AtomicBool::new(false),
            share_linked: Mutex::new(HashMap::new()),
            share_lookups: Mutex::new(Vec::new()),
            share_lookup_fails: AtomicBool::new(false),
        })
    }

    pub fn open_install_gate(&self) {
        self.install_gate.add_permits(1);
    }
}

fn empty_page() -> SearchPage {
    SearchPage {
        hits: vec![],
        total: 0,
        offset: 0,
    }
}

impl Browser for FakeBrowser {
    fn search(&self, query: SearchQuery) -> BoxFuture<Result<SearchPage>> {
        self.searches.lock().unwrap().push(query);
        Box::pin(async { Ok(empty_page()) })
    }
    fn categories(&self, _kind: ContentKind) -> BoxFuture<Result<Vec<String>>> {
        Box::pin(async { Ok(vec!["adventure".to_string()]) })
    }
    fn project(&self, _id: String) -> BoxFuture<Result<ProjectDetail>> {
        Box::pin(async { Err(launcher_core::browse::api::not_found()) })
    }
    fn versions(
        &self,
        _id: String,
        _target: Option<Target>,
    ) -> BoxFuture<Result<Vec<VersionInfo>>> {
        Box::pin(async { Ok(vec![]) })
    }
    fn image(&self, _url: String, _kind: ImageKind) -> BoxFuture<Result<Image>> {
        let image = self.image.lock().unwrap().clone();
        Box::pin(async move {
            image.ok_or_else(|| {
                LauncherError::network(ErrorCode::ImageRefused, "That image can't be shown")
            })
        })
    }
    fn identify(
        &self,
        game_dir: PathBuf,
        managed: Option<Managed>,
    ) -> BoxFuture<Result<Installed>> {
        self.identified
            .lock()
            .unwrap()
            .push((game_dir, managed.is_some()));
        let installed = self.installed.lock().unwrap().clone();
        Box::pin(async move { Ok(installed) })
    }
    fn plan(
        &self,
        request: PlanRequest,
        target: Option<Target>,
        _installed: Installed,
    ) -> BoxFuture<Result<InstallPlan>> {
        let new = target.is_none();
        self.plans.lock().unwrap().push((request, target));
        let scripted = self.plan_result.lock().unwrap().clone();
        Box::pin(async move { scripted.unwrap_or_else(|| Ok(sample_plan(new))) })
    }
    fn install(
        &self,
        game_dir: PathBuf,
        items: Vec<PlanItem>,
        _managed: Option<Managed>,
        task: TaskId,
        sink: EventSink,
    ) -> BoxFuture<Result<Vec<String>>> {
        let names: Vec<String> = items.iter().map(|i| i.file.file_name.clone()).collect();
        self.installs
            .lock()
            .unwrap()
            .push((game_dir, names.clone()));
        let error = self.install_error.lock().unwrap().take();
        let hold = self.hold_install.load(Ordering::SeqCst);
        let gate = self.install_gate.clone();
        Box::pin(async move {
            sink(Event::Progress {
                task,
                done: 0,
                total: names.len() as u64,
                bytes: 0,
            });
            if hold {
                gate.acquire().await.expect("never closed").forget();
            }
            match error {
                Some(e) => Err(e),
                None => Ok(names),
            }
        })
    }
    fn loader_version(&self, _kind: LoaderKind, _minecraft: String) -> BoxFuture<Result<String>> {
        Box::pin(async { Ok("0.16.14".to_string()) })
    }
    fn project_icon_url(&self, sha1: String) -> BoxFuture<Result<Option<String>>> {
        self.icon_lookups.lock().unwrap().push(sha1.clone());
        let answer = if self.icon_lookup_fails.load(Ordering::SeqCst) {
            Err(LauncherError::network(ErrorCode::Offline, "offline"))
        } else {
            Ok(self.icon_urls.lock().unwrap().get(&sha1).cloned())
        };
        Box::pin(async move { answer })
    }
    fn share_lookup(
        &self,
        sha1s: Vec<String>,
    ) -> BoxFuture<Result<HashMap<String, launcher_core::share::Linked>>> {
        self.share_lookups.lock().unwrap().push(sha1s.clone());
        let answer = if self.share_lookup_fails.load(Ordering::SeqCst) {
            Err(LauncherError::network(ErrorCode::Offline, "offline"))
        } else {
            let known = self.share_linked.lock().unwrap();
            Ok(sha1s
                .iter()
                .filter_map(|s| known.get(s).map(|l| (s.clone(), l.clone())))
                .collect())
        };
        Box::pin(async move { answer })
    }
}

struct FakeGame {
    rx: oneshot::Receiver<GameExit>,
    slot: ExitSlot,
    /// Held until the game ends, like a real game's output pump.
    sink: EventSink,
}

struct FakeKill(ExitSlot);

impl Kill for FakeKill {
    fn kill(&self) {
        if let Some(tx) = self.0.lock().unwrap().take() {
            let _ = tx.send(GameExit {
                code: None,
                killed: true,
                tail: vec![],
                crash: None,
            });
        }
    }
}

impl RunningGame for FakeGame {
    fn killer(&self) -> Arc<dyn Kill> {
        Arc::new(FakeKill(self.slot.clone()))
    }
    fn wait(self: Box<Self>) -> BoxFuture<Result<GameExit>> {
        Box::pin(async move {
            let FakeGame { rx, sink, .. } = *self;
            let exit = rx
                .await
                .map_err(|_| LauncherError::game(ErrorCode::Internal, "fake game dropped"));
            drop(sink);
            exit
        })
    }
}
