//! A server's modpack managed from the launcher (server-managed modpacks spec §6.2-6.6): on an
//! instance that joins a server the player runs, the Mods tab reads the server's pack and the
//! player's Mod Studio draft, stages adds and removals onto that draft, undoes them, and applies
//! the draft (publish, then deploy). Every write goes through the team's JWT, one at a time per
//! instance. Nothing here installs a mod on this computer: after Apply, the instance's next Play
//! syncs to the server's new pack like any server instance.
use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration, Instant},
};

use launcher_core::{
    instances::{Instance, ServerManage},
    perland::{Apply, PackDraft, PackMods, PackOp},
    ErrorCode, LauncherError, Result,
};

use crate::{
    app::AppCore,
    dto::{ServerPackApplied, ServerPackChange, ServerPackMod, ServerPackOther, ServerPackView},
    events::Host,
    manage::{signed_out, studio_mismatch, StudioAnswer, StudioCall},
    runner::Runner,
    servers::server_source,
};

/// How long "not the player's server" is believed before Your servers is asked again.
const NOT_OWNED_FOR: Duration = Duration::from_secs(10 * 60);

/// Per instance: the write lock, and when the launcher last learned it isn't the player's.
/// Also what only this launcher knows about the draft: which of its mods the Engine added for
/// which others (its draft view marks every mod as asked for), and a commit whose deploy failed.
#[derive(Default)]
pub(crate) struct PackState {
    writes: HashMap<String, Arc<tokio::sync::Mutex<()>>>,
    not_owned: HashMap<String, Instant>,
    /// Per instance: a dependency's metafile and the mods that need it.
    deps: HashMap<String, HashMap<String, Vec<String>>>,
    /// Per instance: a published commit the server hasn't taken.
    undeployed: HashMap<String, String>,
}

fn empty_draft() -> LauncherError {
    LauncherError::network(
        ErrorCode::PackDraftEmpty,
        "There are no changes waiting for the server.",
    )
}

fn not_yours() -> LauncherError {
    LauncherError::auth(
        ErrorCode::ManageForbidden,
        "You can't change this server's modpack.",
    )
}

fn changed_since_seen() -> LauncherError {
    LauncherError::network(
        ErrorCode::PackDraftChanged,
        "Your changes for the server changed since you looked at them. Check them, then apply again.",
    )
}

fn not_deployed() -> LauncherError {
    LauncherError::network(
        ErrorCode::PackNotDeployed,
        "Your changes are saved in the server's modpack, but the server hasn't taken them yet. \
         Apply again to send them.",
    )
}

/// The draft's lines as the Mods tab lists them. `deps` names the dependencies the launcher saw
/// the Engine add, and what needs each.
fn waiting_of(draft: &PackDraft, deps: &HashMap<String, Vec<String>>) -> Vec<ServerPackChange> {
    draft
        .items
        .iter()
        .map(|item| {
            let needed_by = deps.get(&item.file).filter(|_| item.op == "add");
            let required_by = match needed_by {
                Some(names) if item.required_by.is_empty() => names.clone(),
                _ => item.required_by.clone(),
            };
            ServerPackChange {
                op: item.op.clone(),
                name: item.name.clone(),
                file: item.file.clone(),
                project_id: item.project_id.clone(),
                version_id: item.version_id.clone(),
                version_number: item.version_number.clone(),
                dependency: !item.requested || needed_by.is_some(),
                required_by,
                paths: item.paths.clone(),
            }
        })
        .collect()
}

/// `paths`, and the paths of every dependency in the draft that only the lines they undo needed.
fn with_orphans(
    draft: &PackDraft,
    deps: &HashMap<String, Vec<String>>,
    paths: Vec<String>,
) -> Vec<String> {
    let lines = waiting_of(draft, deps);
    let undone: Vec<&str> = lines
        .iter()
        .filter(|l| l.paths.iter().any(|p| paths.contains(p)))
        .map(|l| l.name.as_str())
        .collect();
    let mut all = paths.clone();
    for line in &lines {
        let orphan = line.dependency
            && !line.required_by.is_empty()
            && line
                .required_by
                .iter()
                .all(|r| undone.contains(&r.as_str()));
        if orphan {
            for p in &line.paths {
                if !all.contains(p) {
                    all.push(p.clone());
                }
            }
        }
    }
    all
}

/// What the server runs: the pack read at the draft, without the draft's own adds.
fn on_server_of(mods: &PackMods, draft: &PackDraft) -> Vec<ServerPackMod> {
    let added: Vec<&str> = draft
        .items
        .iter()
        .filter(|i| i.op == "add" || i.op == "upload")
        .map(|i| i.file.as_str())
        .collect();
    let mut list: Vec<ServerPackMod> = mods
        .mods
        .iter()
        .filter(|m| !added.contains(&m.file.as_str()))
        .map(|m| ServerPackMod {
            file: m.file.clone(),
            name: m.name.clone(),
            filename: m.filename.clone(),
            side: m.side.clone(),
            project_id: m.project_id.clone(),
            version_number: m.version_number.clone(),
            icon_url: m.icon_url.clone(),
            removable: m.file.ends_with(".pw.toml") || m.origin == "uploaded",
        })
        .collect();
    list.sort_by_key(|m| m.name.to_lowercase());
    list
}

pub(crate) fn view_of(
    manage: &ServerManage,
    mods: &PackMods,
    draft: &PackDraft,
    deps: &HashMap<String, Vec<String>>,
    undeployed: bool,
) -> ServerPackView {
    let head = draft.draft.as_ref();
    ServerPackView {
        editable: true,
        tenant_id: manage.tenant_id.clone(),
        stack: manage.stack.clone(),
        waiting: waiting_of(draft, deps),
        on_server: on_server_of(mods, draft),
        others: draft
            .others
            .iter()
            .map(|o| ServerPackOther {
                author: o.author.clone(),
                item_count: o.item_count,
            })
            .collect(),
        warnings: draft.warnings.iter().map(|w| w.code.clone()).collect(),
        behind: head.is_some_and(|d| d.base_moved),
        stale: head.is_some_and(|d| d.stale),
        undeployed,
        head: head.map(|d| d.head.clone()).filter(|h| !h.is_empty()),
    }
}

fn not_editable(manage: &ServerManage) -> ServerPackView {
    ServerPackView {
        editable: false,
        tenant_id: manage.tenant_id.clone(),
        stack: manage.stack.clone(),
        waiting: vec![],
        on_server: vec![],
        others: vec![],
        warnings: vec![],
        behind: false,
        stale: false,
        undeployed: false,
        head: None,
    }
}

/// An answer that means the player no longer runs the server, or isn't signed in.
fn lost(e: &LauncherError) -> bool {
    matches!(
        e.code,
        ErrorCode::ManageForbidden | ErrorCode::PerlandSignedOut | ErrorCode::PlayerAccountsClosed
    )
}

impl<R: Runner, H: Host> AppCore<R, H> {
    /// One studio call on `manage`'s server with its team's JWT.
    async fn studio_call(&self, manage: &ServerManage, call: StudioCall) -> Result<StudioAnswer> {
        let api = self.runner.stack();
        let stack = manage.stack.clone();
        self.with_jwt(&manage.tenant_id, |engine, jwt| {
            api.studio(engine, jwt, stack.clone(), call.clone())
        })
        .await
    }

    async fn read_mods(&self, manage: &ServerManage) -> Result<PackMods> {
        match self.studio_call(manage, StudioCall::Mods).await? {
            StudioAnswer::Mods(mods) => Ok(mods),
            _ => Err(studio_mismatch()),
        }
    }

    async fn read_draft(&self, manage: &ServerManage) -> Result<PackDraft> {
        match self.studio_call(manage, StudioCall::Draft).await? {
            StudioAnswer::Draft(draft) => Ok(draft),
            _ => Err(studio_mismatch()),
        }
    }

    /// The write lock of instance `id`. Locks nobody holds or waits on any more are let go.
    fn pack_lock(&self, id: &str) -> Arc<tokio::sync::Mutex<()>> {
        let mut state = self.pack_state.lock().unwrap_or_else(|e| e.into_inner());
        state
            .writes
            .retain(|key, lock| key == id || Arc::strong_count(lock) > 1);
        state.writes.entry(id.to_string()).or_default().clone()
    }

    /// The team and server behind instance `id`, when it joins a server the player runs: the
    /// link's `manage`, else an owner card of Your servers (or the free server's) with the same
    /// invite, which is then kept on the link. `None` for any other instance, and signed out.
    async fn pack_owner(&self, id: &str) -> Result<Option<ServerManage>> {
        if self.perland_session().await.is_none() {
            return Ok(None);
        }
        let instance: Instance = self.instances.load(id).await?;
        let Some((link, _)) = server_source(&instance) else {
            return Ok(None);
        };
        if let Some(manage) = instance.server.as_ref().and_then(|s| s.manage.clone()) {
            return Ok(Some(manage));
        }
        let canonical = link.canonical();
        {
            let state = self.pack_state.lock().unwrap_or_else(|e| e.into_inner());
            if state
                .not_owned
                .get(&canonical)
                .is_some_and(|at| at.elapsed() < NOT_OWNED_FOR)
            {
                return Ok(None);
            }
        }
        let found = self.find_owner(&canonical).await?;
        match found {
            Some(manage) => {
                let keep = manage.clone();
                self.update_server(id, true, move |server| {
                    if let Some(link) = server {
                        link.manage = Some(keep);
                    }
                })
                .await?;
                Ok(Some(manage))
            }
            None => {
                self.pack_state
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .not_owned
                    .insert(canonical, Instant::now());
                Ok(None)
            }
        }
    }

    /// An owner card with this invite in Your servers, or the free server's card. A read that
    /// failed is an error, unless the other found the owner: "not the player's server" is only
    /// believed (and remembered) when both answered.
    async fn find_owner(&self, canonical: &str) -> Result<Option<ServerManage>> {
        let (yours, free) = tokio::join!(self.your_servers(), self.free_server());
        let from_yours = yours.as_ref().ok().and_then(|page| {
            page.as_ref()?
                .servers
                .iter()
                .filter(|c| c.relation == "owner" && c.card.invite.as_deref() == Some(canonical))
                .find_map(|c| c.manage.clone())
        });
        let from_free = free.as_ref().ok().and_then(|page| {
            let card = page.as_ref()?.server.as_ref()?;
            let same = card.card.invite.as_deref() == Some(canonical);
            same.then(|| card.manage.clone()).flatten()
        });
        if let Some(m) = from_yours.or(from_free) {
            return Ok(Some(ServerManage {
                tenant_id: m.tenant_id,
                stack: m.stack,
            }));
        }
        yours?;
        free?;
        Ok(None)
    }

    /// The player no longer runs the server behind `id`: forget it on the link.
    async fn forget_owner(&self, id: &str) {
        let forgot = self
            .update_server(id, true, |server| {
                if let Some(link) = server {
                    link.manage = None;
                }
            })
            .await;
        if let Err(e) = forgot {
            tracing::warn!(code = ?e.code, "couldn't forget a server's team");
        }
    }

    /// The server's modpack and the player's draft, for instance `id`'s Mods tab. `None` when
    /// it isn't the instance of a server the player runs (or they're signed out); not editable
    /// when the Engine can't edit that server's modpack.
    pub async fn server_pack(&self, id: &str) -> Result<Option<ServerPackView>> {
        let Some(manage) = self.pack_owner(id).await? else {
            return Ok(None);
        };
        match self.pack_view(id, &manage).await {
            Ok(view) => Ok(Some(view)),
            Err(e) if e.code == ErrorCode::ServerNotFound => Ok(Some(not_editable(&manage))),
            Err(e) if lost(&e) => {
                if e.code == ErrorCode::ManageForbidden {
                    self.forget_owner(id).await;
                }
                Ok(None)
            }
            Err(e) => Err(e),
        }
    }

    async fn pack_view(&self, id: &str, manage: &ServerManage) -> Result<ServerPackView> {
        let mods = self.read_mods(manage).await?;
        let draft = self.read_draft(manage).await?;
        let (deps, undeployed) = self.known_deps(id, &draft);
        Ok(view_of(manage, &mods, &draft, &deps, undeployed))
    }

    /// The dependencies this launcher saw the Engine add that are still in `draft`, and whether
    /// a published change waits for its deploy.
    fn known_deps(&self, id: &str, draft: &PackDraft) -> (HashMap<String, Vec<String>>, bool) {
        let mut state = self.pack_state.lock().unwrap_or_else(|e| e.into_inner());
        let undeployed = state.undeployed.contains_key(id);
        let deps = state.deps.entry(id.to_string()).or_default();
        deps.retain(|file, _| draft.items.iter().any(|i| &i.file == file));
        (deps.clone(), undeployed)
    }

    /// Remember the dependencies a write onto the draft added.
    fn note_steps(&self, id: &str, answer: &StudioAnswer) {
        let StudioAnswer::Saved(saved) = answer else {
            return;
        };
        let mut state = self.pack_state.lock().unwrap_or_else(|e| e.into_inner());
        let deps = state.deps.entry(id.to_string()).or_default();
        for step in saved.steps.iter().filter(|s| !s.requested && s.op == "add") {
            deps.insert(step.file.clone(), step.required_by.clone());
        }
    }

    /// A write the Engine refused because the player may no longer change this server: forget
    /// whose server it is, so the controls go away.
    async fn forgetting<T>(&self, id: &str, result: Result<T>) -> Result<T> {
        if let Err(e) = &result {
            if e.code == ErrorCode::ManageForbidden {
                self.forget_owner(id).await;
            }
        }
        result
    }

    /// The team behind `id`, for a write: signed out asks to sign in, not "not yours".
    async fn owned(&self, id: &str) -> Result<ServerManage> {
        if self.perland_session().await.is_none() {
            return Err(signed_out());
        }
        self.pack_owner(id).await?.ok_or_else(not_yours)
    }

    /// `ops` onto the player's draft at the pack's current commit. A draft that moved meanwhile
    /// (another tab, the panel) is read again and the write sent once more.
    async fn stage(&self, id: &str, ops: Vec<PackOp>) -> Result<ServerPackView> {
        let manage = self.owned(id).await?;
        let lock = self.pack_lock(id);
        let _held = lock.lock().await;
        let staged = self.stage_held(id, &manage, ops).await;
        self.forgetting(id, staged).await
    }

    async fn stage_held(
        &self,
        id: &str,
        manage: &ServerManage,
        ops: Vec<PackOp>,
    ) -> Result<ServerPackView> {
        let mut tries = 0;
        loop {
            let base = self.read_mods(manage).await?.commit;
            let call = StudioCall::Stage {
                base,
                ops: ops.clone(),
            };
            match self.studio_call(manage, call).await {
                Err(e) if e.code == ErrorCode::PackDraftChanged && tries == 0 => tries += 1,
                Err(e) => return Err(e),
                Ok(answer) => {
                    self.note_steps(id, &answer);
                    return self.pack_view(id, manage).await;
                }
            }
        }
    }

    /// Stage adding Modrinth project `project_id` (at `version_id`, else the newest that runs)
    /// to the server's modpack. The Engine adds what it needs.
    pub async fn server_pack_add(
        &self,
        id: &str,
        project_id: &str,
        version_id: Option<String>,
    ) -> Result<ServerPackView> {
        let op = PackOp::Add {
            project_id: project_id.to_string(),
            version_id: version_id.filter(|v| !v.trim().is_empty()),
        };
        self.stage(id, vec![op]).await
    }

    /// Stage removing the server's mod `file` (its metafile, or an uploaded jar).
    pub async fn server_pack_remove(&self, id: &str, file: &str) -> Result<ServerPackView> {
        let op = PackOp::Remove {
            file: file.to_string(),
        };
        self.stage(id, vec![op]).await
    }

    /// Take `paths` of the draft back to what the server has.
    /// A dependency that only those lines needed goes with them.
    pub async fn server_pack_undo(&self, id: &str, paths: Vec<String>) -> Result<ServerPackView> {
        let manage = self.owned(id).await?;
        let lock = self.pack_lock(id);
        let _held = lock.lock().await;
        let undone = self.undo_held(id, &manage, paths).await;
        self.forgetting(id, undone).await
    }

    async fn undo_held(
        &self,
        id: &str,
        manage: &ServerManage,
        paths: Vec<String>,
    ) -> Result<ServerPackView> {
        let mut tries = 0;
        loop {
            let draft = self.read_draft(manage).await?;
            let (deps, _) = self.known_deps(id, &draft);
            let all = with_orphans(&draft, &deps, paths.clone());
            let Some(head) = draft.draft else {
                return self.pack_view(id, manage).await;
            };
            let call = StudioCall::Revert {
                change: head.id,
                paths: all,
                expected_head: head.head,
            };
            match self.studio_call(manage, call).await {
                Err(e) if e.code == ErrorCode::PackDraftChanged && tries == 0 => tries += 1,
                Err(e) => return Err(e),
                Ok(_) => return self.pack_view(id, manage).await,
            }
        }
    }

    /// Bring the draft up to date with the server's newer commits.
    pub async fn server_pack_catch_up(&self, id: &str) -> Result<ServerPackView> {
        let manage = self.owned(id).await?;
        let lock = self.pack_lock(id);
        let _held = lock.lock().await;
        let caught = async {
            let draft = self.read_draft(&manage).await?;
            if let Some(head) = draft.draft {
                self.studio_call(&manage, StudioCall::Restack { change: head.id })
                    .await?;
            }
            self.pack_view(id, &manage).await
        }
        .await;
        self.forgetting(id, caught).await
    }

    /// Apply the draft: publish it, then deploy the commit now (`now`: a running server is
    /// warned and restarted) or at the server's next start.
    /// `seen` is the draft's head the player looked at: a draft that changed since is refused,
    /// so what they didn't see is never published.
    pub async fn server_pack_apply(
        &self,
        id: &str,
        when: &str,
        seen: Option<String>,
    ) -> Result<ServerPackApplied> {
        let apply = if when == "now" {
            Apply::Now
        } else {
            Apply::NextRestart
        };
        let manage = self.owned(id).await?;
        let lock = self.pack_lock(id);
        let _held = lock.lock().await;
        let applied = self.apply_held(id, &manage, apply, seen).await;
        self.forgetting(id, applied).await
    }

    /// Publish the draft, or with nothing in it a commit whose deploy failed, then deploy.
    async fn apply_held(
        &self,
        id: &str,
        manage: &ServerManage,
        apply: Apply,
        seen: Option<String>,
    ) -> Result<ServerPackApplied> {
        let draft = self.read_draft(manage).await?;
        let waiting = self
            .pack_state
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .undeployed
            .get(id)
            .cloned();
        let commit = match (draft.draft, waiting) {
            (Some(head), _) if !draft.items.is_empty() => {
                if seen.as_deref() != Some(head.head.as_str()) {
                    return Err(changed_since_seen());
                }
                let call = StudioCall::Publish {
                    change: head.id,
                    expected_head: head.head,
                };
                let commit = match self.studio_call(manage, call).await? {
                    StudioAnswer::Commit(commit) if !commit.is_empty() => commit,
                    _ => return Err(studio_mismatch()),
                };
                let mut state = self.pack_state.lock().unwrap_or_else(|e| e.into_inner());
                state.deps.remove(id);
                state.undeployed.insert(id.to_string(), commit.clone());
                commit
            }
            (_, Some(commit)) => commit,
            _ => return Err(empty_draft()),
        };
        let deployed = self
            .studio_call(manage, StudioCall::Deploy { commit, apply })
            .await;
        let result = match deployed {
            Ok(StudioAnswer::Deployed(result)) => result,
            Ok(_) => return Err(studio_mismatch()),
            // The change is in the server's modpack whatever the deploy said: the next Apply
            // sends it again. A refusal that says the player can't change the server stands.
            Err(e) if e.code == ErrorCode::ManageForbidden => return Err(e),
            Err(e) => {
                tracing::warn!(code = ?e.code, "a published server modpack wasn't deployed");
                return Err(not_deployed());
            }
        };
        self.pack_state
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .undeployed
            .remove(id);
        Ok(ServerPackApplied {
            result: if result == "applied" {
                "applied"
            } else {
                "pending"
            }
            .into(),
        })
    }
}

#[cfg(test)]
mod tests {
    use launcher_core::{
        accounts::BuildKind,
        instances::{ServerLink, SourceRef},
        invite::Url,
        perland::{
            DraftItem, DraftRef, ManageRefCore, Membership, OtherDraft, PackMod, PackStep, Profile,
            Relation, Saved, Session, StackItem, YourServer,
        },
        public_list::PublicServer,
    };

    use super::*;
    use crate::{
        app::tests::{core, TestCore},
        dto::NewInstance,
        testing::{invite, player_token},
    };

    const C1: &str = "1111111111111111111111111111111111111111";
    const C2: &str = "2222222222222222222222222222222222222222";

    fn sign_in(core: &TestCore) {
        core.perland_store
            .save(&Session {
                engine: Url::parse("https://api.example.com").unwrap(),
                token: player_token('s'),
                profile: Profile {
                    name: "Steve".into(),
                    email: None,
                    discord: true,
                    github: false,
                    minecraft: None,
                },
                client: None,
            })
            .unwrap();
    }

    fn team() -> ServerManage {
        ServerManage {
            tenant_id: "t-a".into(),
            stack: "survival".into(),
        }
    }

    /// A server instance of invite `c`, with `manage` on its link.
    async fn server_instance(core: &TestCore, c: char, manage: Option<ServerManage>) -> String {
        let made = core
            .instance_create(NewInstance {
                name: "Survival".into(),
                minecraft: "1.20.1".into(),
                loader: None,
            })
            .await
            .unwrap();
        let mut instance = core.instances.load(&made.id).await.unwrap();
        instance.source = SourceRef::Perland {
            invite: invite(c),
            engine: "https://api.example.com/".into(),
        };
        instance.server = Some(ServerLink {
            address: None,
            name: "Survival".into(),
            accent: None,
            whitelisted: false,
            last_status: None,
            last_seen: None,
            gone: false,
            join: None,
            manage,
        });
        core.instances.save(&instance).await.unwrap();
        made.id
    }

    fn pack_mod(file: &str, name: &str) -> PackMod {
        PackMod {
            file: file.into(),
            name: name.into(),
            filename: format!("{name}.jar"),
            side: "both".into(),
            origin: "modrinth".into(),
            ..PackMod::default()
        }
    }

    fn mods(commit: &str, list: Vec<PackMod>) -> Result<StudioAnswer> {
        Ok(StudioAnswer::Mods(PackMods {
            commit: commit.into(),
            mods: list,
        }))
    }

    fn draft(items: Vec<DraftItem>) -> Result<StudioAnswer> {
        Ok(StudioAnswer::Draft(PackDraft {
            draft: Some(DraftRef {
                id: "c1".into(),
                head: "h1".into(),
                saved: true,
                base_moved: false,
                stale: false,
            }),
            items,
            warnings: vec![],
            others: vec![],
        }))
    }

    fn no_draft() -> Result<StudioAnswer> {
        Ok(StudioAnswer::Draft(PackDraft::default()))
    }

    fn add_item(file: &str, name: &str, requested: bool) -> DraftItem {
        DraftItem {
            op: "add".into(),
            file: file.into(),
            name: name.into(),
            project_id: Some(format!("P-{name}")),
            requested,
            paths: vec![file.into()],
            ..DraftItem::default()
        }
    }

    fn changed() -> Result<StudioAnswer> {
        Err(LauncherError::network(ErrorCode::PackDraftChanged, "moved"))
    }

    fn saved() -> Result<StudioAnswer> {
        Ok(StudioAnswer::Saved(Saved {
            result: "saved".into(),
            head: Some("h2".into()),
            code: None,
            steps: vec![],
        }))
    }

    #[tokio::test]
    async fn server_pack_none_when_signed_out() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        let id = server_instance(&core, 'A', Some(team())).await;
        assert_eq!(core.server_pack(&id).await.unwrap(), None);
        assert!(runner.stack.studio_calls.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn server_pack_none_for_a_plain_instance() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core);
        let made = core
            .instance_create(NewInstance {
                name: "Mine".into(),
                minecraft: "1.20.1".into(),
                loader: None,
            })
            .await
            .unwrap();
        assert_eq!(core.server_pack(&made.id).await.unwrap(), None);
        assert!(runner.stack.studio_calls.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn server_pack_groups_draft_and_pack() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core);
        let id = server_instance(&core, 'A', Some(team())).await;
        let mut flywheel = add_item("mods/flywheel.pw.toml", "Flywheel", false);
        flywheel.required_by = vec!["Create".into()];
        let remove = DraftItem {
            op: "remove".into(),
            file: "mods/waystones.pw.toml".into(),
            name: "Waystones".into(),
            requested: true,
            paths: vec!["mods/waystones.pw.toml".into()],
            ..DraftItem::default()
        };
        let mut answer = draft(vec![
            add_item("mods/create.pw.toml", "Create", true),
            flywheel,
            remove,
        ]);
        if let Ok(StudioAnswer::Draft(d)) = &mut answer {
            d.others = vec![OtherDraft {
                author: "ana".into(),
                item_count: 2,
            }];
            d.draft.as_mut().unwrap().base_moved = true;
        }
        runner.stack.serve_studio([
            mods(
                C1,
                vec![
                    pack_mod("mods/create.pw.toml", "Create"),
                    pack_mod("mods/flywheel.pw.toml", "Flywheel"),
                    pack_mod("mods/zeta.pw.toml", "Zeta"),
                    pack_mod("mods/alpha.pw.toml", "alpha"),
                ],
            ),
            answer,
        ]);
        let view = core.server_pack(&id).await.unwrap().unwrap();
        assert!(view.editable && view.behind && !view.stale);
        assert_eq!(
            (view.tenant_id.as_str(), view.stack.as_str()),
            ("t-a", "survival")
        );
        assert_eq!(view.waiting.len(), 3);
        assert!(!view.waiting[0].dependency);
        assert!(view.waiting[1].dependency);
        assert_eq!(view.waiting[1].required_by, ["Create"]);
        assert_eq!(view.waiting[2].op, "remove");
        // The draft's own adds aren't on the server yet; the rest by name.
        let names: Vec<_> = view.on_server.iter().map(|m| m.name.as_str()).collect();
        assert_eq!(names, ["alpha", "Zeta"]);
        assert!(view.on_server[0].removable);
        assert_eq!(view.others[0].author, "ana");
        assert_eq!(runner.stack.studio_names(), ["mods", "draft"]);
        let calls = runner.stack.calls.lock().unwrap();
        assert!(calls
            .iter()
            .all(|c| c.route != "studio" || c.tenant.as_deref() == Some("t-a")));
    }

    #[tokio::test]
    async fn server_pack_not_editable_on_404() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core);
        let id = server_instance(&core, 'A', Some(team())).await;
        // Nothing queued: GET mods answers ServerNotFound.
        let view = core.server_pack(&id).await.unwrap().unwrap();
        assert!(!view.editable);
        assert!(view.on_server.is_empty() && view.waiting.is_empty());
        assert_eq!(runner.stack.studio_names(), ["mods"]);
    }

    #[tokio::test]
    async fn server_pack_forgets_a_lost_owner() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core);
        let id = server_instance(&core, 'A', Some(team())).await;
        runner
            .stack
            .serve_studio([Err(LauncherError::auth(ErrorCode::ManageForbidden, "no"))]);
        assert_eq!(core.server_pack(&id).await.unwrap(), None);
        let link = core.instances.load(&id).await.unwrap().server.unwrap();
        assert_eq!(link.manage, None);
    }

    #[tokio::test]
    async fn server_pack_finds_the_owner_through_your_servers() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core);
        let id = server_instance(&core, 'A', None).await;
        let server = PublicServer {
            token: "A".repeat(43),
            name: "Survival".into(),
            ..PublicServer::default()
        };
        *runner.player.servers.lock().unwrap() = Ok(vec![YourServer {
            server,
            relation: Relation::Owner,
            following: false,
            manage: Some(ManageRefCore {
                tenant_id: "t-a".into(),
                stack: "survival".into(),
            }),
        }]);
        *runner.stack.memberships.lock().unwrap() = Ok(vec![Membership {
            tenant_id: "t-a".into(),
            tenant_name: "alpha".into(),
            display_name: "Alpha".into(),
            role: "owner".into(),
            plan: None,
        }]);
        runner.stack.serve_all(
            "t-a",
            Ok(vec![StackItem {
                stack_name: "survival".into(),
                status: "running".into(),
                ..StackItem::default()
            }]),
        );
        runner.stack.serve_studio([mods(C1, vec![]), no_draft()]);
        let view = core.server_pack(&id).await.unwrap().unwrap();
        assert_eq!(view.stack, "survival");
        let link = core.instances.load(&id).await.unwrap().server.unwrap();
        assert_eq!(link.manage, Some(team()), "kept for next time");
    }

    #[tokio::test]
    async fn server_pack_none_for_a_server_the_player_doesnt_run() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core);
        let id = server_instance(&core, 'B', None).await;
        *runner.player.servers.lock().unwrap() = Ok(vec![]);
        assert_eq!(core.server_pack(&id).await.unwrap(), None);
        let asked = runner.player.calls_to("servers").len();
        // Not asked again for a while.
        assert_eq!(core.server_pack(&id).await.unwrap(), None);
        assert_eq!(runner.player.calls_to("servers").len(), asked);
        assert!(runner.stack.studio_calls.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn stage_sends_base_and_ops() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core);
        let id = server_instance(&core, 'A', Some(team())).await;
        runner
            .stack
            .serve_studio([mods(C1, vec![]), saved(), mods(C2, vec![]), draft(vec![])]);
        core.server_pack_add(&id, "P", Some("V".into()))
            .await
            .unwrap();
        let calls = runner.stack.studio_calls.lock().unwrap().clone();
        assert_eq!(
            calls[1].1,
            StudioCall::Stage {
                base: C1.into(),
                ops: vec![PackOp::Add {
                    project_id: "P".into(),
                    version_id: Some("V".into()),
                }],
            }
        );
        assert_eq!(calls[1].0, "survival");
    }

    #[tokio::test]
    async fn stage_retries_once_on_pack_changed() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core);
        let id = server_instance(&core, 'A', Some(team())).await;
        runner.stack.serve_studio([
            mods(C1, vec![]),
            changed(),
            mods(C2, vec![]),
            saved(),
            mods(C2, vec![]),
            draft(vec![]),
        ]);
        core.server_pack_remove(&id, "mods/x.pw.toml")
            .await
            .unwrap();
        let calls = runner.stack.studio_calls.lock().unwrap().clone();
        assert!(matches!(&calls[3].1, StudioCall::Stage { base, .. } if base == C2));

        // A second refusal is answered.
        runner
            .stack
            .serve_studio([mods(C1, vec![]), changed(), mods(C2, vec![]), changed()]);
        let error = core
            .server_pack_remove(&id, "mods/x.pw.toml")
            .await
            .unwrap_err();
        assert_eq!(error.code, ErrorCode::PackDraftChanged);
    }

    #[tokio::test]
    async fn undo_sends_draft_head() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core);
        let id = server_instance(&core, 'A', Some(team())).await;
        runner.stack.serve_studio([
            draft(vec![add_item("mods/a.pw.toml", "A", true)]),
            Ok(StudioAnswer::Head("h2".into())),
            mods(C1, vec![]),
            draft(vec![]),
        ]);
        core.server_pack_undo(&id, vec!["mods/a.pw.toml".into()])
            .await
            .unwrap();
        let calls = runner.stack.studio_calls.lock().unwrap().clone();
        assert_eq!(
            calls[1].1,
            StudioCall::Revert {
                change: "c1".into(),
                paths: vec!["mods/a.pw.toml".into()],
                expected_head: "h1".into(),
            }
        );
    }

    #[tokio::test]
    async fn apply_publishes_then_deploys_next_restart() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core);
        let id = server_instance(&core, 'A', Some(team())).await;
        runner.stack.serve_studio([
            draft(vec![add_item("mods/a.pw.toml", "A", true)]),
            Ok(StudioAnswer::Commit("m1".into())),
            Ok(StudioAnswer::Deployed("pending".into())),
        ]);
        let applied = core
            .server_pack_apply(&id, "next_restart", Some("h1".into()))
            .await
            .unwrap();
        assert_eq!(applied.result, "pending");
        let calls = runner.stack.studio_calls.lock().unwrap().clone();
        assert_eq!(
            calls[1].1,
            StudioCall::Publish {
                change: "c1".into(),
                expected_head: "h1".into(),
            }
        );
        assert_eq!(
            calls[2].1,
            StudioCall::Deploy {
                commit: "m1".into(),
                apply: Apply::NextRestart,
            }
        );

        runner.stack.serve_studio([
            draft(vec![add_item("mods/a.pw.toml", "A", true)]),
            Ok(StudioAnswer::Commit("m2".into())),
            Ok(StudioAnswer::Deployed("applied".into())),
        ]);
        assert_eq!(
            core.server_pack_apply(&id, "now", Some("h1".into()))
                .await
                .unwrap()
                .result,
            "applied"
        );
        assert!(matches!(
            runner.stack.studio_calls.lock().unwrap()[5].1,
            StudioCall::Deploy {
                apply: Apply::Now,
                ..
            }
        ));
    }

    #[tokio::test]
    async fn apply_refuses_without_a_draft() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core);
        let id = server_instance(&core, 'A', Some(team())).await;
        runner.stack.serve_studio([no_draft()]);
        let error = core
            .server_pack_apply(&id, "now", Some("h1".into()))
            .await
            .unwrap_err();
        assert_eq!(error.code, ErrorCode::PackDraftEmpty);
        assert_eq!(runner.stack.studio_names(), ["draft"]);
    }

    /// What the Engine's draft view says once Create and its dependency are staged: both added,
    /// both "requested" (the view never says what needed what).
    fn engine_draft_with_create() -> Result<StudioAnswer> {
        draft(vec![
            add_item("mods/create.pw.toml", "Create", true),
            add_item("mods/flywheel.pw.toml", "Flywheel", true),
        ])
    }

    fn saved_create() -> Result<StudioAnswer> {
        Ok(StudioAnswer::Saved(Saved {
            result: "saved".into(),
            head: Some("h2".into()),
            code: None,
            steps: vec![
                PackStep {
                    op: "add".into(),
                    file: "mods/create.pw.toml".into(),
                    name: "Create".into(),
                    requested: true,
                    required_by: vec![],
                },
                PackStep {
                    op: "add".into(),
                    file: "mods/flywheel.pw.toml".into(),
                    name: "Flywheel".into(),
                    requested: false,
                    required_by: vec!["Create".into()],
                },
            ],
        }))
    }

    #[tokio::test]
    async fn undo_also_takes_back_a_dependency_only_it_needed() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core);
        let id = server_instance(&core, 'A', Some(team())).await;
        runner.stack.serve_studio([
            mods(C1, vec![]),
            saved_create(),
            mods(C2, vec![]),
            engine_draft_with_create(),
        ]);
        let view = core.server_pack_add(&id, "P-Create", None).await.unwrap();
        let flywheel = &view.waiting[1];
        assert!(flywheel.dependency, "the stage answer said Create needs it");
        assert_eq!(flywheel.required_by, vec!["Create".to_string()]);
        assert!(!view.waiting[0].dependency);

        runner.stack.serve_studio([
            engine_draft_with_create(),
            Ok(StudioAnswer::Head("h3".into())),
            mods(C1, vec![]),
            draft(vec![]),
        ]);
        core.server_pack_undo(&id, vec!["mods/create.pw.toml".into()])
            .await
            .unwrap();
        let calls = runner.stack.studio_calls.lock().unwrap().clone();
        let StudioCall::Revert { paths, .. } = &calls[5].1 else {
            panic!("expected a revert, got {:?}", calls[5].1);
        };
        assert_eq!(
            paths,
            &vec![
                "mods/create.pw.toml".to_string(),
                "mods/flywheel.pw.toml".to_string()
            ]
        );
    }

    #[tokio::test]
    async fn a_deploy_that_fails_after_publish_is_sent_again() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core);
        let id = server_instance(&core, 'A', Some(team())).await;
        runner.stack.serve_studio([
            draft(vec![add_item("mods/a.pw.toml", "A", true)]),
            Ok(StudioAnswer::Commit("m1".into())),
            Err(LauncherError::network(
                ErrorCode::SafetyBackupFailed,
                "no backup",
            )),
        ]);
        let error = core
            .server_pack_apply(&id, "now", Some("h1".into()))
            .await
            .unwrap_err();
        assert_eq!(error.code, ErrorCode::PackNotDeployed);

        runner.stack.serve_studio([mods(C2, vec![]), no_draft()]);
        let view = core.server_pack(&id).await.unwrap().unwrap();
        assert!(
            view.undeployed,
            "the merged change is still waiting for the server"
        );

        // Apply again: nothing waits in the draft, so the saved commit is deployed.
        runner
            .stack
            .serve_studio([no_draft(), Ok(StudioAnswer::Deployed("applied".into()))]);
        let applied = core
            .server_pack_apply(&id, "now", Some("h1".into()))
            .await
            .unwrap();
        assert_eq!(applied.result, "applied");
        let calls = runner.stack.studio_calls.lock().unwrap().clone();
        assert_eq!(
            calls.last().unwrap().1,
            StudioCall::Deploy {
                commit: "m1".into(),
                apply: Apply::Now,
            }
        );
        runner.stack.serve_studio([mods(C2, vec![]), no_draft()]);
        assert!(!core.server_pack(&id).await.unwrap().unwrap().undeployed);
    }

    #[tokio::test]
    async fn a_failed_owner_lookup_is_an_error_and_not_remembered() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core);
        let id = server_instance(&core, 'B', None).await;
        *runner.player.servers.lock().unwrap() =
            Err(LauncherError::network(ErrorCode::HostUnreachable, "down"));
        assert!(core.server_pack(&id).await.is_err());
        let asked = runner.player.calls_to("servers").len();
        // Not believed to be someone else's server: asked again next time.
        *runner.player.servers.lock().unwrap() = Ok(vec![]);
        assert_eq!(core.server_pack(&id).await.unwrap(), None);
        assert!(runner.player.calls_to("servers").len() > asked);
    }

    #[tokio::test]
    async fn a_refused_write_forgets_the_owner() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core);
        let id = server_instance(&core, 'A', Some(team())).await;
        runner.stack.serve_studio([
            mods(C1, vec![]),
            Err(LauncherError::auth(ErrorCode::ManageForbidden, "viewer")),
        ]);
        let error = core.server_pack_add(&id, "P", None).await.unwrap_err();
        assert_eq!(error.code, ErrorCode::ManageForbidden);
        let link = core.instances.load(&id).await.unwrap().server.unwrap();
        assert_eq!(
            link.manage, None,
            "a viewer is not offered the controls again"
        );
    }

    #[tokio::test]
    async fn the_view_names_the_draft_it_shows() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core);
        let id = server_instance(&core, 'A', Some(team())).await;
        runner.stack.serve_studio([mods(C1, vec![]), draft(vec![])]);
        let view = core.server_pack(&id).await.unwrap().unwrap();
        assert_eq!(view.head.as_deref(), Some("h1"));
    }

    #[tokio::test]
    async fn apply_refuses_a_draft_that_changed_since_it_was_shown() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core);
        let id = server_instance(&core, 'A', Some(team())).await;
        // The panel added to the draft after the Mods tab read it at h0.
        runner
            .stack
            .serve_studio([draft(vec![add_item("mods/a.pw.toml", "A", true)])]);
        let error = core
            .server_pack_apply(&id, "now", Some("h0".into()))
            .await
            .unwrap_err();
        assert_eq!(error.code, ErrorCode::PackDraftChanged);
        assert_eq!(runner.stack.studio_names(), ["draft"], "nothing published");
    }

    #[tokio::test]
    async fn writes_ask_to_sign_in_when_signed_out() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        let id = server_instance(&core, 'A', Some(team())).await;
        for error in [
            core.server_pack_add(&id, "P", None).await.unwrap_err(),
            core.server_pack_apply(&id, "now", None).await.unwrap_err(),
        ] {
            assert_eq!(error.code, ErrorCode::PerlandSignedOut);
        }
        assert!(runner.stack.studio_calls.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn write_locks_are_let_go_once_done() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core);
        let a = server_instance(&core, 'A', Some(team())).await;
        let b = server_instance(&core, 'B', Some(team())).await;
        for id in [&a, &b] {
            runner
                .stack
                .serve_studio([mods(C1, vec![]), saved(), mods(C1, vec![]), draft(vec![])]);
            core.server_pack_add(id, "P", None).await.unwrap();
        }
        let held = core.pack_state.lock().unwrap().writes.len();
        assert!(
            held <= 1,
            "one lock per instance writing now, not per instance ever: {held}"
        );
    }

    #[tokio::test]
    async fn writes_refuse_a_server_the_player_doesnt_run() {
        let (core, runner, _host, _t) = core(BuildKind::Dev);
        sign_in(&core);
        let id = server_instance(&core, 'B', None).await;
        *runner.player.servers.lock().unwrap() = Ok(vec![]);
        let error = core.server_pack_add(&id, "P", None).await.unwrap_err();
        assert_eq!(error.code, ErrorCode::ManageForbidden);
        assert!(runner.stack.studio_calls.lock().unwrap().is_empty());
    }
}
