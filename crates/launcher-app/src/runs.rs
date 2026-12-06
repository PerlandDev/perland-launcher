//! Play and Stop: the run state machine. A pack instance's run is `checking` while it looks for
//! an update, `asking` while the player decides on one, `queued` until it holds the install
//! slot, `syncing` while its files change, `preparing` while installing, `waking` while a
//! sleeping server it joins starts (the slot already let go), `running` while the game is up,
//! and `stopping` after a Stop that waits on a sync or a kill. A never-synced or pinned pack
//! starts at `queued`; a vanilla instance goes `queued`, `preparing`, `running`.
//! A run leaves the map (idle) with exactly one final `run_state` event carrying how it ended.
use launcher_core::telemetry::Counter;
use std::{
    collections::{HashMap, HashSet},
    sync::{Arc, Mutex},
    time::{Duration, Instant, SystemTime},
};

use launcher_core::{
    accounts::{Account, Session},
    events::{Event, EventSink},
    fsutil::write_atomic,
    instances::{unix_now, Instance, ServerAddress, ServerStatus, SourceRef, UpdatePolicy},
    last_place,
    launch::crash::{Crash, CrashCause},
    locks::InstanceLock,
    playtime,
    restore::{self, PointKind},
    server_list,
    server_wake::{Knock, Ping, WaitEnd},
    sync::{
        lockfile::PACK_FILE, manual::Scanner, origin::OriginHints, Cancel, Ensured, ManualFile,
        PendingUpdate, SyncOutcome,
    },
    ErrorCode, LauncherError, Result,
};
use tokio::{
    sync::{mpsc, oneshot},
    task::JoinHandle,
};

use crate::{
    app::{AppCore, ManualState, Run},
    continue_play::Connected,
    crash_fixes,
    dto::{PackUpdate, RunSnapshot, SyncSummary},
    events::{
        AppEvent, CrashFix, ExitInfo, Host, ProgressThrottle, RunStateKind, PROGRESS_INTERVAL,
    },
    logs::spawn_batcher,
    runner::{Runner, WAKE_LIMIT},
    servers::{apply_view, server_source},
    trust::Gate,
};

/// What a game run needs besides the instance: who plays, whether the window hides, and where
/// the game goes once it starts.
pub(crate) struct PlayArgs {
    /// The account the run was started for: checked again just before the game starts.
    pub(crate) account: Account,
    pub(crate) session: Session,
    /// When `session` passed its check (the run clock).
    pub(crate) checked_at: Instant,
    pub(crate) minimize: bool,
    pub(crate) destination: Destination,
    /// Check every game file by its hash first (the crash card's Repair).
    pub(crate) repair: bool,
}

/// Where the game goes once it starts.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Destination {
    /// The title screen; a server instance's server waits at the top of the Multiplayer list.
    Title,
    /// A server instance's own server ("Play and join"): its latest address, woken first.
    JoinOwn,
    /// Any other server (Continue), woken first when it's a sleeping Perland server.
    Join(ServerAddress),
    /// A world in `saves/` (Continue).
    World(String),
}

fn address_unknown() -> LauncherError {
    LauncherError::game(
        ErrorCode::ServerAddressUnknown,
        "Couldn't get the server address, so it isn't in the game's server list",
    )
}

/// The address a server instance's server was last put in the game's server list with, so a
/// server that moved keeps its one entry, and the name it was given, so a display name change
/// renames an entry the player never renamed (`<instance>/.perland/<LISTED_FILE>`).
const LISTED_FILE: &str = "listed-server.json";

/// What [`LISTED_FILE`] holds. Launchers before display names wrote the bare address.
#[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize)]
struct ListedRecord {
    address: ServerAddress,
    /// The entry's name as the launcher wrote it.
    #[serde(default)]
    name: Option<String>,
}

impl ListedRecord {
    fn read(bytes: &[u8]) -> Option<ListedRecord> {
        serde_json::from_slice::<ListedRecord>(bytes)
            .ok()
            .or_else(|| {
                serde_json::from_slice::<ServerAddress>(bytes)
                    .ok()
                    .map(|address| ListedRecord {
                        address,
                        name: None,
                    })
            })
    }
}

/// A run whose session was checked longer ago than this checks it again just before the game
/// starts: the run can wait a long time on "Update ready", a sync or a wake, and the game must
/// never start on a spent token. A fresher check stands, so a plain Play asks Minecraft once.
const SESSION_RECHECK: Duration = Duration::from_secs(5 * 60);

/// Play without an account that can play.
fn no_account() -> LauncherError {
    LauncherError::auth(ErrorCode::NoAccount, "Add an account before playing")
        .with_fix("Open Accounts and add one")
}

/// How long a run waits for an instance lock that a just-ended run is still letting go of.
const LOCK_WAIT: Duration = Duration::from_secs(2);

impl<R: Runner, H: Host> AppCore<R, H> {
    /// Queue a run. A server instance's game opens at the title screen with its server at the
    /// top of the Multiplayer list. Everything after this arrives as events.
    pub async fn play(self: &Arc<Self>, id: &str) -> Result<()> {
        self.play_with(id, false).await
    }

    /// Queue a run; `join: true` also connects a server instance's game to its server
    /// ("Play and join"). Everything after this arrives as events.
    pub async fn play_with(self: &Arc<Self>, id: &str, join: bool) -> Result<()> {
        let destination = if join {
            Destination::JoinOwn
        } else {
            Destination::Title
        };
        self.play_to(id, destination).await
    }

    /// Queue a run that ends at `destination`. Everything after this arrives as events.
    pub(crate) async fn play_to(
        self: &Arc<Self>,
        id: &str,
        destination: Destination,
    ) -> Result<()> {
        self.play_run(id, destination, false).await
    }

    /// The crash card's Repair: a run that checks every game file by its hash, downloads what's
    /// wrong, rebuilds a loader's patched files, and plays.
    pub async fn play_repair(self: &Arc<Self>, id: &str) -> Result<()> {
        let started = self.play_run(id, Destination::Title, true).await;
        self.counted(Counter::GameRepairs, started)
    }

    async fn play_run(
        self: &Arc<Self>,
        id: &str,
        destination: Destination,
        repair: bool,
    ) -> Result<()> {
        // `load` takes the id from the folder, so a copied instance.json can't name another one.
        let instance = self.instances.load(id).await?;
        tracing::info!(
            instance = id,
            minecraft = instance.game.minecraft.as_str(),
            loader = ?instance.game.loader.as_ref().map(|l| (l.kind, l.version.as_str())),
            ?destination,
            repair,
            "play"
        );
        // Cheap refusals first, so Play on a busy instance costs no call to Minecraft.
        self.refuse_busy(id)?;
        let account = self.active_account().await?.ok_or_else(no_account)?;
        let session = self.session_for(account.clone()).await?;
        let checked_at = self.run_clock();
        let minimize = self.settings_get().await.minimize_on_play;
        // Nothing from a server the player hasn't trusted installs: the UI shows the trust step.
        // The refusal says whether Play was to join, so the step's own Play does the same.
        let gate = self.trust_gate(&instance).await.map_err(|e| {
            if e.code == ErrorCode::ServerTrustNeeded && destination == Destination::JoinOwn {
                e.with_param("join", "true")
            } else {
                e
            }
        })?;
        let checks = gate == Gate::Open && self.checks_for_updates(&instance).await;
        self.start_run(
            id,
            instance,
            Some(PlayArgs {
                account,
                session,
                checked_at,
                minimize,
                destination,
                repair,
            }),
            checks,
        )
    }

    /// Does a run of `instance` start with an update check? Only a pack that synced before,
    /// isn't pinned and isn't held after going back: a first sync installs the newest version
    /// anyway.
    pub(crate) async fn checks_for_updates(&self, instance: &Instance) -> bool {
        instance.source != SourceRef::None
            && instance.update_policy != UpdatePolicy::Pinned
            && instance.update_hold.is_none()
            && tokio::fs::try_exists(self.instances.perland_dir(&instance.id).join(PACK_FILE))
                .await
                .unwrap_or(false)
    }

    /// Start a run. `play` is how to play, or `None` to only take the pack's update (the
    /// banner's Update).
    pub(crate) fn start_run(
        self: &Arc<Self>,
        id: &str,
        instance: Instance,
        play: Option<PlayArgs>,
        checks: bool,
    ) -> Result<()> {
        self.start_run_lifting(id, instance, play, checks, false)
    }

    /// `start_run`; with `lift_hold`, the run clears the instance's update hold once it holds
    /// the lock ("Update again"), so a run that never starts leaves the hold in place.
    pub(crate) fn start_run_lifting(
        self: &Arc<Self>,
        id: &str,
        instance: Instance,
        play: Option<PlayArgs>,
        checks: bool,
        lift_hold: bool,
    ) -> Result<()> {
        let mut runs = self.runs.lock().unwrap_or_else(|e| e.into_inner());
        Self::busy_refusal(&runs, &self.installing, id)?;
        self.logs.reset(id);
        let first = if checks {
            RunStateKind::Checking
        } else {
            RunStateKind::Queued
        };
        // Emitted under the lock, before the task exists, so the first state always comes first.
        self.emit_state(id, first, None);
        let cancel = Cancel::default();
        let update_only = play.is_none();
        let core = Arc::clone(self);
        let (run_id, run_cancel) = (id.to_string(), cancel.clone());
        let task = tokio::spawn(async move {
            core.drive(run_id, instance, play, checks, lift_hold, run_cancel)
                .await
        });
        runs.insert(
            id.to_string(),
            Run {
                phase: first,
                abort: Some(task.abort_handle()),
                killer: None,
                cancel,
                answer: None,
                offer: None,
                update_only,
                synced: None,
            },
        );
        Ok(())
    }

    /// Refuse a run of an instance that runs or is being installed into.
    fn refuse_busy(&self, id: &str) -> Result<()> {
        let runs = self.runs.lock().unwrap_or_else(|e| e.into_inner());
        Self::busy_refusal(&runs, &self.installing, id)
    }

    fn busy_refusal(
        runs: &HashMap<String, Run>,
        installing: &Mutex<HashSet<String>>,
        id: &str,
    ) -> Result<()> {
        if runs.contains_key(id) {
            return Err(LauncherError::game(
                ErrorCode::AlreadyRunning,
                "This instance is already running",
            )
            .with_param("id", id));
        }
        if installing
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .contains(id)
        {
            return Err(crate::browse::content_installing());
        }
        Ok(())
    }

    /// The session the game starts with. The account the run was started for must still be on
    /// this computer (and one the player may see), else `no_account`; a session checked more
    /// than `SESSION_RECHECK` ago is checked again online.
    async fn session_at_start(
        &self,
        account: &Account,
        session: Session,
        checked_at: Instant,
    ) -> Result<Session> {
        let current = self
            .accounts_list()
            .await?
            .accounts
            .into_iter()
            .find(|a| a.uuid == account.uuid)
            .ok_or_else(no_account)?;
        if self.run_clock().saturating_duration_since(checked_at) < SESSION_RECHECK {
            return Ok(session);
        }
        self.session_for(current).await
    }

    /// The player's answer to "Update ready": take the update, or play what's installed.
    /// Ignored unless the run is asking, so a double click is harmless.
    pub fn play_answer(&self, id: &str, update: bool) -> Result<()> {
        let mut runs = self.runs.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(run) = runs.get_mut(id) {
            if run.phase == RunStateKind::Asking {
                if let Some(answer) = run.answer.take() {
                    let _ = answer.send(update);
                }
                run.offer = None;
            }
        }
        Ok(())
    }

    /// Cancel a run that hasn't started its game, or kill a running game. A sync is asked to
    /// stop, and the run ends once it has. Unknown or idle ids are fine.
    pub fn stop(&self, id: &str) -> Result<()> {
        let mut runs = self.runs.lock().unwrap_or_else(|e| e.into_inner());
        let Some(run) = runs.get_mut(id) else {
            return Ok(());
        };
        match run.phase {
            RunStateKind::Checking
            | RunStateKind::Asking
            | RunStateKind::Queued
            | RunStateKind::Preparing
            | RunStateKind::Waking => {
                let update_only = run.update_only;
                let synced = run.synced.take();
                if let Some(abort) = run.abort.take() {
                    abort.abort();
                }
                runs.remove(id);
                self.emit_state(
                    id,
                    RunStateKind::Idle,
                    Some(ExitInfo {
                        cancelled: true,
                        update_only,
                        synced,
                        ..ExitInfo::default()
                    }),
                );
            }
            // Aborting mid-sync could leave a file write running after the lock is gone.
            RunStateKind::Syncing => {
                run.phase = RunStateKind::Stopping;
                run.cancel.cancel();
                self.emit_state(id, RunStateKind::Stopping, None);
            }
            RunStateKind::Running => {
                run.phase = RunStateKind::Stopping;
                if let Some(killer) = &run.killer {
                    killer.kill();
                }
                self.emit_state(id, RunStateKind::Stopping, None);
            }
            RunStateKind::Stopping | RunStateKind::Idle => {}
        }
        Ok(())
    }

    /// Stop everything and wait (up to `wait`) until every run has ended. Used when quitting.
    pub async fn stop_all(&self, wait: Duration) {
        let ids: Vec<String> = self
            .runs
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .keys()
            .cloned()
            .collect();
        for id in ids {
            let _ = self.stop(&id);
        }
        let deadline = tokio::time::Instant::now() + wait;
        while self.has_active_runs() && tokio::time::Instant::now() < deadline {
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
    }

    /// Count the time of every game still running, for a quit that leaves them playing: the
    /// next launcher doesn't know these games, so their time would otherwise be lost. Each is
    /// counted once; a game ending meanwhile adds nothing more.
    pub async fn record_running_playtime(&self) {
        let running: Vec<(String, Instant)> = self
            .playing_since
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .drain()
            .collect();
        for (id, started) in running {
            self.record_playtime(&id, started).await;
        }
    }

    pub fn has_active_runs(&self) -> bool {
        !self
            .runs
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .is_empty()
    }

    pub fn run_states(&self) -> Vec<RunSnapshot> {
        self.runs
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .iter()
            .map(|(id, run)| RunSnapshot {
                instance: id.clone(),
                state: run.phase,
                update: run.offer.clone(),
            })
            .collect()
    }

    pub fn log_tail(&self, id: &str) -> Vec<String> {
        self.logs.tail(id)
    }

    fn emit_state(&self, id: &str, state: RunStateKind, exit: Option<ExitInfo>) {
        self.host.emit(AppEvent::RunState {
            instance: id.to_string(),
            state,
            exit,
            update: None,
        });
    }

    /// Move a run on, unless a Stop already put it in `stopping` (it ends from there).
    /// False when it didn't move.
    fn set_phase(&self, id: &str, phase: RunStateKind) -> bool {
        let mut runs = self.runs.lock().unwrap_or_else(|e| e.into_inner());
        match runs.get_mut(id) {
            Some(run) if run.phase != RunStateKind::Stopping => {
                run.phase = phase;
                self.emit_state(id, phase, None);
                true
            }
            _ => false,
        }
    }

    /// The instance's lock. A run that just ended may still be letting go of it (a cancelled
    /// task is dropped a moment after its `idle`), so a busy lock is retried briefly.
    async fn lock_instance(&self, id: &str) -> Result<InstanceLock> {
        let dir = self.instances.perland_dir(id);
        let deadline = tokio::time::Instant::now() + LOCK_WAIT;
        loop {
            match InstanceLock::try_acquire(&dir) {
                Err(e)
                    if e.code == ErrorCode::InstanceLocked
                        && tokio::time::Instant::now() < deadline =>
                {
                    tokio::time::sleep(Duration::from_millis(20)).await
                }
                other => return other,
            }
        }
    }

    /// Check for an update and decide whether this run takes it. `auto` packs and update-only
    /// runs take it, and `ask` asks the player. A failed check is a warning: the installed
    /// version plays. A dead invite link marks the server instead (its plate says so).
    async fn decide_update(
        &self,
        id: &str,
        instance: &Instance,
        update_only: bool,
        sink: &EventSink,
    ) -> Option<PendingUpdate> {
        let update = match self
            .runner
            .find_update(instance.clone(), sink.clone())
            .await
        {
            Ok(update) => update?,
            Err(error) if error.code == ErrorCode::InviteGone => {
                // The dead-link plate says it; the installed version plays.
                self.mark_gone(id).await;
                return None;
            }
            Err(error) => {
                self.host.emit(AppEvent::Warning {
                    instance: Some(id.to_string()),
                    error,
                });
                return None;
            }
        };
        let mut offer = match server_source(instance) {
            Some((link, engine)) => self.server_offer(link, engine, &update).await,
            None => PackUpdate::from(&update),
        };
        let unattended = update_only || instance.update_policy == UpdatePolicy::Auto;
        // A server's code from outside Modrinth and CurseForge is never installed unseen, even
        // when its pack updates on its own.
        let held = server_source(instance).is_some() && offer.needs_look();
        if unattended && !held {
            return Some(update);
        }
        offer.held = unattended && held;
        let (tx, rx) = oneshot::channel();
        {
            let mut runs = self.runs.lock().unwrap_or_else(|e| e.into_inner());
            let run = runs.get_mut(id)?;
            run.phase = RunStateKind::Asking;
            run.answer = Some(tx);
            run.offer = Some(offer.clone());
            self.host.emit(AppEvent::RunState {
                instance: id.to_string(),
                state: RunStateKind::Asking,
                exit: None,
                update: Some(offer),
            });
        }
        match rx.await {
            Ok(true) => Some(update),
            _ => None,
        }
    }

    /// A server's update as the player sees it: where each file comes from, told apart with the
    /// server's mod list. Without the list nothing is assumed, so a jar inside the pack file
    /// reads as "inside the pack".
    async fn server_offer(
        &self,
        link: launcher_core::invite::InviteLink,
        engine: String,
        update: &PendingUpdate,
    ) -> PackUpdate {
        let hints = crate::dto::plain_hints(update);
        if hints.modrinth_pack {
            return PackUpdate::with_hints(update, &hints);
        }
        match self.runner.invite_mods(link, Some(engine)).await {
            Ok(mods) => PackUpdate::with_hints(update, &OriginHints::server(&mods)),
            Err(error) => {
                tracing::info!(code = ?error.code, "update summary without the mod list");
                PackUpdate::with_hints(update, &hints)
            }
        }
    }

    /// The run learned the server's invite link is dead. The run holds the instance, so the
    /// write must not be skipped as busy. A failed save only loses the plate until the next
    /// status poll, so it doesn't end the run.
    async fn mark_gone(&self, id: &str) {
        let _ = self.mark_server_gone(id, false).await;
    }

    /// A server instance's last known address. Without one, the view is asked once more (the
    /// shared copy); if there is still none, the run warns and the game starts without it.
    async fn server_address(&self, id: &str, instance: &Instance) -> Option<ServerAddress> {
        let (link, engine) = server_source(instance)?;
        if let Some(address) = instance.server.as_ref().and_then(|s| s.address.clone()) {
            return Some(address);
        }
        if let Ok(ev) = self.runner.invite_view(link, Some(engine)).await {
            // The run holds the instance, so the learned address is saved, not skipped as busy.
            if let Ok(Some(server)) = self.update_server(id, false, |s| apply_view(s, &ev)).await {
                if let Some(address) = server.address {
                    return Some(address);
                }
            }
        }
        self.host.emit(AppEvent::Warning {
            instance: Some(id.to_string()),
            error: address_unknown(),
        });
        None
    }

    /// Put the server at the top of the game's Multiplayer list. A failure is a warning: the
    /// game still starts, and the player can add the address by hand.
    async fn list_server(&self, id: &str, instance: &Instance, address: &ServerAddress) {
        let name = instance
            .server
            .as_ref()
            .map(|s| s.name.as_str())
            .filter(|n| !n.trim().is_empty())
            .unwrap_or(&instance.name);
        let record = self.instances.perland_dir(id).join(LISTED_FILE);
        let previous = tokio::fs::read(&record)
            .await
            .ok()
            .and_then(|b| ListedRecord::read(&b));
        // The names the launcher gave the entry: the one it recorded, else (a record from
        // before display names) the instance's name, which the server's name gave it.
        let ours: Vec<&str> = match previous.as_ref().and_then(|p| p.name.as_deref()) {
            Some(written) => vec![written],
            None => vec![instance.name.as_str()],
        };
        let game_dir = self.instances.game_dir(id);
        let previous_address = previous.as_ref().map(|p| &p.address);
        match server_list::ensure_listed(&game_dir, name, address, previous_address, &ours).await {
            Ok(_) => {
                let now = ListedRecord {
                    address: address.clone(),
                    name: Some(name.to_string()),
                };
                if previous.as_ref() != Some(&now) {
                    let json = serde_json::to_vec(&now).unwrap_or_default();
                    if let Err(error) = write_atomic(&record, &json).await {
                        tracing::warn!(instance = id, %error, "couldn't remember the listed server");
                    }
                }
            }
            Err(error) => {
                tracing::warn!(instance = id, %error, "server list");
                self.host.emit(AppEvent::Warning {
                    instance: Some(id.to_string()),
                    error,
                });
            }
        }
    }

    /// The sync stopped for files the player must download by hand: remember them for
    /// `manual_import`, and end the run with the list.
    async fn needs_manual(&self, id: &str, files: Vec<ManualFile>) -> ExitInfo {
        self.manual.lock().await.insert(
            id.to_string(),
            ManualState {
                total: files.len(),
                remaining: files.clone(),
                scanner: Scanner::default(),
            },
        );
        ExitInfo {
            error: Some(
                LauncherError::pack(
                    ErrorCode::ManualDownloadsNeeded,
                    format!("{} files have to be downloaded by hand", files.len()),
                )
                .with_param("count", files.len())
                .with_fix("Download them from CurseForge, then try again"),
            ),
            manual: files,
            ..ExitInfo::default()
        }
    }

    /// Core events for one run become app events tagged with the instance.
    fn run_sink(
        &self,
        id: &str,
        log_tx: mpsc::UnboundedSender<String>,
        connected: Connected,
    ) -> EventSink {
        let host = self.host.clone();
        let id = id.to_string();
        let throttle = Mutex::new(ProgressThrottle::new(PROGRESS_INTERVAL));
        Arc::new(move |event| match event {
            Event::Progress {
                task,
                done,
                total,
                bytes,
            } => {
                let admit = throttle.lock().unwrap_or_else(|e| e.into_inner()).admit(
                    &task.key,
                    done,
                    total,
                    Instant::now(),
                );
                if admit {
                    host.emit(AppEvent::Progress {
                        instance: Some(id.clone()),
                        task,
                        done,
                        total,
                        bytes,
                    });
                }
            }
            Event::Log { line } => {
                if let Some(address) = last_place::connect_line(&line) {
                    *connected.lock().unwrap_or_else(|e| e.into_inner()) =
                        Some((address, SystemTime::now()));
                }
                let _ = log_tx.send(line);
            }
            Event::Warning(error) => host.emit(AppEvent::Warning {
                instance: Some(id.clone()),
                error,
            }),
            Event::StateChanged { .. } => {}
        })
    }

    async fn drive(
        self: Arc<Self>,
        id: String,
        instance: Instance,
        play: Option<PlayArgs>,
        checks: bool,
        lift_hold: bool,
        cancel: Cancel,
    ) {
        let update_only = play.is_none();
        let ended = |info: ExitInfo| ExitInfo {
            update_only,
            ..info
        };
        let (log_tx, batcher) = spawn_batcher(id.clone(), self.host.clone(), self.logs.clone());
        let connected = Connected::default();
        let sink = self.run_sink(&id, log_tx, connected.clone());
        // Held from the update check until the run ends: the CLI or another window can't
        // change this instance's files meanwhile (spec addendum §4.2).
        let lock = match self.lock_instance(&id).await {
            Ok(lock) => Arc::new(lock),
            Err(error) => {
                return self
                    .finish(&id, ended(failed(error)), sink, batcher, None)
                    .await
            }
        };
        // A go-back that was interrupted is finished (or its leftovers cleared) before
        // anything reads the files; a half-swapped instance must not sync or launch.
        if let Err(error) = restore::recover(&self.instances, &id).await {
            return self
                .finish(&id, ended(failed(error)), sink, batcher, Some(lock))
                .await;
        }
        if lift_hold {
            if let Err(error) = self.lift_hold_locked(&id).await {
                return self
                    .finish(&id, ended(failed(error)), sink, batcher, Some(lock))
                    .await;
            }
        }
        let accept = if checks {
            let accept = self.decide_update(&id, &instance, update_only, &sink).await;
            self.set_phase(&id, RunStateKind::Queued);
            accept
        } else {
            None
        };
        let Ok(permit) = self.install_slot.clone().acquire_owned().await else {
            return;
        };
        let mut instance = instance;
        let mut synced = None;
        if instance.source != SourceRef::None {
            // Gone or stopping already (a Stop while queued): end it rather than sync.
            if !self.set_phase(&id, RunStateKind::Syncing) {
                drop(permit);
                let info = ExitInfo {
                    cancelled: true,
                    ..ExitInfo::default()
                };
                return self
                    .finish(&id, ended(info), sink, batcher, Some(lock))
                    .await;
            }
            let result = self
                .runner
                .sync(
                    lock.clone(),
                    id.clone(),
                    accept,
                    cancel.clone(),
                    sink.clone(),
                )
                .await;
            let report = match result {
                Ok(Ensured {
                    outcome: SyncOutcome::Done(report),
                    warning,
                }) => {
                    if let Some(error) = warning {
                        self.host.emit(AppEvent::Warning {
                            instance: Some(id.clone()),
                            error,
                        });
                    }
                    self.manual.lock().await.remove(&id);
                    report
                }
                Ok(Ensured {
                    outcome: SyncOutcome::NeedsManual(files),
                    ..
                }) => {
                    drop(permit);
                    let info = self.needs_manual(&id, files).await;
                    return self
                        .finish(&id, ended(info), sink, batcher, Some(lock))
                        .await;
                }
                Err(error) if error.code == ErrorCode::SyncCancelled => {
                    drop(permit);
                    let info = ExitInfo {
                        cancelled: true,
                        ..ExitInfo::default()
                    };
                    return self
                        .finish(&id, ended(info), sink, batcher, Some(lock))
                        .await;
                }
                Err(error) => {
                    drop(permit);
                    if error.code == ErrorCode::InviteGone {
                        self.mark_gone(&id).await;
                    }
                    return self
                        .finish(&id, ended(failed(error)), sink, batcher, Some(lock))
                        .await;
                }
            };
            synced = (!report.up_to_date).then(|| SyncSummary::from(&report));
            // Stop arrived once the swap had begun: the sync finished, but the player wants out.
            if cancel.is_cancelled() {
                drop(permit);
                let info = ExitInfo {
                    cancelled: true,
                    synced,
                    ..ExitInfo::default()
                };
                return self
                    .finish(&id, ended(info), sink, batcher, Some(lock))
                    .await;
            }
            // A pack update can change the game version.
            instance = match self.instances.load(&id).await {
                Ok(instance) => instance,
                Err(error) => {
                    drop(permit);
                    return self
                        .finish(&id, ended(failed(error)), sink, batcher, Some(lock))
                        .await;
                }
            };
        }
        let Some(args) = play else {
            drop(permit);
            let info = ExitInfo {
                synced,
                update_only: true,
                ..ExitInfo::default()
            };
            return self.finish(&id, info, sink, batcher, Some(lock)).await;
        };
        let address = self.server_address(&id, &instance).await;
        if let Some(address) = &address {
            self.list_server(&id, &instance, address).await;
        }
        let last_status = instance.server.as_ref().and_then(|s| s.last_status);
        let join = match &args.destination {
            Destination::JoinOwn => address.clone(),
            Destination::Join(other) => Some(other.clone()),
            Destination::Title | Destination::World(_) => None,
        };
        let world = match &args.destination {
            Destination::World(folder) => Some(folder.clone()),
            _ => None,
        };
        // A Stop that came after the sync returned (while the instance reloaded) left the run
        // `stopping`: end it here rather than start a game nobody wants.
        if !self.set_phase(&id, RunStateKind::Preparing) {
            drop(permit);
            let info = ExitInfo {
                cancelled: true,
                synced,
                ..ExitInfo::default()
            };
            return self.finish(&id, info, sink, batcher, Some(lock)).await;
        }
        let prepared = match self
            .runner
            .prepare(instance.clone(), args.repair, sink.clone())
            .await
        {
            Ok(prepared) => prepared,
            Err(error) => {
                drop(permit);
                let info = ExitInfo {
                    synced,
                    ..failed(error)
                };
                return self.finish(&id, info, sink, batcher, Some(lock)).await;
            }
        };
        // Released before any wait, so a wake never holds up another install.
        drop(permit);
        // Another server's status isn't known here: only a waker that answers is waited for.
        let wake = match &args.destination {
            Destination::JoinOwn => join.clone().map(|a| (a, last_status)),
            Destination::Join(other) => Some((other.clone(), None)),
            Destination::Title | Destination::World(_) => None,
        };
        let name = args.session.username.clone();
        if let Some((target, last)) = &wake {
            if !self
                .wake_for_join(&id, target, *last, &name, &synced, &cancel)
                .await
            {
                let info = ExitInfo {
                    cancelled: true,
                    synced,
                    ..ExitInfo::default()
                };
                return self.finish(&id, info, sink, batcher, Some(lock)).await;
            }
        } else if let (Destination::Title, Some(address)) = (&args.destination, &address) {
            if last_status == Some(ServerStatus::Sleeping) {
                self.wake_in_background(&id, address.clone(), name);
            }
        }
        // The session was checked when the run was queued; the run may have waited since.
        let session = match self
            .session_at_start(&args.account, args.session, args.checked_at)
            .await
        {
            Ok(session) => session,
            Err(error) => {
                let info = ExitInfo {
                    synced,
                    ..failed(error)
                };
                return self.finish(&id, info, sink, batcher, Some(lock)).await;
            }
        };
        let started_at = SystemTime::now();
        let played = instance.clone();
        let game = match self
            .runner
            .start(instance, prepared, session, join, world, sink.clone())
            .await
        {
            Ok(game) => game,
            Err(error) => {
                let info = ExitInfo {
                    synced,
                    ..failed(error)
                };
                return self.finish(&id, info, sink, batcher, Some(lock)).await;
            }
        };
        // Wall-clock start, for the restore point (`run_ended`).
        let restore_started = crate::restore::now_secs();
        // No `.await` between `start` returning and recording the killer, so a Stop can't slip
        // in and leave the game running with nobody holding its killer.
        {
            let mut runs = self.runs.lock().unwrap_or_else(|e| e.into_inner());
            match runs.get_mut(&id) {
                Some(run) => {
                    run.phase = RunStateKind::Running;
                    run.killer = Some(game.killer());
                    run.abort = None;
                    self.emit_state(&id, RunStateKind::Running, None);
                    self.config.telemetry.count(Counter::GameLaunches);
                    let started = self.run_clock();
                    self.playing_since
                        .lock()
                        .unwrap_or_else(|e| e.into_inner())
                        .insert(id.clone(), started);
                }
                None => {
                    game.killer().kill();
                    return;
                }
            }
        };
        // The game launched: later changes start a new restore point.
        restore::seal(&self.instances, &id).await;
        if args.minimize {
            self.host.minimize();
        }
        let info = match game.wait().await {
            Ok(exit) => {
                let (cause, fixes) = match &exit.crash {
                    Some(crash) => self.crash_card(&id, &played, crash).await,
                    None => (None, Vec::new()),
                };
                ExitInfo {
                    code: exit.code,
                    killed: exit.killed,
                    cause,
                    fixes,
                    synced,
                    ..ExitInfo::default()
                }
            }
            Err(error) => ExitInfo {
                synced,
                ..failed(error)
            },
        };
        // Every way out of a running game counts, and before `idle`, so the UI reads the new total.
        // Unless a quit that left the game playing already counted it.
        let started = self
            .playing_since
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(&id);
        let ran = match started {
            Some(started) => Some(self.record_playtime(&id, started).await),
            None => None,
        };
        self.record_place(&id, address.as_ref(), &connected, started_at)
            .await;
        let crashed = info.is_crash();
        if let Some(seconds) = ran {
            self.medals_note(crate::medals::MedalEvent::RunEnded {
                instance: id.clone(),
                version: played.game.minecraft.clone(),
                seconds,
                crashed,
                diagnosed: crashed && info.cause.is_some(),
            })
            .await;
        }
        if crashed {
            // The verdict, the version and the loader. Nothing of the log, the instance or
            // the mods it names.
            let telemetry = &self.config.telemetry;
            telemetry.count(Counter::GameCrashes);
            let loader = played
                .game
                .loader
                .as_ref()
                .and_then(|l| serde_json::to_value(l.kind).ok())
                .and_then(|v| v.as_str().map(str::to_owned))
                .unwrap_or_else(|| "vanilla".into());
            telemetry.report_crash(
                info.cause.as_ref().map(|c| c.code),
                &played.game.minecraft,
                &loader,
            );
        }
        // A game we lost track of (a wait error) didn't prove the update runs cleanly.
        restore::run_ended(
            &self.instances,
            &id,
            restore_started,
            crashed || info.error.is_some(),
        )
        .await;
        let info = ExitInfo {
            restore: crashed && self.offers_restore(&id).await,
            ..info
        };
        self.finish(&id, info, sink, batcher, Some(lock)).await;
        if args.minimize || crashed {
            self.host.restore();
        }
    }

    /// What the crash card says about `crash`, and the fixes it offers for this instance.
    async fn crash_card(
        &self,
        id: &str,
        instance: &Instance,
        crash: &Crash,
    ) -> (Option<LauncherError>, Vec<CrashFix>) {
        let mut pack_owned = HashSet::new();
        for file in crash_fixes::files_named(crash) {
            if self.refuse_managed(id, &file).await.is_err() {
                pack_owned.insert(file);
            }
        }
        let java = match crash.cause {
            CrashCause::JavaTooOld { .. } | CrashCause::JavaTooNew => {
                self.java_required(&instance.game.minecraft).await
            }
            _ => None,
        };
        let fixes = crash_fixes::fixes_for(crash, instance.java.path.is_some(), &pack_owned, java);
        tracing::info!(instance = id, cause = ?crash.code(), fixes = fixes.len(), "crash diagnosed");
        (Some(crash.error()), fixes)
    }

    /// Clear the update hold, under the run's lock. The instance is reloaded so nothing else
    /// on it changes.
    async fn lift_hold_locked(&self, id: &str) -> Result<()> {
        let mut instance = self.instances.load(id).await?;
        if instance.update_hold.take().is_some() {
            self.instances.save(&instance).await?;
        }
        Ok(())
    }

    /// The crash card offers "Go back": the point is of before an update that hasn't run
    /// cleanly since.
    async fn offers_restore(&self, id: &str) -> bool {
        restore::read(&self.instances, id, crate::restore::now_secs())
            .await
            .is_some_and(|p| p.kind == PointKind::BeforeChange && !p.clean_run_since)
    }

    /// Before the game joins the server: wake it if it sleeps, and wait until it's up (spec
    /// §5 "Waking"). The Engine's view isn't asked, since it lags behind a wake. Anything that
    /// goes wrong is a warning and the game joins anyway. False when the run was stopped.
    async fn wake_for_join(
        &self,
        id: &str,
        address: &ServerAddress,
        last: Option<ServerStatus>,
        name: &str,
        synced: &Option<SyncSummary>,
        cancel: &Cancel,
    ) -> bool {
        let wait = match self.runner.server_ping(address.clone()).await {
            Ping::Waker => match self
                .runner
                .server_knock(address.clone(), name.to_string())
                .await
            {
                Ok(Knock::Woken) => true,
                // The game connects and the player reads the server's own message.
                Ok(Knock::NotWhitelisted | Knock::NoRoom) => false,
                Err(error) => {
                    self.host.emit(AppEvent::Warning {
                        instance: Some(id.to_string()),
                        error,
                    });
                    false
                }
            },
            // Already starting, so no knock: only the wait.
            Ping::NoAnswer => last == Some(ServerStatus::Starting),
            Ping::Server => false,
        };
        if !wait {
            return true;
        }
        // A Stop while waking aborts the run, so it reports the sync from here.
        if let Some(run) = self
            .runs
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get_mut(id)
        {
            run.synced = synced.clone();
        }
        if !self.set_phase(id, RunStateKind::Waking) {
            return false;
        }
        match self
            .runner
            .server_wait(address.clone(), cancel.clone())
            .await
        {
            WaitEnd::Up => true,
            WaitEnd::Cancelled => false,
            WaitEnd::TimedOut => {
                self.host.emit(AppEvent::Warning {
                    instance: Some(id.to_string()),
                    error: wake_timed_out(address),
                });
                true
            }
            // The start failed: the game connects and the player reads the server's message.
            WaitEnd::BackToSleep => {
                self.host.emit(AppEvent::Warning {
                    instance: Some(id.to_string()),
                    error: wake_failed(address)
                        .with_detail("the server went back to sleep instead of starting"),
                });
                true
            }
        }
    }

    /// A plain Play of a sleeping server: wake it on the side, so it's starting by the time the
    /// player picks it in the Multiplayer list. Nothing waits for it, and a failure is only
    /// logged: the player hasn't asked to join yet.
    fn wake_in_background(&self, id: &str, address: ServerAddress, name: String) {
        let ping = self.runner.server_ping(address.clone());
        let runner = Arc::clone(&self.runner);
        let id = id.to_string();
        tokio::spawn(async move {
            if ping.await != Ping::Waker {
                return;
            }
            if let Err(error) = runner.server_knock(address, name).await {
                tracing::info!(instance = id.as_str(), %error, "couldn't wake the server");
            }
        });
    }

    /// Add the time since `started` to the instance's playtime. A failed write loses only this
    /// run's count, so it is logged and nothing more.
    async fn record_playtime(&self, id: &str, started: Instant) -> u64 {
        let seconds = self
            .run_clock()
            .saturating_duration_since(started)
            .as_secs();
        let now = u64::try_from(unix_now()).unwrap_or(0);
        if let Err(error) = playtime::add(&self.instances.perland_dir(id), seconds, now).await {
            tracing::warn!(instance = id, %error, "couldn't save the time played");
        }
        seconds
    }

    #[cfg(not(test))]
    fn run_clock(&self) -> Instant {
        Instant::now()
    }

    #[cfg(test)]
    fn run_clock(&self) -> Instant {
        use std::sync::atomic::Ordering;
        Instant::now() + Duration::from_secs(self.clock_ahead.load(Ordering::SeqCst))
    }

    async fn finish(
        &self,
        id: &str,
        info: ExitInfo,
        sink: EventSink,
        batcher: JoinHandle<()>,
        lock: Option<Arc<InstanceLock>>,
    ) {
        drop(sink);
        // Let the last log lines reach the UI before the idle state does.
        let _ = tokio::time::timeout(Duration::from_secs(2), batcher).await;
        // Let go of the instance before saying so: a Play right after `idle` must get the lock.
        drop(lock);
        let mut runs = self.runs.lock().unwrap_or_else(|e| e.into_inner());
        // A cancelled run was already removed and reported by `stop`. The final state goes out
        // under the lock, like `stop` does, so a Play arriving now can't report `queued` first.
        if runs.remove(id).is_some() {
            self.emit_state(id, RunStateKind::Idle, Some(info));
        }
    }
}

fn wake_failed(address: &ServerAddress) -> LauncherError {
    LauncherError::network(ErrorCode::ServerWakeFailed, "Couldn't wake the server")
        .with_param("host", &address.host)
}

/// The woken server still didn't answer after the wait.
fn wake_timed_out(address: &ServerAddress) -> LauncherError {
    wake_failed(address).with_detail(format!(
        "the server didn't answer within {} minutes of the wake",
        WAKE_LIMIT.as_secs() / 60
    ))
}

fn failed(error: LauncherError) -> ExitInfo {
    ExitInfo {
        error: Some(error),
        ..ExitInfo::default()
    }
}

#[cfg(test)]
mod tests {
    use crate::events::CrashFix;
    use std::{sync::atomic::Ordering, time::Duration};

    use launcher_core::{
        accounts::BuildKind,
        browse::compat::ContentKind,
        instances::{GameSpec, ServerAddress, ServerStatus, UpdatePolicy},
        launch::crash::{Crash, CrashCause, ModRef},
        locks::InstanceLock,
        playtime, server_list,
        server_wake::{Knock, Ping, WaitEnd},
        settings::Settings,
        sync::{lockfile, plan::Changes, Ensured, SyncOutcome, SyncReport},
        ErrorCode, LauncherError,
    };

    use super::Destination;
    use crate::{
        app::tests::{core, TestCore},
        dto::NewInstance,
        events::RunStateKind::{self, *},
        testing::{
            desired, exit, invite, manual_file, pack_instance, pending, serve, server_view,
            FakeRunner, RecordingHost,
        },
    };
    use std::sync::Arc;

    async fn ready(
        minimize: bool,
    ) -> (
        Arc<TestCore>,
        Arc<FakeRunner>,
        Arc<RecordingHost>,
        tempfile::TempDir,
    ) {
        let (core, runner, host, tmp) = core(BuildKind::Dev);
        core.settings_set(Settings {
            minimize_on_play: minimize,
            ..Settings::default()
        })
        .await
        .unwrap();
        core.account_add_offline("Steve").await.unwrap();
        for name in ["Alpha", "Beta"] {
            core.instance_create(NewInstance {
                name: name.into(),
                minecraft: "1.20.1".into(),
                loader: None,
            })
            .await
            .unwrap();
        }
        (core, runner, host, tmp)
    }

    #[tokio::test]
    async fn play_runs_through_every_state() {
        let (core, runner, host, _t) = ready(true).await;
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        assert!(core.has_active_runs());
        runner.finish("alpha", exit(Some(0)));
        host.wait_for("alpha", Idle).await;
        assert_eq!(host.states("alpha"), vec![Queued, Preparing, Running, Idle]);
        assert_eq!(host.last_exit("alpha").unwrap().code, Some(0));
        assert_eq!(host.minimized.load(Ordering::SeqCst), 1);
        assert_eq!(host.restored.load(Ordering::SeqCst), 1);
        assert!(!core.has_active_runs());
    }

    #[tokio::test]
    async fn play_needs_an_account() {
        let (core, _, _, _t) = ready(true).await;
        let uuid = core.accounts_list().await.unwrap().accounts[0].uuid.clone();
        core.account_remove(&uuid).await.unwrap();
        assert_eq!(
            core.play("alpha").await.unwrap_err().code,
            ErrorCode::NoAccount
        );
    }

    #[tokio::test]
    async fn active_offline_in_beta_plays() {
        let (core, runner, host, _t) = core(BuildKind::Beta);
        core.instance_create(NewInstance {
            name: "Alpha".into(),
            minecraft: "1.20.1".into(),
            loader: None,
        })
        .await
        .unwrap();
        let steve = launcher_core::accounts::offline_account("Steve").unwrap();
        let file = launcher_core::accounts::AccountsFile {
            active: Some(steve.uuid.clone()),
            accounts: vec![steve],
            ..Default::default()
        };
        core.accounts.lock().await.save(&file).await.unwrap();
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        let sessions = runner.started_sessions.lock().unwrap().clone();
        assert_eq!(sessions.len(), 1);
        assert_eq!(sessions[0].user_type, "legacy");
        assert_eq!(sessions[0].username, "Steve");
        assert!(
            runner.msa.calls.lock().unwrap().is_empty(),
            "no Microsoft call"
        );
        runner.finish("alpha", exit(Some(0)));
        host.wait_for("alpha", Idle).await;
    }

    /// A Release core with Alex signed in with Microsoft (token `mc-secret-token` in memory)
    /// and an instance `alpha`.
    async fn signed_in_release() -> (
        Arc<TestCore>,
        Arc<FakeRunner>,
        Arc<RecordingHost>,
        tempfile::TempDir,
    ) {
        use launcher_core::{
            accounts::{Account, Provider},
            msa::{
                minecraft::{dashed, McToken},
                secrets::save_refresh,
            },
        };
        let (core, runner, host, tmp) = core(BuildKind::Release);
        core.instance_create(NewInstance {
            name: "Alpha".into(),
            minecraft: "1.20.1".into(),
            loader: None,
        })
        .await
        .unwrap();
        let uuid = dashed("0123456789abcdef0123456789abcdef");
        core.accounts
            .lock()
            .await
            .add_microsoft(Account {
                provider: Provider::Microsoft,
                username: "Alex".into(),
                uuid: uuid.clone(),
            })
            .await
            .unwrap();
        save_refresh(&*core.msa_secrets, &uuid, "refresh-Alex").unwrap();
        core.msa_tokens.lock().unwrap().insert(
            uuid,
            (
                McToken {
                    access_token: "mc-secret-token".into(),
                    expires_at: crate::restore::now_secs() + 7200,
                },
                Some("xuid-Alex".into()),
            ),
        );
        (core, runner, host, tmp)
    }

    #[tokio::test]
    async fn play_checks_the_microsoft_session() {
        let (core, runner, host, _t) = signed_in_release().await;
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        assert_eq!(runner.msa.calls_to("profile").len(), 1);
        let sessions = runner.started_sessions.lock().unwrap().clone();
        assert_eq!(sessions.len(), 1);
        assert_eq!(sessions[0].user_type, "msa");
        assert_eq!(sessions[0].access_token, "mc-secret-token");
        assert_eq!(
            sessions[0].client_id.as_deref(),
            Some(crate::testing::MS_CLIENT_ID)
        );
        runner.finish("alpha", exit(Some(0)));
        host.wait_for("alpha", Idle).await;
    }

    #[tokio::test]
    async fn play_refuses_when_the_check_fails() {
        let (core, runner, host, _t) = signed_in_release().await;
        runner
            .msa
            .profiles
            .lock()
            .unwrap()
            .push_back(Err(LauncherError::network(
                ErrorCode::HostUnreachable,
                "Couldn't reach Minecraft",
            )));
        assert_eq!(
            core.play("alpha").await.unwrap_err().code,
            ErrorCode::HostUnreachable
        );
        assert!(host.states("alpha").is_empty());
        assert!(runner.started_sessions.lock().unwrap().is_empty());
    }

    /// Spec "Tests": every way into a game refuses without an account that can play, before
    /// any run is queued or any session reaches the runner.
    #[tokio::test]
    async fn every_play_entry_point_needs_an_account_that_can_play() {
        for build in [BuildKind::Release, BuildKind::Beta] {
            let (core, runner, host, _t) = core(build);
            core.instance_create(NewInstance {
                name: "Alpha".into(),
                minecraft: "1.20.1".into(),
                loader: None,
            })
            .await
            .unwrap();
            let join = ServerAddress::new("play.example.com", 25565).unwrap();
            let answers = [
                ("play", core.play("alpha").await),
                ("play_with", core.play_with("alpha", true).await),
                (
                    "play_to(join)",
                    core.play_to("alpha", Destination::Join(join)).await,
                ),
                ("play_continue", core.play_continue("alpha").await),
                ("play_repair", core.play_repair("alpha").await),
            ];
            for (entry, answer) in answers {
                assert_eq!(
                    answer.unwrap_err().code,
                    ErrorCode::NoAccount,
                    "{entry}, {build:?}"
                );
            }
            assert!(host.states("alpha").is_empty(), "no run was queued");
            assert!(runner.started_sessions.lock().unwrap().is_empty());
            assert!(runner.msa.calls.lock().unwrap().is_empty());
        }
    }

    /// Play on an instance that runs (or is being installed into) is refused before the
    /// online session check, so it costs no call to Minecraft.
    #[tokio::test]
    async fn a_busy_instance_is_refused_before_the_session_check() {
        let (core, runner, host, _t) = signed_in_release().await;
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        assert_eq!(runner.msa.calls_to("profile").len(), 1);
        assert_eq!(
            core.play("alpha").await.unwrap_err().code,
            ErrorCode::AlreadyRunning
        );
        assert_eq!(runner.msa.calls_to("profile").len(), 1, "no second check");
        runner.finish("alpha", exit(Some(0)));
        host.wait_for("alpha", Idle).await;

        core.installing.lock().unwrap().insert("alpha".into());
        assert_eq!(
            core.play("alpha").await.unwrap_err().code,
            ErrorCode::ContentInstalling
        );
        assert_eq!(runner.msa.calls_to("profile").len(), 1, "no check either");
    }

    /// The session was checked when the run was queued; an account removed while the run
    /// waited (here on "Update ready") must not start the game.
    #[tokio::test]
    async fn an_account_removed_while_the_run_waits_never_starts_the_game() {
        let (core, runner, host, _t) = signed_in_release().await;
        let id = pack(&core, UpdatePolicy::Ask).await;
        offer(&runner, &id);
        core.play(&id).await.unwrap();
        host.wait_for(&id, Asking).await;
        let uuid = core.accounts_list().await.unwrap().accounts[0].uuid.clone();
        core.account_remove(&uuid).await.unwrap();
        core.play_answer(&id, false).unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Idle).await;
        let error = host.last_exit(&id).unwrap().error.expect("the run failed");
        assert_eq!(error.code, ErrorCode::NoAccount);
        assert!(runner.started_sessions.lock().unwrap().is_empty());
    }

    /// A run that waited long (here an hour on "Update ready") checks the session again just
    /// before the game starts, so it never starts on a spent Minecraft token.
    #[tokio::test]
    async fn a_run_that_waited_long_checks_the_session_again() {
        use launcher_core::msa::minecraft::McToken;
        let (core, runner, host, _t) = signed_in_release().await;
        let id = pack(&core, UpdatePolicy::Ask).await;
        offer(&runner, &id);
        core.play(&id).await.unwrap();
        host.wait_for(&id, Asking).await;
        assert_eq!(runner.msa.calls_to("profile").len(), 1);
        // An hour went by: the token kept in memory has ten minutes left.
        core.clock_ahead.store(3600, Ordering::SeqCst);
        let uuid = core.accounts_list().await.unwrap().accounts[0].uuid.clone();
        core.msa_tokens.lock().unwrap().insert(
            uuid,
            (
                McToken {
                    access_token: "mc-secret-token".into(),
                    expires_at: crate::restore::now_secs() + 600,
                },
                Some("xuid-Alex".into()),
            ),
        );
        core.play_answer(&id, false).unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert_eq!(runner.msa.calls_to("refresh").len(), 1, "a fresh token");
        assert_eq!(runner.msa.calls_to("profile").len(), 2, "checked again");
        let sessions = runner.started_sessions.lock().unwrap().clone();
        assert_eq!(sessions.len(), 1);
        assert_eq!(sessions[0].access_token, "mc-Alex");
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    /// The same wait, cut short by a failed check at spawn: the run ends with that error and
    /// the game never starts.
    #[tokio::test]
    async fn a_failed_check_before_the_game_starts_ends_the_run() {
        let (core, runner, host, _t) = signed_in_release().await;
        let id = pack(&core, UpdatePolicy::Ask).await;
        offer(&runner, &id);
        core.play(&id).await.unwrap();
        host.wait_for(&id, Asking).await;
        core.clock_ahead.store(3600, Ordering::SeqCst);
        runner
            .msa
            .profiles
            .lock()
            .unwrap()
            .push_back(Err(LauncherError::network(
                ErrorCode::HostUnreachable,
                "Couldn't reach Minecraft",
            )));
        core.play_answer(&id, false).unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Idle).await;
        let error = host.last_exit(&id).unwrap().error.expect("the run failed");
        assert_eq!(error.code, ErrorCode::HostUnreachable);
        assert!(runner.started_sessions.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn access_token_is_redacted_in_game_log() {
        let (core, runner, host, _t) = signed_in_release().await;
        *runner.start_lines.lock().unwrap() =
            vec!["[INFO] Setting user: Alex, token mc-secret-token".into()];
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        runner.finish("alpha", exit(Some(0)));
        host.wait_for("alpha", Idle).await;
        let kept = core.log_tail("alpha");
        assert_eq!(kept, vec!["[INFO] Setting user: Alex, token <redacted>"]);
        assert!(host
            .log_lines("alpha")
            .iter()
            .all(|l| !l.contains("mc-secret-token")));
    }

    #[tokio::test]
    async fn same_instance_cannot_run_twice() {
        let (core, runner, host, _t) = ready(true).await;
        core.play("alpha").await.unwrap();
        assert_eq!(
            core.play("alpha").await.unwrap_err().code,
            ErrorCode::AlreadyRunning
        );
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        core.stop("alpha").unwrap();
        host.wait_for("alpha", Idle).await;
    }

    #[tokio::test]
    async fn stop_while_queued_cancels_without_touching_the_slot() {
        let (core, runner, host, _t) = ready(true).await;
        core.play("alpha").await.unwrap();
        host.wait_for("alpha", Preparing).await; // alpha holds the install slot
        core.play("beta").await.unwrap(); // beta waits for it
        core.stop("beta").unwrap();
        assert_eq!(host.states("beta"), vec![Queued, Idle]);
        assert!(host.last_exit("beta").unwrap().cancelled);
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        core.stop("alpha").unwrap();
        host.wait_for("alpha", Idle).await;
    }

    #[tokio::test]
    async fn stop_while_preparing_releases_the_slot() {
        let (core, runner, host, _t) = ready(true).await;
        core.play("alpha").await.unwrap();
        host.wait_for("alpha", Preparing).await;
        core.stop("alpha").unwrap();
        assert!(host.last_exit("alpha").unwrap().cancelled);
        core.play("beta").await.unwrap();
        host.wait_for("beta", Preparing).await;
        runner.open_gate(1);
        host.wait_for("beta", Running).await;
        core.stop("beta").unwrap();
        host.wait_for("beta", Idle).await;
    }

    #[tokio::test]
    async fn stop_while_running_kills_the_game() {
        let (core, runner, host, _t) = ready(true).await;
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        core.stop("alpha").unwrap();
        core.stop("alpha").unwrap(); // a second click is harmless
        host.wait_for("alpha", Idle).await;
        assert_eq!(
            host.states("alpha"),
            vec![Queued, Preparing, Running, Stopping, Idle]
        );
        let exit = host.last_exit("alpha").unwrap();
        assert!(exit.killed && !exit.is_crash());
    }

    #[tokio::test]
    async fn two_instances_run_side_by_side() {
        let (core, runner, host, _t) = ready(false).await;
        core.play("alpha").await.unwrap();
        core.play("beta").await.unwrap();
        runner.open_gate(2);
        host.wait_for("alpha", Running).await;
        host.wait_for("beta", Running).await;
        let mut states = core.run_states();
        states.sort_by(|a, b| a.instance.cmp(&b.instance));
        assert_eq!(states.len(), 2);
        assert!(states.iter().all(|s| s.state == Running));
        runner.finish("alpha", exit(Some(0)));
        runner.finish("beta", exit(Some(0)));
        host.wait_for("alpha", Idle).await;
        host.wait_for("beta", Idle).await;
    }

    #[tokio::test]
    async fn prepare_failure_ends_in_idle_with_the_error() {
        let (core, runner, host, _t) = ready(true).await;
        *runner.prepare_error.lock().unwrap() =
            Some(LauncherError::network(ErrorCode::Offline, "offline"));
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Idle).await;
        let exit = host.last_exit("alpha").unwrap();
        assert_eq!(exit.error.unwrap().code, ErrorCode::Offline);
        assert_eq!(host.minimized.load(Ordering::SeqCst), 0);
        assert!(!core.has_active_runs());
    }

    #[tokio::test]
    async fn a_finished_game_adds_its_playtime() {
        let (core, runner, host, _t) = ready(false).await;
        let perland = core.instances.perland_dir("alpha");
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        core.clock_ahead.store(90, Ordering::SeqCst); // a 90 s game, without waiting for it
        runner.finish("alpha", exit(Some(0)));
        host.wait_for("alpha", Idle).await;
        let played = playtime::read(&perland).await;
        assert!((90..100).contains(&played.seconds), "{played:?}");
        assert!(played.last_played > 0);
        // A game the player stops counts too, added to what was there.
        core.clock_ahead.store(0, Ordering::SeqCst);
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for_nth("alpha", Running, 2).await;
        core.clock_ahead.store(30, Ordering::SeqCst);
        core.stop("alpha").unwrap();
        host.wait_for_nth("alpha", Idle, 2).await;
        let played = playtime::read(&perland).await;
        assert!((120..130).contains(&played.seconds), "{played:?}");
    }

    #[tokio::test]
    async fn quitting_while_games_keep_playing_counts_their_time_once() {
        let (core, runner, host, _t) = ready(false).await;
        let perland = core.instances.perland_dir("alpha");
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        core.clock_ahead.store(60, Ordering::SeqCst);
        core.record_running_playtime().await;
        let played = playtime::read(&perland).await;
        assert!((60..70).contains(&played.seconds), "{played:?}");
        // Had the app stayed open after all, the game's end doesn't count the same time again.
        core.clock_ahead.store(90, Ordering::SeqCst);
        runner.finish("alpha", exit(Some(0)));
        host.wait_for("alpha", Idle).await;
        assert_eq!(playtime::read(&perland).await.seconds, played.seconds);
    }

    #[tokio::test]
    async fn a_game_that_never_started_adds_nothing() {
        let (core, runner, host, _t) = ready(false).await;
        *runner.prepare_error.lock().unwrap() =
            Some(LauncherError::network(ErrorCode::Offline, "offline"));
        core.clock_ahead.store(90, Ordering::SeqCst);
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Idle).await;
        let perland = core.instances.perland_dir("alpha");
        assert_eq!(playtime::read(&perland).await.seconds, 0);
        assert!(!perland.join("playtime.json").exists());
    }

    #[tokio::test]
    async fn crash_brings_the_window_back() {
        let (core, runner, host, _t) = ready(false).await;
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        runner.finish(
            "alpha",
            launcher_core::launch::GameExit {
                code: Some(1),
                killed: false,
                tail: vec![],
                crash: Some(Crash {
                    cause: CrashCause::OutOfMemory,
                    detail: "java.lang.OutOfMemoryError: Java heap space".into(),
                }),
            },
        );
        host.wait_for("alpha", Idle).await;
        assert_eq!(host.minimized.load(Ordering::SeqCst), 0);
        assert_eq!(host.restored.load(Ordering::SeqCst), 1);
        let exit = host.last_exit("alpha").unwrap();
        let cause = exit.cause.unwrap();
        assert_eq!(cause.code, ErrorCode::CrashOutOfMemory);
        assert_eq!(
            cause.detail.as_deref(),
            Some("java.lang.OutOfMemoryError: Java heap space")
        );
        assert_eq!(exit.fixes, [CrashFix::MoreMemory]);
    }

    #[tokio::test]
    async fn a_crash_is_counted_and_reported_as_its_verdict_only() {
        let (core, runner, host, _t) = ready(false).await;
        core.telemetry().force_on();
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        runner.finish(
            "alpha",
            launcher_core::launch::GameExit {
                code: Some(1),
                killed: false,
                tail: vec!["[main/ERROR]: Steve lost connection to play.example.com".into()],
                crash: Some(Crash {
                    cause: CrashCause::OutOfMemory,
                    detail: "java.lang.OutOfMemoryError: Java heap space".into(),
                }),
            },
        );
        host.wait_for("alpha", Idle).await;
        let state = core.telemetry().snapshot();
        assert_eq!(state.counters()["game_launches"], 1);
        assert_eq!(state.counters()["game_crashes"], 1);
        let report = serde_json::to_value(&state.reports()[0]).unwrap();
        assert_eq!(
            report,
            serde_json::json!({
                "kind": "game_crash",
                "message": "The game crashed",
                "code": "crash_out_of_memory",
                "context": { "minecraft": "1.20.1", "loader": "vanilla" },
                "count": 1
            })
        );
        assert_eq!(state.reports().len(), 1);
    }

    #[tokio::test]
    async fn a_crash_names_the_mod_and_offers_to_turn_it_off() {
        let (core, runner, host, _t) = ready(false).await;
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        let module = ModRef {
            id: "create".into(),
            name: Some("Create".into()),
            file: Some("create.jar".into()),
        };
        runner.finish(
            "alpha",
            launcher_core::launch::GameExit {
                code: Some(1),
                killed: false,
                tail: vec![],
                crash: Some(Crash {
                    cause: CrashCause::ModFailed { module },
                    detail: String::new(),
                }),
            },
        );
        host.wait_for("alpha", Idle).await;
        let exit = host.last_exit("alpha").unwrap();
        assert!(exit.is_crash());
        assert_eq!(exit.cause.unwrap().params["mod"], "Create");
        assert_eq!(
            exit.fixes,
            [CrashFix::DisableMod {
                file: "create.jar".into(),
                name: "Create".into()
            }]
        );
    }

    #[tokio::test]
    async fn an_unknown_crash_has_no_cause_or_fixes() {
        let (core, runner, host, _t) = ready(false).await;
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        runner.finish("alpha", exit(Some(1)));
        host.wait_for("alpha", Idle).await;
        let exit = host.last_exit("alpha").unwrap();
        assert!(exit.is_crash());
        assert_eq!(exit.cause, None);
        assert!(exit.fixes.is_empty());
    }

    #[tokio::test]
    async fn play_repair_prepares_with_repair() {
        let (core, runner, host, _t) = ready(false).await;
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        runner.finish("alpha", exit(Some(0)));
        host.wait_for("alpha", Idle).await;
        core.play_repair("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for_nth("alpha", Running, 2).await;
        assert_eq!(*runner.repairs.lock().unwrap(), [false, true]);
    }

    #[tokio::test]
    async fn busy_instances_refuse_changes() {
        let (core, runner, host, _t) = ready(true).await;
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        assert_eq!(
            core.instance_rename("alpha", "New").await.unwrap_err().code,
            ErrorCode::InstanceBusy
        );
        assert_eq!(
            core.instance_delete("alpha").await.unwrap_err().code,
            ErrorCode::InstanceBusy
        );
        let mut changed = core.instances.load("alpha").await.unwrap();
        changed.java.memory_mb = 8192;
        assert_eq!(
            core.instance_update(changed).await.unwrap_err().code,
            ErrorCode::InstanceBusy
        );
        runner.finish("alpha", exit(Some(0)));
        host.wait_for("alpha", Idle).await;
        core.instance_rename("alpha", "New").await.unwrap();
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_finished_runs_idle_is_reported_before_the_next_runs_queued() {
        let (core, runner, host, _t) = ready(false).await;
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        *host.idle_delay.lock().unwrap() = Some(Duration::from_millis(300));
        runner.finish("alpha", exit(Some(0)));
        // The moment the run is gone (or, once fixed, once its idle is out), Play again.
        while core.has_active_runs() {
            tokio::time::sleep(Duration::from_millis(1)).await;
        }
        core.play("alpha").await.unwrap();
        // Only the prefix is pinned: the second run's drive task may already have emitted Preparing.
        let states = host.states("alpha");
        assert_eq!(&states[..5], &[Queued, Preparing, Running, Idle, Queued]);
        core.stop("alpha").unwrap();
    }

    #[tokio::test]
    async fn a_running_instances_mods_can_be_added_but_not_toggled_or_removed() {
        let (core, runner, host, tmp) = ready(true).await;
        // Only an instance with a loader takes mods.
        let mut alpha = core.instances.load("alpha").await.unwrap();
        alpha.game.loader = Some(launcher_core::instances::LoaderSpec {
            kind: launcher_core::meta::loaders::LoaderKind::Fabric,
            version: "0.16.14".into(),
        });
        core.instances.save(&alpha).await.unwrap();
        let jar = |name: &str| {
            let path = tmp.path().join(name);
            std::fs::write(&path, b"jar").unwrap();
            path
        };
        core.mods_add("alpha", vec![jar("sodium.jar")])
            .await
            .unwrap();
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        assert_eq!(
            core.mod_set_enabled("alpha", "sodium.jar", false)
                .await
                .unwrap_err()
                .code,
            ErrorCode::InstanceBusy
        );
        assert_eq!(
            core.mod_remove("alpha", "sodium.jar")
                .await
                .unwrap_err()
                .code,
            ErrorCode::InstanceBusy
        );
        // A new jar doesn't touch loaded files; it applies on the next Play.
        let list = core
            .mods_add("alpha", vec![jar("lithium.jar")])
            .await
            .unwrap();
        assert_eq!(list.mods.len(), 2);
        assert!(list.mods.iter().all(|m| m.enabled));
        runner.finish("alpha", exit(Some(0)));
        host.wait_for("alpha", Idle).await;
        let list = core
            .mod_set_enabled("alpha", "sodium.jar", false)
            .await
            .unwrap();
        assert!(list.iter().any(|m| !m.enabled));
        core.mod_remove("alpha", "sodium.jar.disabled")
            .await
            .unwrap();
    }

    #[tokio::test]
    async fn a_running_instances_packs_cannot_be_removed() {
        let (core, runner, host, _t) = ready(true).await;
        let packs = core.instances.game_dir("alpha").join("resourcepacks");
        std::fs::create_dir_all(&packs).unwrap();
        std::fs::write(packs.join("Faithful.zip"), b"zip").unwrap();
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        assert_eq!(
            core.content_remove("alpha", ContentKind::ResourcePack, "Faithful.zip")
                .await
                .unwrap_err()
                .code,
            ErrorCode::InstanceBusy
        );
        assert!(packs.join("Faithful.zip").is_file());
        runner.finish("alpha", exit(Some(0)));
        host.wait_for("alpha", Idle).await;
        let list = core
            .content_remove("alpha", ContentKind::ResourcePack, "Faithful.zip")
            .await
            .unwrap();
        assert!(list.is_empty());
    }

    #[tokio::test]
    async fn game_logs_are_batched_and_kept_for_log_tail() {
        let (core, runner, host, _t) = ready(true).await;
        *runner.start_lines.lock().unwrap() = vec!["[INFO] one".into(), "[INFO] two".into()];
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        runner.finish("alpha", exit(Some(0)));
        host.wait_for("alpha", Idle).await;
        assert_eq!(host.log_lines("alpha"), vec!["[INFO] one", "[INFO] two"]);
        assert_eq!(core.log_tail("alpha"), vec!["[INFO] one", "[INFO] two"]);
        // The lines arrive before the idle event.
        let events = host.events.lock().unwrap();
        let log_at = events
            .iter()
            .position(|e| matches!(e, crate::AppEvent::Log { .. }))
            .unwrap();
        let idle_at = events
            .iter()
            .position(|e| {
                matches!(
                    e,
                    crate::AppEvent::RunState {
                        state: RunStateKind::Idle,
                        ..
                    }
                )
            })
            .unwrap();
        assert!(log_at < idle_at);
    }

    #[tokio::test]
    async fn progress_is_throttled_but_keeps_the_ends() {
        let (core, runner, host, _t) = ready(true).await;
        *runner.progress_steps.lock().unwrap() = 100;
        core.play("alpha").await.unwrap();
        host.wait_for("alpha", Preparing).await;
        tokio::time::sleep(Duration::from_millis(20)).await;
        assert_eq!(
            host.progress_count("alpha"),
            2,
            "first and last of 101 updates"
        );
        core.stop("alpha").unwrap();
    }

    #[tokio::test]
    async fn a_copied_instance_with_the_wrong_id_plays_as_its_folder() {
        let (core, _runner, host, _t) = ready(true).await;
        let mut copied = core.instances.load("beta").await.unwrap();
        copied.id = "alpha".into();
        std::fs::write(
            core.instances.instance_dir("beta").join("instance.json"),
            serde_json::to_vec_pretty(&copied).unwrap(),
        )
        .unwrap();
        core.play("beta").await.unwrap();
        host.wait_for("beta", Preparing).await;
        assert!(core.has_active_runs());
        core.stop("beta").unwrap();
    }

    #[tokio::test]
    async fn stop_all_waits_for_every_run() {
        let (core, runner, host, _t) = ready(true).await;
        core.play("alpha").await.unwrap();
        core.play("beta").await.unwrap();
        // Both wait for the one permit; either may take it first.
        runner.open_gate(1);
        let deadline = tokio::time::Instant::now() + Duration::from_secs(5);
        let (running, waiting) = loop {
            if host.states("alpha").contains(&Running) {
                break ("alpha", "beta");
            }
            if host.states("beta").contains(&Running) {
                break ("beta", "alpha");
            }
            assert!(
                tokio::time::Instant::now() < deadline,
                "neither run started"
            );
            tokio::time::sleep(Duration::from_millis(2)).await;
        };
        core.stop_all(Duration::from_secs(2)).await;
        assert!(!core.has_active_runs());
        assert!(host.last_exit(running).unwrap().killed);
        assert!(host.last_exit(waiting).unwrap().cancelled);
    }

    /// A pack instance "Sky" (id `sky`) that synced 1.0.3 before, with `policy`.
    async fn pack(core: &TestCore, policy: UpdatePolicy) -> String {
        let installed = desired("1.0.3", vec![]);
        let mut instance = pack_instance(core, "Sky", Some(&installed)).await;
        instance.update_policy = policy;
        core.instances.save(&instance).await.unwrap();
        instance.id
    }

    fn offer(runner: &FakeRunner, id: &str) {
        runner
            .updates
            .lock()
            .unwrap()
            .insert(id.to_string(), Ok(Some(pending("1.0.3", "1.0.4"))));
    }

    fn lock_of(core: &TestCore, id: &str) -> launcher_core::Result<InstanceLock> {
        InstanceLock::try_acquire(&core.instances.perland_dir(id))
    }

    #[tokio::test]
    async fn a_pack_checks_then_syncs_then_plays() {
        let (core, runner, host, _t) = ready(true).await;
        let id = pack(&core, UpdatePolicy::Ask).await;
        core.play(&id).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert_eq!(
            host.states(&id),
            vec![Checking, Queued, Syncing, Preparing, Running]
        );
        assert_eq!(*runner.syncs.lock().unwrap(), vec![(id.clone(), None)]);
        runner.finish(&id, exit(Some(0)));
        host.wait_for(&id, Idle).await;
        assert!(
            host.last_exit(&id).unwrap().synced.is_none(),
            "nothing changed"
        );
    }

    #[tokio::test]
    async fn ask_waits_for_the_player_and_takes_the_update() {
        let (core, runner, host, _t) = ready(true).await;
        let id = pack(&core, UpdatePolicy::Ask).await;
        offer(&runner, &id);
        core.play(&id).await.unwrap();
        host.wait_for(&id, Asking).await;
        assert_eq!(host.last_update(&id).unwrap().to_version, "1.0.4");
        let snapshot = core.run_states();
        assert_eq!(
            snapshot[0].update.as_ref().unwrap().from_version.as_deref(),
            Some("1.0.3"),
            "a reloaded UI can show the dialog again"
        );
        assert!(
            runner.syncs.lock().unwrap().is_empty(),
            "nothing syncs before the answer"
        );
        core.play_answer(&id, true).unwrap();
        core.play_answer(&id, true).unwrap(); // a second click is harmless
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert_eq!(
            host.states(&id),
            vec![Checking, Asking, Queued, Syncing, Preparing, Running]
        );
        assert_eq!(
            *runner.syncs.lock().unwrap(),
            vec![(id.clone(), Some("1.0.4".to_string()))]
        );
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn playing_the_installed_version_skips_the_update() {
        let (core, runner, host, _t) = ready(true).await;
        let id = pack(&core, UpdatePolicy::Ask).await;
        offer(&runner, &id);
        core.play(&id).await.unwrap();
        host.wait_for(&id, Asking).await;
        core.play_answer(&id, false).unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert_eq!(*runner.syncs.lock().unwrap(), vec![(id.clone(), None)]);
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn auto_takes_updates_without_asking_and_pinned_never_checks() {
        let (core, runner, host, _t) = ready(true).await;
        let id = pack(&core, UpdatePolicy::Auto).await;
        offer(&runner, &id);
        core.play(&id).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert_eq!(
            host.states(&id),
            vec![Checking, Queued, Syncing, Preparing, Running]
        );
        assert_eq!(runner.syncs.lock().unwrap()[0].1.as_deref(), Some("1.0.4"));
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;

        let mut pinned = core.instances.load(&id).await.unwrap();
        pinned.update_policy = UpdatePolicy::Pinned;
        core.instances.save(&pinned).await.unwrap();
        let checks = runner.checks.load(Ordering::SeqCst);
        core.play(&id).await.unwrap();
        runner.open_gate(1);
        host.wait_for_nth(&id, Running, 2).await;
        assert_eq!(
            runner.checks.load(Ordering::SeqCst),
            checks,
            "pinned never checks"
        );
        let states = host.states(&id);
        assert_eq!(
            &states[states.len() - 4..],
            &[Queued, Syncing, Preparing, Running]
        );
        core.stop(&id).unwrap();
        host.wait_for_nth(&id, Idle, 2).await;
    }

    #[tokio::test]
    async fn stop_while_asking_cancels_without_syncing() {
        let (core, runner, host, _t) = ready(true).await;
        let id = pack(&core, UpdatePolicy::Ask).await;
        offer(&runner, &id);
        core.play(&id).await.unwrap();
        host.wait_for(&id, Asking).await;
        core.stop(&id).unwrap();
        assert_eq!(host.states(&id), vec![Checking, Asking, Idle]);
        assert!(host.last_exit(&id).unwrap().cancelled);
        assert!(runner.syncs.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn stopping_an_update_only_run_says_it_was_one() {
        let (core, runner, host, _t) = ready(true).await;
        let id = pack(&core, UpdatePolicy::Ask).await;
        offer(&runner, &id);
        runner.hold_sync.store(true, Ordering::SeqCst);
        // The banner's Update: checking, then queued/syncing. Stop while it is still checking
        // or queued must say it was an update-only run.
        core.pack_update(&id).await.unwrap();
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
        let exit = host.last_exit(&id).unwrap();
        assert!(exit.cancelled);
        assert!(
            exit.update_only,
            "an update-only run stays update-only when stopped"
        );

        core.play(&id).await.unwrap();
        host.wait_for(&id, Asking).await;
        core.stop(&id).unwrap();
        host.wait_for_nth(&id, Idle, 2).await;
        assert!(
            !host.last_exit(&id).unwrap().update_only,
            "Play is not update-only"
        );
    }

    #[tokio::test]
    async fn a_failed_check_warns_and_plays_the_installed_version() {
        let (core, runner, host, _t) = ready(true).await;
        let id = pack(&core, UpdatePolicy::Ask).await;
        runner.updates.lock().unwrap().insert(
            id.clone(),
            Err(LauncherError::network(
                ErrorCode::UpdateCheckFailed,
                "Couldn't check for updates",
            )),
        );
        core.play(&id).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert!(host.warnings().contains(&ErrorCode::UpdateCheckFailed));
        assert_eq!(*runner.syncs.lock().unwrap(), vec![(id.clone(), None)]);
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn stop_while_syncing_waits_for_the_sync_to_stop() {
        let (core, runner, host, _t) = ready(true).await;
        let id = pack(&core, UpdatePolicy::Ask).await;
        runner.hold_sync.store(true, Ordering::SeqCst);
        core.play(&id).await.unwrap();
        host.wait_for(&id, Syncing).await;
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
        assert_eq!(
            host.states(&id),
            vec![Checking, Queued, Syncing, Stopping, Idle]
        );
        assert!(host.last_exit(&id).unwrap().cancelled);
        assert!(runner.prepared.lock().unwrap().is_empty());
        lock_of(&core, &id).expect("released once the sync stopped");
    }

    #[tokio::test]
    async fn a_stop_that_lands_after_the_sync_returned_never_starts_the_game() {
        let (core, runner, host, _t) = ready(true).await;
        let id = pack(&core, UpdatePolicy::Ask).await;
        runner.hold_sync.store(true, Ordering::SeqCst);
        core.play(&id).await.unwrap();
        host.wait_for(&id, Syncing).await;
        // A Stop the sync never saw: it came once the sync had already returned.
        core.runs.lock().unwrap().get_mut(&id).unwrap().phase = Stopping;
        runner.open_sync_gate(1);
        runner.open_gate(1);
        host.wait_for(&id, Idle).await;
        assert!(host.last_exit(&id).unwrap().cancelled);
        assert!(runner.prepared.lock().unwrap().is_empty());
        assert!(!host.states(&id).contains(&Running));
    }

    #[tokio::test]
    async fn blocked_files_end_the_run_with_the_manual_list() {
        let (core, runner, host, _t) = ready(true).await;
        let id = pack(&core, UpdatePolicy::Ask).await;
        runner.sync_results.lock().unwrap().push_back(Ok(Ensured {
            outcome: SyncOutcome::NeedsManual(vec![manual_file("optifine.jar", b"optifine")]),
            warning: None,
        }));
        core.play(&id).await.unwrap();
        host.wait_for(&id, Idle).await;
        let exit = host.last_exit(&id).unwrap();
        let error = exit.error.clone().unwrap();
        assert_eq!(error.code, ErrorCode::ManualDownloadsNeeded);
        assert_eq!(error.params["count"], "1");
        assert_eq!(exit.manual.len(), 1);
        assert!(!exit.is_crash());
        assert!(core.manual.lock().await.contains_key(&id));
    }

    #[tokio::test]
    async fn the_lock_is_held_from_check_to_game_exit() {
        let (core, runner, host, _t) = ready(true).await;
        let id = pack(&core, UpdatePolicy::Ask).await;
        offer(&runner, &id);
        core.play(&id).await.unwrap();
        host.wait_for(&id, Asking).await;
        assert_eq!(
            lock_of(&core, &id).unwrap_err().code,
            ErrorCode::InstanceLocked
        );
        core.play_answer(&id, false).unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert_eq!(
            lock_of(&core, &id).unwrap_err().code,
            ErrorCode::InstanceLocked
        );
        runner.finish(&id, exit(Some(0)));
        host.wait_for(&id, Idle).await;
        lock_of(&core, &id).expect("free once the game exited");
    }

    #[tokio::test]
    async fn a_locked_instance_ends_the_run_with_instance_locked() {
        let (core, runner, host, _t) = ready(true).await;
        let id = pack(&core, UpdatePolicy::Ask).await;
        let _cli = lock_of(&core, &id).unwrap(); // the CLI is syncing it
        core.play(&id).await.unwrap();
        host.wait_for(&id, Idle).await; // after the short retry
        assert_eq!(
            host.last_exit(&id).unwrap().error.unwrap().code,
            ErrorCode::InstanceLocked
        );
        assert!(runner.syncs.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn play_again_right_after_a_cancel_gets_the_lock() {
        let (core, runner, host, _t) = ready(true).await;
        let id = pack(&core, UpdatePolicy::Ask).await;
        offer(&runner, &id);
        core.play(&id).await.unwrap();
        host.wait_for(&id, Asking).await;
        core.stop(&id).unwrap();
        core.play(&id).await.unwrap(); // the cancelled task may still hold the lock
        host.wait_for_nth(&id, Asking, 2).await;
        core.stop(&id).unwrap();
    }

    #[tokio::test]
    async fn a_pack_update_that_changes_the_game_prepares_the_new_version() {
        let (core, runner, host, _t) = ready(true).await;
        let id = pack(&core, UpdatePolicy::Ask).await;
        *runner.sync_game.lock().unwrap() = Some(GameSpec {
            minecraft: "1.21.1".into(),
            loader: None,
        });
        core.play(&id).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert_eq!(runner.prepared.lock().unwrap()[0].minecraft, "1.21.1");
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn sync_results_reach_the_exit_and_warnings_reach_the_ui() {
        let (core, runner, host, _t) = ready(true).await;
        let id = pack(&core, UpdatePolicy::Ask).await;
        runner.sync_results.lock().unwrap().push_back(Ok(Ensured {
            outcome: SyncOutcome::Done(SyncReport {
                up_to_date: false,
                changes: Changes {
                    from_version: Some("1.0.3".into()),
                    to_version: "1.0.4".into(),
                    added: vec!["JEI".into()],
                    updated: vec![],
                    removed: vec![],
                },
                kept_modified: vec!["config/a.toml".into()],
                game_changed: false,
                set_aside: vec![],
            }),
            warning: Some(
                LauncherError::network(ErrorCode::UpdateDownloadFailed, "x")
                    .with_param("version", "1.0.3"),
            ),
        }));
        core.play(&id).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        runner.finish(&id, exit(Some(0)));
        host.wait_for(&id, Idle).await;
        let synced = host.last_exit(&id).unwrap().synced.unwrap();
        assert_eq!((synced.to_version.as_str(), synced.added), ("1.0.4", 1));
        assert_eq!(synced.kept_modified, vec!["config/a.toml".to_string()]);
        assert!(host.warnings().contains(&ErrorCode::UpdateDownloadFailed));
    }

    /// A server instance from invite A that installed 1.0.4 before.
    async fn server(core: &TestCore, runner: &FakeRunner) -> String {
        serve(runner, &invite('A'), Ok(server_view("survival")));
        let id = core.join_add(&invite('A'), Some(true)).await.unwrap().id;
        lockfile::save_pack(&core.instances.perland_dir(&id), &desired("1.0.4", vec![]))
            .await
            .unwrap();
        id
    }

    fn address() -> Option<ServerAddress> {
        ServerAddress::new("play.example.com", 25566)
    }

    /// The game's Multiplayer list for instance `id`, as `(name, ip)`.
    fn listed(core: &TestCore, id: &str) -> Vec<(String, String)> {
        match std::fs::read(core.instances.game_dir(id).join(server_list::FILE_NAME)) {
            Ok(bytes) => server_list::entries(&bytes).unwrap(),
            Err(_) => Vec::new(),
        }
    }

    fn survival() -> Vec<(String, String)> {
        vec![("survival".into(), "play.example.com:25566".into())]
    }

    #[tokio::test]
    async fn a_server_run_updates_without_asking_and_lists_the_server() {
        let (core, runner, host, _t) = ready(true).await;
        let id = server(&core, &runner).await;
        runner
            .updates
            .lock()
            .unwrap()
            .insert(id.clone(), Ok(Some(pending("1.0.4", "1.0.5"))));
        core.play(&id).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert_eq!(
            host.states(&id),
            vec![Checking, Queued, Syncing, Preparing, Running],
            "asking never happens"
        );
        assert_eq!(runner.syncs.lock().unwrap()[0].1.as_deref(), Some("1.0.5"));
        assert_eq!(
            *runner.started_joins.lock().unwrap(),
            vec![None],
            "the game opens at the title screen"
        );
        assert_eq!(listed(&core, &id), survival());
        assert!(!host.warnings().contains(&ErrorCode::ServerListFailed));
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn play_and_join_connects_to_the_server() {
        let (core, runner, host, _t) = ready(true).await;
        let id = server(&core, &runner).await;
        core.play_with(&id, true).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert_eq!(*runner.started_joins.lock().unwrap(), vec![address()]);
        assert_eq!(listed(&core, &id), survival(), "listed for next time too");
        assert!(!host.warnings().contains(&ErrorCode::ServerAddressUnknown));
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    /// A server instance whose saved status is `status`.
    async fn server_with(core: &TestCore, runner: &FakeRunner, status: ServerStatus) -> String {
        let id = server(core, runner).await;
        core.update_server(&id, false, |s| {
            s.as_mut().unwrap().last_status = Some(status)
        })
        .await
        .unwrap();
        id
    }

    async fn notified(notify: &tokio::sync::Notify) {
        tokio::time::timeout(Duration::from_secs(5), notify.notified())
            .await
            .expect("notified within 5 s");
    }

    fn steve_knock() -> Vec<(ServerAddress, String)> {
        vec![(address().unwrap(), "Steve".into())]
    }

    #[tokio::test]
    async fn waking_follows_preparing_and_releases_the_install_slot() {
        let (core, runner, host, _t) = ready(true).await;
        let id = server_with(&core, &runner, ServerStatus::Sleeping).await;
        *runner.ping_answer.lock().unwrap() = Ping::Waker;
        runner.hold_wait.store(true, Ordering::SeqCst);
        core.play_with(&id, true).await.unwrap();
        runner.open_gate(1);
        notified(&runner.waiting).await;
        // The wait doesn't hold the install slot: another instance gets to install meanwhile.
        core.play("alpha").await.unwrap();
        host.wait_for("alpha", Preparing).await;
        assert!(runner.started_joins.lock().unwrap().is_empty());
        runner.open_wait_gate(1);
        host.wait_for(&id, Running).await;
        assert_eq!(
            host.states(&id),
            vec![Checking, Queued, Syncing, Preparing, Waking, Running]
        );
        assert_eq!(*runner.knocks.lock().unwrap(), steve_knock());
        assert_eq!(*runner.waits.lock().unwrap(), vec![address().unwrap()]);
        assert_eq!(*runner.started_joins.lock().unwrap(), vec![address()]);
        core.stop("alpha").unwrap();
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
        host.wait_for("alpha", Idle).await;
    }

    async fn a_refusal_skips_the_wait(answer: Knock) {
        let (core, runner, host, _t) = ready(true).await;
        let id = server_with(&core, &runner, ServerStatus::Sleeping).await;
        *runner.ping_answer.lock().unwrap() = Ping::Waker;
        *runner.knock_answer.lock().unwrap() = Ok(answer);
        core.play_with(&id, true).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert_eq!(
            host.states(&id),
            vec![Checking, Queued, Syncing, Preparing, Running],
            "the game connects and the player reads the server's message"
        );
        assert_eq!(*runner.knocks.lock().unwrap(), steve_knock());
        assert!(runner.waits.lock().unwrap().is_empty());
        assert_eq!(*runner.started_joins.lock().unwrap(), vec![address()]);
        assert!(!host.warnings().contains(&ErrorCode::ServerWakeFailed));
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn waking_skips_the_wait_when_not_whitelisted() {
        a_refusal_skips_the_wait(Knock::NotWhitelisted).await;
    }

    #[tokio::test]
    async fn waking_skips_the_wait_on_no_room() {
        a_refusal_skips_the_wait(Knock::NoRoom).await;
    }

    #[tokio::test]
    async fn a_starting_server_that_doesn_t_answer_is_waited_for() {
        let (core, runner, host, _t) = ready(true).await;
        let id = server_with(&core, &runner, ServerStatus::Starting).await;
        *runner.ping_answer.lock().unwrap() = Ping::NoAnswer;
        core.play_with(&id, true).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert_eq!(
            host.states(&id),
            vec![Checking, Queued, Syncing, Preparing, Waking, Running]
        );
        assert_eq!(*runner.pings.lock().unwrap(), vec![address().unwrap()]);
        assert!(runner.knocks.lock().unwrap().is_empty(), "no knock");
        assert_eq!(*runner.waits.lock().unwrap(), vec![address().unwrap()]);
        assert_eq!(*runner.started_joins.lock().unwrap(), vec![address()]);
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn an_online_server_that_doesn_t_answer_is_joined_at_once() {
        let (core, runner, host, _t) = ready(true).await;
        let id = server_with(&core, &runner, ServerStatus::Online).await;
        core.play_with(&id, true).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert!(!host.states(&id).contains(&Waking));
        assert!(runner.knocks.lock().unwrap().is_empty());
        assert!(runner.waits.lock().unwrap().is_empty());
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn waking_times_out_and_starts_the_game() {
        let (core, runner, host, _t) = ready(true).await;
        let id = server_with(&core, &runner, ServerStatus::Sleeping).await;
        *runner.ping_answer.lock().unwrap() = Ping::Waker;
        *runner.wait_answer.lock().unwrap() = WaitEnd::TimedOut;
        core.play_with(&id, true).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert_eq!(
            host.states(&id),
            vec![Checking, Queued, Syncing, Preparing, Waking, Running]
        );
        assert_eq!(*runner.started_joins.lock().unwrap(), vec![address()]);
        assert!(host.warnings().contains(&ErrorCode::ServerWakeFailed));
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn a_server_back_to_sleep_warns_and_starts_the_game() {
        let (core, runner, host, _t) = ready(true).await;
        let id = server_with(&core, &runner, ServerStatus::Sleeping).await;
        *runner.ping_answer.lock().unwrap() = Ping::Waker;
        *runner.wait_answer.lock().unwrap() = WaitEnd::BackToSleep;
        core.play_with(&id, true).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert_eq!(
            host.states(&id),
            vec![Checking, Queued, Syncing, Preparing, Waking, Running],
            "the game connects and the player reads the server's own message"
        );
        assert_eq!(*runner.started_joins.lock().unwrap(), vec![address()]);
        assert!(host.warnings().contains(&ErrorCode::ServerWakeFailed));
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[test]
    fn the_wake_timeout_names_the_wait_limit() {
        let error = super::wake_timed_out(&ServerAddress {
            host: "play.example".into(),
            port: 25565,
        });
        assert!(error
            .detail
            .as_deref()
            .is_some_and(|d| d.contains("within 5 minutes")));
    }

    #[tokio::test]
    async fn stop_during_waking_cancels_the_run() {
        let (core, runner, host, _t) = ready(true).await;
        let id = server_with(&core, &runner, ServerStatus::Sleeping).await;
        *runner.ping_answer.lock().unwrap() = Ping::Waker;
        runner.hold_wait.store(true, Ordering::SeqCst);
        core.play_with(&id, true).await.unwrap();
        runner.open_gate(1);
        notified(&runner.waiting).await;
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
        assert_eq!(
            host.states(&id),
            vec![Checking, Queued, Syncing, Preparing, Waking, Idle]
        );
        assert!(host.last_exit(&id).unwrap().cancelled);
        tokio::time::sleep(Duration::from_millis(50)).await;
        assert!(runner.started_joins.lock().unwrap().is_empty());
        // The instance is free again.
        runner.hold_wait.store(false, Ordering::SeqCst);
        core.play_with(&id, true).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        core.stop(&id).unwrap();
        host.wait_for_nth(&id, Idle, 2).await;
    }

    #[tokio::test]
    async fn stop_during_waking_keeps_the_sync_summary() {
        let (core, runner, host, _t) = ready(true).await;
        let id = server_with(&core, &runner, ServerStatus::Sleeping).await;
        runner.sync_results.lock().unwrap().push_back(Ok(Ensured {
            outcome: SyncOutcome::Done(SyncReport {
                up_to_date: false,
                changes: Changes {
                    from_version: Some("1.0.4".into()),
                    to_version: "1.0.5".into(),
                    added: vec!["JEI".into()],
                    updated: vec![],
                    removed: vec![],
                },
                kept_modified: vec![],
                game_changed: false,
                set_aside: vec![],
            }),
            warning: None,
        }));
        *runner.ping_answer.lock().unwrap() = Ping::Waker;
        runner.hold_wait.store(true, Ordering::SeqCst);
        core.play_with(&id, true).await.unwrap();
        runner.open_gate(1);
        notified(&runner.waiting).await;
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
        let exit = host.last_exit(&id).unwrap();
        assert!(exit.cancelled);
        let synced = exit
            .synced
            .expect("the update the run took is still reported");
        assert_eq!((synced.to_version.as_str(), synced.added), ("1.0.5", 1));
        assert!(runner.started_joins.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn a_failed_knock_warns_and_starts_the_game() {
        let (core, runner, host, _t) = ready(true).await;
        let id = server_with(&core, &runner, ServerStatus::Sleeping).await;
        *runner.ping_answer.lock().unwrap() = Ping::Waker;
        *runner.knock_answer.lock().unwrap() = Err(LauncherError::network(
            ErrorCode::ServerWakeFailed,
            "Couldn't wake the server",
        ));
        core.play_with(&id, true).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert!(host.warnings().contains(&ErrorCode::ServerWakeFailed));
        assert!(!host.states(&id).contains(&Waking));
        assert!(runner.waits.lock().unwrap().is_empty());
        assert_eq!(*runner.started_joins.lock().unwrap(), vec![address()]);
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn plain_play_of_a_sleeping_server_knocks_without_waiting() {
        let (core, runner, host, _t) = ready(true).await;
        let id = server_with(&core, &runner, ServerStatus::Sleeping).await;
        *runner.ping_answer.lock().unwrap() = Ping::Waker;
        // The knock never returns: the game must not wait for it.
        runner.hold_knock.store(true, Ordering::SeqCst);
        core.play(&id).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        notified(&runner.knocked).await;
        assert_eq!(*runner.knocks.lock().unwrap(), steve_knock());
        assert_eq!(
            host.states(&id),
            vec![Checking, Queued, Syncing, Preparing, Running]
        );
        assert!(runner.waits.lock().unwrap().is_empty());
        assert_eq!(*runner.started_joins.lock().unwrap(), vec![None]);
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn plain_play_of_an_online_server_wakes_nothing() {
        let (core, runner, host, _t) = ready(true).await;
        let id = server_with(&core, &runner, ServerStatus::Online).await;
        *runner.ping_answer.lock().unwrap() = Ping::Waker;
        core.play(&id).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        tokio::time::sleep(Duration::from_millis(50)).await;
        assert!(runner.pings.lock().unwrap().is_empty());
        assert!(runner.knocks.lock().unwrap().is_empty());
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn plain_instances_never_wake() {
        let (core, runner, host, _t) = ready(true).await;
        *runner.ping_answer.lock().unwrap() = Ping::Waker;
        core.play_with("alpha", true).await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        assert!(runner.pings.lock().unwrap().is_empty());
        assert!(runner.knocks.lock().unwrap().is_empty());
        assert!(runner.waits.lock().unwrap().is_empty());
        core.stop("alpha").unwrap();
        host.wait_for("alpha", Idle).await;
    }

    #[tokio::test]
    async fn the_players_servers_stay_and_a_second_play_adds_no_copy() {
        let (core, runner, host, _t) = ready(true).await;
        let id = server(&core, &runner).await;
        let game = core.instances.game_dir(&id);
        server_list::ensure_listed(
            &game,
            "Mine",
            &ServerAddress::new("a.example.com", 25565).unwrap(),
            None,
            &[],
        )
        .await
        .unwrap();
        for n in 1..=2 {
            core.play(&id).await.unwrap();
            runner.open_gate(1);
            host.wait_for_nth(&id, Running, n).await;
            core.stop(&id).unwrap();
            host.wait_for_nth(&id, Idle, n).await;
        }
        assert_eq!(
            listed(&core, &id),
            vec![
                ("survival".into(), "play.example.com:25566".into()),
                ("Mine".into(), "a.example.com:25565".into()),
            ]
        );
    }

    #[tokio::test]
    async fn a_server_that_moved_keeps_its_one_entry() {
        let (core, runner, host, _t) = ready(true).await;
        let id = server(&core, &runner).await;
        core.play(&id).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
        let moved = ServerAddress::new("play.example.com", 25570);
        core.update_server(&id, false, |s| s.as_mut().unwrap().address = moved.clone())
            .await
            .unwrap();
        core.play(&id).await.unwrap();
        runner.open_gate(1);
        host.wait_for_nth(&id, Running, 2).await;
        assert_eq!(
            listed(&core, &id),
            vec![("survival".into(), "play.example.com:25570".into())]
        );
        core.stop(&id).unwrap();
        host.wait_for_nth(&id, Idle, 2).await;
    }

    #[tokio::test]
    async fn a_new_display_name_renames_the_entry_the_launcher_wrote() {
        let (core, runner, host, _t) = ready(true).await;
        let id = server(&core, &runner).await;
        core.play(&id).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
        core.update_server(&id, false, |s| {
            s.as_mut().unwrap().name = "Survival con los panas".into()
        })
        .await
        .unwrap();
        core.play(&id).await.unwrap();
        runner.open_gate(1);
        host.wait_for_nth(&id, Running, 2).await;
        assert_eq!(
            listed(&core, &id),
            vec![(
                "Survival con los panas".into(),
                "play.example.com:25566".into()
            )]
        );
        core.stop(&id).unwrap();
        host.wait_for_nth(&id, Idle, 2).await;
    }

    #[tokio::test]
    async fn an_entry_the_player_renamed_keeps_its_name() {
        let (core, runner, host, _t) = ready(true).await;
        let id = server(&core, &runner).await;
        let game = core.instances.game_dir(&id);
        // A launcher from before display names: the bare address as the record.
        server_list::ensure_listed(&game, "Friday night", &address().unwrap(), None, &[])
            .await
            .unwrap();
        let record = core.instances.perland_dir(&id).join(super::LISTED_FILE);
        std::fs::create_dir_all(record.parent().unwrap()).unwrap();
        std::fs::write(&record, serde_json::to_vec(&address().unwrap()).unwrap()).unwrap();
        core.update_server(&id, false, |s| {
            s.as_mut().unwrap().name = "Survival con los panas".into()
        })
        .await
        .unwrap();
        core.play(&id).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert_eq!(
            listed(&core, &id),
            vec![("Friday night".into(), "play.example.com:25566".into())]
        );
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn a_damaged_server_list_warns_and_the_game_still_starts() {
        let (core, runner, host, _t) = ready(true).await;
        let id = server(&core, &runner).await;
        let file = core.instances.game_dir(&id).join(server_list::FILE_NAME);
        std::fs::create_dir_all(file.parent().unwrap()).unwrap();
        std::fs::write(&file, b"junk").unwrap();
        core.play(&id).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert!(host.warnings().contains(&ErrorCode::ServerListFailed));
        assert_eq!(std::fs::read(&file).unwrap(), b"junk", "never overwritten");
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn no_known_address_warns_and_lists_nothing() {
        let (core, runner, host, _t) = ready(true).await;
        let mut portless = server_view("survival");
        portless.view.address.port = 0;
        serve(&runner, &invite('A'), Ok(portless));
        let id = core.join_add(&invite('A'), Some(true)).await.unwrap().id;
        core.play_with(&id, true).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert_eq!(*runner.started_joins.lock().unwrap(), vec![None]);
        assert!(host.warnings().contains(&ErrorCode::ServerAddressUnknown));
        assert!(listed(&core, &id).is_empty());
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn an_address_learned_while_playing_is_listed_and_saved() {
        let (core, runner, host, _t) = ready(true).await;
        let mut portless = server_view("survival");
        portless.view.address.port = 0;
        serve(&runner, &invite('A'), Ok(portless));
        let id = core.join_add(&invite('A'), Some(true)).await.unwrap().id;
        assert!(core
            .instances
            .load(&id)
            .await
            .unwrap()
            .server
            .unwrap()
            .address
            .is_none());
        // The owner set the port since.
        serve(&runner, &invite('A'), Ok(server_view("survival")));
        core.play(&id).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert_eq!(listed(&core, &id), survival());
        assert!(!host.warnings().contains(&ErrorCode::ServerAddressUnknown));
        assert_eq!(
            core.instances
                .load(&id)
                .await
                .unwrap()
                .server
                .unwrap()
                .address,
            address(),
            "saved although the run holds the instance"
        );
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn a_failed_check_plays_the_installed_version_and_still_lists() {
        let (core, runner, host, _t) = ready(true).await;
        let id = server(&core, &runner).await;
        runner.updates.lock().unwrap().insert(
            id.clone(),
            Err(LauncherError::network(
                ErrorCode::UpdateCheckFailed,
                "offline",
            )),
        );
        core.play(&id).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert!(host.warnings().contains(&ErrorCode::UpdateCheckFailed));
        assert_eq!(*runner.syncs.lock().unwrap(), vec![(id.clone(), None)]);
        assert_eq!(listed(&core, &id), survival());
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn a_dead_link_plays_the_installed_version_and_raises_the_plate() {
        let (core, runner, host, _t) = ready(true).await;
        let id = server(&core, &runner).await;
        runner.updates.lock().unwrap().insert(
            id.clone(),
            Err(LauncherError::pack(ErrorCode::InviteGone, "gone")),
        );
        core.play(&id).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert!(
            !host.warnings().contains(&ErrorCode::InviteGone),
            "the plate says it, not a toast"
        );
        assert!(core.instances.load(&id).await.unwrap().server.unwrap().gone);
        assert_eq!(*runner.syncs.lock().unwrap(), vec![(id.clone(), None)]);
        assert_eq!(listed(&core, &id), survival(), "the last known address");
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn a_never_synced_server_whose_pack_fails_ends_the_run_with_it() {
        let (core, runner, host, _t) = ready(true).await;
        serve(&runner, &invite('A'), Ok(server_view("survival")));
        let id = core.join_add(&invite('A'), Some(true)).await.unwrap().id;
        runner
            .sync_results
            .lock()
            .unwrap()
            .push_back(Err(LauncherError::pack(ErrorCode::InviteGone, "gone")));
        core.play(&id).await.unwrap();
        host.wait_for(&id, Idle).await;
        assert_eq!(
            host.states(&id)[0],
            Queued,
            "nothing installed yet, so nothing to check"
        );
        assert_eq!(
            host.last_exit(&id).unwrap().error.unwrap().code,
            ErrorCode::InviteGone
        );
        assert!(core.instances.load(&id).await.unwrap().server.unwrap().gone);
        assert!(runner.prepared.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn a_join_destination_joins_that_address() {
        let (core, runner, host, _t) = ready(true).await;
        let hub = ServerAddress::new("hub.example.org", 25565).unwrap();
        *runner.ping_answer.lock().unwrap() = Ping::Waker;
        core.play_to("alpha", Destination::Join(hub.clone()))
            .await
            .unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        assert_eq!(
            *runner.started_joins.lock().unwrap(),
            vec![Some(hub.clone())]
        );
        assert_eq!(*runner.started_worlds.lock().unwrap(), vec![None]);
        assert_eq!(*runner.pings.lock().unwrap(), vec![hub.clone()]);
        assert_eq!(
            runner.knocks.lock().unwrap()[0].0,
            hub,
            "a sleeping server wakes"
        );
        core.stop("alpha").unwrap();
        host.wait_for("alpha", Idle).await;
    }

    #[tokio::test]
    async fn a_world_destination_opens_the_world() {
        let (core, runner, host, _t) = ready(true).await;
        core.play_to("alpha", Destination::World("Mundo".into()))
            .await
            .unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        assert_eq!(
            *runner.started_worlds.lock().unwrap(),
            vec![Some("Mundo".to_string())]
        );
        assert_eq!(*runner.started_joins.lock().unwrap(), vec![None]);
        assert!(runner.pings.lock().unwrap().is_empty());
        core.stop("alpha").unwrap();
        host.wait_for("alpha", Idle).await;
    }

    #[tokio::test]
    async fn plain_instances_never_join() {
        let (core, runner, host, _t) = ready(true).await;
        core.play("alpha").await.unwrap();
        runner.open_gate(1);
        host.wait_for("alpha", Running).await;
        assert_eq!(*runner.started_joins.lock().unwrap(), vec![None]);
        assert!(!host.warnings().contains(&ErrorCode::ServerAddressUnknown));
        assert!(listed(&core, "alpha").is_empty());
        core.stop("alpha").unwrap();
        host.wait_for("alpha", Idle).await;
    }

    // The trust step at Play, and updates that wait for the player.

    /// A pending server update that adds `mods/custom.jar` from inside the pack file.
    fn custom_update() -> launcher_core::sync::PendingUpdate {
        use launcher_core::sync::plan::{ChangedFile, FileChange, FileFrom};
        let mut update = pending("1.0.4", "1.0.5");
        update.files = vec![
            ChangedFile {
                name: "custom.jar".into(),
                path: "mods/custom.jar".into(),
                change: FileChange::Added,
                from: FileFrom::InPack,
            },
            ChangedFile {
                name: "Sodium".into(),
                path: "mods/sodium.jar".into(),
                change: FileChange::Updated,
                from: FileFrom::Host("cdn.modrinth.com".into()),
            },
        ];
        update
    }

    #[tokio::test]
    async fn an_untrusted_server_never_installs_until_the_player_trusts_it() {
        let (core, runner, host, _t) = ready(true).await;
        serve(&runner, &invite('A'), Ok(server_view("survival")));
        let id = core.join_add(&invite('A'), None).await.unwrap().id;
        let refused = core.play(&id).await.unwrap_err();
        assert_eq!(refused.code, ErrorCode::ServerTrustNeeded);
        assert_eq!(refused.params.get("id"), Some(&id));
        assert_eq!(refused.params.get("join"), None);
        let joining = core.play_with(&id, true).await.unwrap_err();
        assert_eq!(joining.params.get("join").map(String::as_str), Some("true"));
        assert!(host.states(&id).is_empty(), "no run started");
        assert!(runner.syncs.lock().unwrap().is_empty(), "nothing synced");
        assert_eq!(
            core.pack_update(&id).await.unwrap_err().code,
            ErrorCode::ServerTrustNeeded
        );

        let trusted = core.instance_trust_set(&id, false).await.unwrap();
        assert_eq!(trusted.update_policy, UpdatePolicy::Ask);
        core.play(&id).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert_eq!(runner.syncs.lock().unwrap().len(), 1);
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn an_untrusted_server_out_of_reach_plays_only_what_is_installed() {
        let (core, runner, host, _t) = ready(true).await;
        serve(&runner, &invite('A'), Ok(server_view("survival")));
        let id = core.join_add(&invite('A'), None).await.unwrap().id;
        // Never synced and unreachable: the view's error, and nothing runs.
        serve(
            &runner,
            &invite('A'),
            Err(LauncherError::network(ErrorCode::Offline, "offline")),
        );
        assert_eq!(core.play(&id).await.unwrap_err().code, ErrorCode::Offline);
        // Installed before (a launcher without the trust step): that version plays, unchecked.
        lockfile::save_pack(&core.instances.perland_dir(&id), &desired("1.0.4", vec![]))
            .await
            .unwrap();
        runner
            .updates
            .lock()
            .unwrap()
            .insert(id.clone(), Ok(Some(pending("1.0.4", "1.0.5"))));
        core.play(&id).await.unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert_eq!(host.states(&id)[0], Queued, "no update check");
        assert_eq!(
            runner.syncs.lock().unwrap()[0].1,
            None,
            "the installed version"
        );
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn an_automatic_update_with_code_from_outside_the_catalogues_waits_for_the_player() {
        use crate::testing::serve_mods;
        use launcher_core::{invite::ModSource, sync::origin::FileOrigin};
        let (core, runner, host, _t) = ready(true).await;
        let id = server(&core, &runner).await;
        serve_mods(
            &runner,
            &invite('A'),
            &[("custom.jar", ModSource::Uploaded)],
        );
        runner
            .updates
            .lock()
            .unwrap()
            .insert(id.clone(), Ok(Some(custom_update())));
        core.play(&id).await.unwrap();
        host.wait_for(&id, Asking).await;
        let offer = host.last_update(&id).unwrap();
        assert!(offer.held, "auto, but held for this update");
        assert_eq!(offer.files[0].origin, FileOrigin::Uploaded);
        assert!(offer.files[0].needs_look);
        assert_eq!(offer.files[1].origin, FileOrigin::Modrinth);
        core.play_answer(&id, true).unwrap();
        runner.open_gate(1);
        host.wait_for(&id, Running).await;
        assert_eq!(runner.syncs.lock().unwrap()[0].1.as_deref(), Some("1.0.5"));
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn without_the_mod_list_a_jar_inside_the_pack_waits_too() {
        use launcher_core::sync::origin::FileOrigin;
        let (core, runner, host, _t) = ready(true).await;
        let id = server(&core, &runner).await;
        runner
            .updates
            .lock()
            .unwrap()
            .insert(id.clone(), Ok(Some(custom_update())));
        core.play(&id).await.unwrap();
        host.wait_for(&id, Asking).await;
        let offer = host.last_update(&id).unwrap();
        assert!(offer.held);
        assert_eq!(offer.files[0].origin, FileOrigin::Pack);
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }

    #[tokio::test]
    async fn a_server_that_asks_shows_where_files_come_from_without_holding() {
        let (core, runner, host, _t) = ready(true).await;
        let id = server(&core, &runner).await;
        core.instance_trust_set(&id, false).await.unwrap();
        runner
            .updates
            .lock()
            .unwrap()
            .insert(id.clone(), Ok(Some(pending("1.0.4", "1.0.5"))));
        core.play(&id).await.unwrap();
        host.wait_for(&id, Asking).await;
        let offer = host.last_update(&id).unwrap();
        assert!(!offer.held, "asking is the player's own choice here");
        assert_eq!(offer.files.len(), 1);
        core.stop(&id).unwrap();
        host.wait_for(&id, Idle).await;
    }
}
