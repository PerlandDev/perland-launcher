//! One thin wrapper per UI command. All behavior lives in `launcher_app::AppCore`.
use std::{path::PathBuf, sync::Arc, time::Duration};

use launcher_app::deep_link::DeepLink;
use launcher_app::dto::{
    AccountReady, AppInfo, ArtChoice, BannerView, BrowsePlanRequest, BuyStarted, ContentFile,
    ContinueTarget, DropResult, DroppedFile, EmailCodeSent, FreeServerCard, FreeServerPage,
    IconChoice, ImportPreview, ImportRequest, InstallPlanView, InstallResult, InstanceArtData,
    JavaFound, JavaOverview, JoinPreview, LinkCodeView, ManageChangeResult, ManageConsoleReply,
    ManageDetail, ManageDiagnosis, ManageListChange, ManagePlayers, ManageSaved, ManageSettings,
    ManageSettingsSave, ManagedServer, ManualProgress, MedalsView, NewInstance, OpenTarget,
    PackAddRequest, PackContents, PackStatus, PerlandAccount, PerlandStats, PerlandStatus,
    PlaytimeEntry, PublicServerPage, PurchaseView, ReceiptView, RestorePointDto, RunSnapshot,
    SearchRequest, ServerNews, ServerSiteView, ServerStatusView, TrustPrompt, YourServersPage,
};
use launcher_app::updates::UpdateState;
use launcher_core::{
    accounts::{AccountsFile, BuildKind},
    browse::{
        compat::ContentKind,
        images::ImageKind,
        project::{ProjectDetail, VersionInfo},
        search::SearchPage,
    },
    instances::{Instance, InstanceListing},
    meta::{
        catalog::{LoaderVersion, McVersion},
        loaders::LoaderKind,
    },
    mods::LocalMod,
    perland::FreeServerSettings,
    settings::{Channel, Settings},
    shader_mods::ShaderSupport,
    ErrorCode, LauncherError,
};
use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;

use crate::Core;

type Res<T> = Result<T, LauncherError>;
type CoreState<'a> = State<'a, Arc<Core>>;
type UpdatesState<'a> = State<'a, Arc<crate::Updates>>;

/// Every error a command returns goes to the launcher log, and to the anonymous error reports
/// when the player shares them.
fn logged<T>(command: &'static str, result: Res<T>) -> Res<T> {
    if let Err(error) = &result {
        launcher_core::logging::log_error(command, error);
        launcher_app::telemetry::report_command_error(command, error);
    }
    result
}

#[tauri::command]
pub async fn app_info(core: CoreState<'_>) -> Res<AppInfo> {
    logged("app_info", core.app_info().await)
}

#[tauri::command]
pub async fn settings_get(core: CoreState<'_>) -> Res<Settings> {
    Ok(core.settings_get().await)
}

#[tauri::command]
pub async fn settings_set(
    core: CoreState<'_>,
    updates: UpdatesState<'_>,
    settings: Settings,
) -> Res<Settings> {
    let saved = logged("settings_set", core.settings_set(settings).await)?;
    let channel = Channel::effective(saved.update_channel, BuildKind::current());
    let updates = updates.inner().clone();
    tauri::async_runtime::spawn(async move {
        updates.set_channel(channel).await;
    });
    // A no-op unless this save just gave the run its first yes to anonymous data.
    let core = core.inner().clone();
    tauri::async_runtime::spawn(async move { core.telemetry_start().await });
    Ok(saved)
}

#[tauri::command]
pub async fn whats_new_seen(core: CoreState<'_>) -> Res<Option<String>> {
    Ok(core.whats_new_seen().await)
}

#[tauri::command]
pub async fn whats_new_mark(core: CoreState<'_>) -> Res<()> {
    logged("whats_new_mark", core.whats_new_mark().await)
}

/// An error from the window's own code, for the anonymous error reports. Answers nothing:
/// the window has nothing to do about it either way.
#[tauri::command]
pub async fn telemetry_report(
    core: CoreState<'_>,
    kind: String,
    message: String,
    stack: Option<String>,
) -> Res<()> {
    core.telemetry_report(&kind, &message, stack.as_deref());
    Ok(())
}

#[tauri::command]
pub fn update_status(updates: UpdatesState<'_>) -> UpdateState {
    updates.status()
}

#[tauri::command]
pub async fn update_check(updates: UpdatesState<'_>) -> Res<UpdateState> {
    Ok(updates.check().await)
}

#[tauri::command]
pub async fn update_restart(core: CoreState<'_>, updates: UpdatesState<'_>) -> Res<()> {
    logged(
        "update_restart",
        updates.restart_now(core.update_blocked()).await,
    )
}

#[tauri::command]
pub async fn instances_list(core: CoreState<'_>) -> Res<InstanceListing> {
    logged("instances_list", core.instances_list().await)
}

#[tauri::command]
pub async fn medals_view(core: CoreState<'_>) -> Res<MedalsView> {
    logged("medals_view", core.medals_view().await)
}

#[tauri::command]
pub async fn playtime_list(core: CoreState<'_>) -> Res<Vec<PlaytimeEntry>> {
    logged("playtime_list", core.playtime_list().await)
}

#[tauri::command]
pub async fn instance_reorder(core: CoreState<'_>, ids: Vec<String>) -> Res<InstanceListing> {
    logged("instance_reorder", core.instance_reorder(ids).await)
}

#[tauri::command]
pub async fn instance_create(core: CoreState<'_>, request: NewInstance) -> Res<Instance> {
    logged("instance_create", core.instance_create(request).await)
}

#[tauri::command]
pub async fn import_inspect(core: CoreState<'_>, path: PathBuf) -> Res<ImportPreview> {
    logged("import_inspect", core.import_inspect(path).await)
}

#[tauri::command]
pub async fn import_instance(core: CoreState<'_>, request: ImportRequest) -> Res<Instance> {
    logged("import_instance", core.import_instance(request).await)
}

#[tauri::command]
pub fn import_cancel(core: CoreState<'_>) {
    core.import_cancel();
}

#[tauri::command]
pub async fn instance_update(core: CoreState<'_>, instance: Instance) -> Res<Instance> {
    logged("instance_update", core.instance_update(instance).await)
}

#[tauri::command]
pub async fn instance_rename(core: CoreState<'_>, id: String, name: String) -> Res<Instance> {
    logged("instance_rename", core.instance_rename(&id, &name).await)
}

#[tauri::command]
pub async fn instance_delete(core: CoreState<'_>, id: String) -> Res<()> {
    logged("instance_delete", core.instance_delete(&id).await)
}

#[tauri::command]
pub async fn catalog_minecraft(core: CoreState<'_>) -> Res<Vec<McVersion>> {
    logged("catalog_minecraft", core.catalog_minecraft().await)
}

#[tauri::command]
pub async fn catalog_loaders(
    core: CoreState<'_>,
    kind: LoaderKind,
    mc: String,
) -> Res<Vec<LoaderVersion>> {
    logged("catalog_loaders", core.catalog_loaders(kind, &mc).await)
}

#[tauri::command]
pub async fn accounts_list(core: CoreState<'_>) -> Res<AccountsFile> {
    logged("accounts_list", core.accounts_list().await)
}

#[tauri::command]
pub async fn account_add_offline(core: CoreState<'_>, name: String) -> Res<AccountsFile> {
    logged("account_add_offline", core.account_add_offline(&name).await)
}

#[tauri::command]
pub async fn account_set_active(core: CoreState<'_>, uuid: String) -> Res<AccountsFile> {
    logged("account_set_active", core.account_set_active(&uuid).await)
}

#[tauri::command]
pub async fn account_remove(core: CoreState<'_>, uuid: String) -> Res<AccountsFile> {
    logged("account_remove", core.account_remove(&uuid).await)
}

/// `None` when the player canceled.
#[tauri::command]
pub async fn account_sign_in_microsoft(
    core: CoreState<'_>,
    language: String,
) -> Res<Option<AccountsFile>> {
    logged(
        "account_sign_in_microsoft",
        core.account_sign_in_microsoft(&language).await,
    )
}

#[tauri::command]
pub async fn account_sign_in_cancel(core: CoreState<'_>) -> Res<()> {
    core.account_sign_in_cancel();
    Ok(())
}

/// A Microsoft account's face from its skin, as a `data:` URL; `None` draws the generated one.
#[tauri::command]
pub async fn account_face(core: CoreState<'_>, uuid: String) -> Res<Option<String>> {
    logged("account_face", core.account_face(&uuid).await)
}

#[tauri::command]
pub async fn account_ready(core: CoreState<'_>) -> Res<AccountReady> {
    logged("account_ready", core.account_ready().await)
}

#[tauri::command]
pub async fn play(core: CoreState<'_>, id: String, join: Option<bool>) -> Res<()> {
    logged(
        "play",
        core.inner().play_with(&id, join.unwrap_or(false)).await,
    )
}

#[tauri::command]
pub async fn continue_target(core: CoreState<'_>, id: String) -> Res<Option<ContinueTarget>> {
    logged("continue_target", core.continue_target(&id).await)
}

#[tauri::command]
pub async fn play_continue(core: CoreState<'_>, id: String) -> Res<()> {
    logged("play_continue", core.inner().play_continue(&id).await)
}

#[tauri::command]
pub async fn play_repair(core: CoreState<'_>, id: String) -> Res<()> {
    logged("play_repair", core.inner().play_repair(&id).await)
}

#[tauri::command]
pub fn stop(core: CoreState<'_>, id: String) -> Res<()> {
    logged("stop", core.stop(&id))
}

#[tauri::command]
pub fn run_states(core: CoreState<'_>) -> Vec<RunSnapshot> {
    core.run_states()
}

#[tauri::command]
pub fn log_tail(core: CoreState<'_>, id: String) -> Vec<String> {
    core.log_tail(&id)
}

#[tauri::command]
pub async fn mods_list(core: CoreState<'_>, id: String) -> Res<Vec<LocalMod>> {
    logged("mods_list", core.mods_list(&id).await)
}

#[tauri::command]
pub async fn mod_icon(core: CoreState<'_>, id: String, file: String) -> Res<Option<String>> {
    logged("mod_icon", core.mod_icon(&id, &file).await)
}

#[tauri::command]
pub async fn mod_set_enabled(
    core: CoreState<'_>,
    id: String,
    file: String,
    enabled: bool,
) -> Res<Vec<LocalMod>> {
    logged(
        "mod_set_enabled",
        core.mod_set_enabled(&id, &file, enabled).await,
    )
}

#[tauri::command]
pub async fn mods_add(core: CoreState<'_>, id: String, paths: Vec<PathBuf>) -> Res<Vec<LocalMod>> {
    logged("mods_add", core.mods_add(&id, paths).await)
}

/// What each file dragged over the window is, for the drop overlay's count.
#[tauri::command]
pub async fn drop_inspect(core: CoreState<'_>, paths: Vec<PathBuf>) -> Res<Vec<DroppedFile>> {
    logged("drop_inspect", core.drop_inspect(paths).await)
}

/// Files dropped on the window: mods and packs into the instance, the rest skipped.
#[tauri::command]
pub async fn drop_add(core: CoreState<'_>, id: String, paths: Vec<PathBuf>) -> Res<DropResult> {
    logged("drop_add", core.drop_add(&id, paths).await)
}

#[tauri::command]
pub async fn mod_remove(core: CoreState<'_>, id: String, file: String) -> Res<Vec<LocalMod>> {
    logged("mod_remove", core.mod_remove(&id, &file).await)
}

#[tauri::command]
pub async fn content_list(
    core: CoreState<'_>,
    id: String,
    kind: ContentKind,
) -> Res<Vec<ContentFile>> {
    logged("content_list", core.content_list(&id, kind).await)
}

#[tauri::command]
pub async fn shader_support(core: CoreState<'_>, id: String) -> Res<ShaderSupport> {
    logged("shader_support", core.shader_support(&id).await)
}

#[tauri::command]
pub async fn content_remove(
    core: CoreState<'_>,
    id: String,
    kind: ContentKind,
    file: String,
) -> Res<Vec<ContentFile>> {
    logged(
        "content_remove",
        core.content_remove(&id, kind, &file).await,
    )
}

#[tauri::command]
pub async fn open_folder(app: AppHandle, core: CoreState<'_>, target: OpenTarget) -> Res<()> {
    let path = logged("open_folder", core.folder(target).await)?;
    // On Linux, xdg-open can pick the web browser for a folder; ask the file manager first.
    #[cfg(target_os = "linux")]
    {
        let folder = path.clone();
        match tauri::async_runtime::spawn_blocking(move || crate::folders::show_folder(&folder))
            .await
        {
            Ok(Ok(())) => return Ok(()),
            Ok(Err(e)) => tracing::info!(error = %e, "no file manager answered; using xdg-open"),
            Err(e) => tracing::warn!(error = %e, "the file manager call did not finish"),
        }
    }
    logged(
        "open_folder",
        app.opener()
            .open_path(path.to_string_lossy().into_owned(), None::<&str>)
            .map_err(|e| {
                LauncherError::disk(ErrorCode::Internal, "Couldn't open the folder").with_detail(e)
            }),
    )
}

#[tauri::command]
pub async fn java_test(
    core: CoreState<'_>,
    path: PathBuf,
    minecraft: Option<String>,
) -> Res<JavaFound> {
    logged("java_test", core.java_test(path, minecraft).await)
}

#[tauri::command]
pub async fn java_overview(core: CoreState<'_>, minecraft: String) -> Res<JavaOverview> {
    logged("java_overview", core.java_overview(minecraft).await)
}

#[tauri::command]
pub async fn pack_add(core: CoreState<'_>, request: PackAddRequest) -> Res<Instance> {
    logged("pack_add", core.pack_add(request).await)
}

#[tauri::command]
pub fn play_answer(core: CoreState<'_>, id: String, update: bool) -> Res<()> {
    logged("play_answer", core.play_answer(&id, update))
}

#[tauri::command]
pub async fn pack_update(core: CoreState<'_>, id: String) -> Res<()> {
    logged("pack_update", core.inner().pack_update(&id).await)
}

#[tauri::command]
pub async fn pack_update_again(core: CoreState<'_>, id: String) -> Res<()> {
    logged(
        "pack_update_again",
        core.inner().pack_update_again(&id).await,
    )
}

#[tauri::command]
pub async fn restore_point(core: CoreState<'_>, id: String) -> Res<Option<RestorePointDto>> {
    logged("restore_point", core.restore_point(&id).await)
}

#[tauri::command]
pub async fn restore_go_back(core: CoreState<'_>, id: String) -> Res<Option<RestorePointDto>> {
    logged("restore_go_back", core.restore_go_back(&id).await)
}

#[tauri::command]
pub async fn pack_status(core: CoreState<'_>, id: String) -> Res<PackStatus> {
    logged("pack_status", core.pack_status(&id).await)
}

#[tauri::command]
pub async fn pack_contents(core: CoreState<'_>, id: String) -> Res<PackContents> {
    logged("pack_contents", core.pack_contents(&id).await)
}

#[tauri::command]
pub async fn pack_set_optional(
    core: CoreState<'_>,
    id: String,
    path: String,
    enabled: bool,
) -> Res<Instance> {
    logged(
        "pack_set_optional",
        core.pack_set_optional(&id, &path, enabled).await,
    )
}

#[tauri::command]
pub async fn manual_import(core: CoreState<'_>, id: String) -> Res<ManualProgress> {
    logged("manual_import", core.manual_import(&id).await)
}

#[tauri::command]
pub async fn instance_art(core: CoreState<'_>, id: String) -> Res<InstanceArtData> {
    logged("instance_art", core.instance_art(&id).await)
}

#[tauri::command]
pub async fn instance_art_set(core: CoreState<'_>, id: String, choice: ArtChoice) -> Res<Instance> {
    logged("instance_art_set", core.instance_art_set(&id, choice).await)
}

#[tauri::command]
pub async fn instance_screenshots(core: CoreState<'_>, id: String) -> Res<Vec<String>> {
    logged("instance_screenshots", core.instance_screenshots(&id).await)
}

#[tauri::command]
pub async fn instance_screenshot(
    core: CoreState<'_>,
    id: String,
    name: String,
) -> Res<Option<String>> {
    logged(
        "instance_screenshot",
        core.instance_screenshot(&id, &name).await,
    )
}

#[tauri::command]
pub async fn instance_icon_set(
    core: CoreState<'_>,
    id: String,
    choice: IconChoice,
) -> Res<Instance> {
    logged(
        "instance_icon_set",
        core.instance_icon_set(&id, choice).await,
    )
}

#[tauri::command]
pub async fn instance_banner_view_set(
    core: CoreState<'_>,
    id: String,
    view: BannerView,
) -> Res<Instance> {
    logged(
        "instance_banner_view_set",
        core.instance_banner_view_set(&id, view).await,
    )
}

#[tauri::command]
pub fn deep_link_take(core: CoreState<'_>) -> Option<DeepLink> {
    core.deep_link_take()
}

#[tauri::command]
pub async fn browse_search(core: CoreState<'_>, request: SearchRequest) -> Res<SearchPage> {
    logged("browse_search", core.browse_search(request).await)
}

#[tauri::command]
pub async fn browse_categories(core: CoreState<'_>, kind: ContentKind) -> Res<Vec<String>> {
    logged("browse_categories", core.browse_categories(kind).await)
}

#[tauri::command]
pub async fn browse_project(core: CoreState<'_>, id: String) -> Res<ProjectDetail> {
    logged("browse_project", core.browse_project(&id).await)
}

#[tauri::command]
pub async fn browse_versions(
    core: CoreState<'_>,
    project: String,
    instance: Option<String>,
) -> Res<Vec<VersionInfo>> {
    logged(
        "browse_versions",
        core.browse_versions(&project, instance.as_deref()).await,
    )
}

#[tauri::command]
pub async fn browse_image(core: CoreState<'_>, url: String, kind: ImageKind) -> Res<String> {
    logged("browse_image", core.browse_image(&url, kind).await)
}

#[tauri::command]
pub async fn browse_installed(core: CoreState<'_>, id: String) -> Res<Vec<String>> {
    logged("browse_installed", core.browse_installed(&id).await)
}

#[tauri::command]
pub async fn browse_plan(core: CoreState<'_>, request: BrowsePlanRequest) -> Res<InstallPlanView> {
    logged("browse_plan", core.browse_plan(request).await)
}

#[tauri::command]
pub async fn browse_install(core: CoreState<'_>, plan_id: String) -> Res<InstallResult> {
    logged("browse_install", core.browse_install(&plan_id).await)
}

/// Project and Markdown links: https only (checked in `launcher-app`), opened from Rust, so the
/// webview's opener scope stays as narrow as it was.
#[tauri::command]
pub fn open_link(app: AppHandle, url: String) -> Res<()> {
    let url = logged("open_link", launcher_app::browse::link_to_open(&url))?;
    logged(
        "open_link",
        app.opener().open_url(url, None::<&str>).map_err(|e| {
            LauncherError::pack(ErrorCode::LinkRefused, "That link can't be opened").with_detail(e)
        }),
    )
}

/// The canonical invite a pasted link stands for (an invite, or the invite page's Copy modpack
/// link), or `None`. Its errors never quote the link, which holds the token.
#[tauri::command]
pub async fn invite_from_link(core: CoreState<'_>, link: String) -> Res<Option<String>> {
    logged("invite_from_link", core.invite_from_link(&link).await)
}

#[tauri::command]
pub async fn join_preview(core: CoreState<'_>, link: String) -> Res<JoinPreview> {
    logged("join_preview", core.join_preview(&link).await)
}

#[tauri::command]
pub async fn servers_list(
    core: CoreState<'_>,
    query: launcher_core::public_list::ListQuery,
) -> Res<PublicServerPage> {
    logged("servers_list", core.servers_list(query).await)
}

#[tauri::command]
pub async fn servers_icon(
    core: CoreState<'_>,
    token: String,
    icon_version: String,
) -> Res<Option<String>> {
    Ok(core.servers_icon(&token, &icon_version).await)
}

#[tauri::command]
pub async fn server_news(
    core: CoreState<'_>,
    invite: String,
    before: Option<String>,
    limit: u8,
) -> Res<Option<ServerNews>> {
    // Show more's errors show in the dialog and are logged. The line's first page polls on every
    // card and renders nothing on an error, so its failures stay at debug.
    let later = before.is_some();
    let result = core.server_news(&invite, before, limit).await;
    if later {
        return logged("server_news", result);
    }
    if let Err(error) = &result {
        launcher_core::logging::log_quiet("server_news", error);
    }
    result
}

#[tauri::command]
pub async fn server_news_opened(core: CoreState<'_>, invite: String, newest: String) -> Res<()> {
    logged(
        "server_news_opened",
        core.server_news_opened(&invite, &newest).await,
    )
}

#[tauri::command]
pub async fn news_image(
    core: CoreState<'_>,
    invite: String,
    post_id: String,
    image_version: String,
) -> Res<Option<String>> {
    Ok(core.news_image(&invite, &post_id, &image_version).await)
}

#[tauri::command]
pub async fn package_image(
    core: CoreState<'_>,
    invite: String,
    package_id: String,
    image_version: String,
) -> Res<Option<String>> {
    Ok(core
        .package_image(&invite, &package_id, &image_version)
        .await)
}

#[tauri::command]
pub async fn server_site(core: CoreState<'_>, invite: String) -> Res<Option<ServerSiteView>> {
    logged("server_site", core.server_site(&invite).await)
}

#[tauri::command]
pub async fn store_buy(
    core: CoreState<'_>,
    invite: String,
    package_id: String,
    minecraft_name: String,
) -> Res<BuyStarted> {
    logged(
        "store_buy",
        core.store_buy(&invite, &package_id, &minecraft_name).await,
    )
}

/// Polled while the hand-off dialog is open: its failures stay at debug.
#[tauri::command]
pub async fn store_receipt(core: CoreState<'_>, receipt_key: String) -> Res<ReceiptView> {
    let result = core.store_receipt(&receipt_key).await;
    if let Err(error) = &result {
        launcher_core::logging::log_quiet("store_receipt", error);
    }
    result
}

#[tauri::command]
pub async fn store_forget(core: CoreState<'_>, receipt_key: String) -> Res<()> {
    core.store_forget(&receipt_key);
    Ok(())
}

#[tauri::command]
pub async fn store_reopen(core: CoreState<'_>, receipt_key: String) -> Res<()> {
    logged("store_reopen", core.store_reopen(&receipt_key))
}

#[tauri::command]
pub async fn store_report(
    core: CoreState<'_>,
    invite: String,
    reason: String,
    note: String,
) -> Res<()> {
    logged(
        "store_report",
        core.store_report(&invite, &reason, &note).await,
    )
}

#[tauri::command]
pub async fn my_purchases(core: CoreState<'_>) -> Res<Vec<PurchaseView>> {
    logged("my_purchases", core.my_purchases().await)
}

#[tauri::command]
pub async fn cancel_purchase(core: CoreState<'_>, id: String) -> Res<()> {
    logged("cancel_purchase", core.cancel_purchase(&id).await)
}

#[tauri::command]
pub async fn join_add(
    core: CoreState<'_>,
    link: String,
    auto_update: Option<bool>,
) -> Res<Instance> {
    logged("join_add", core.join_add(&link, auto_update).await)
}

#[tauri::command]
pub async fn join_trust(
    core: CoreState<'_>,
    link: String,
    instance: Option<String>,
) -> Res<Option<TrustPrompt>> {
    logged(
        "join_trust",
        core.join_trust(&link, instance.as_deref()).await,
    )
}

#[tauri::command]
pub async fn instance_trust(core: CoreState<'_>, id: String) -> Res<Option<TrustPrompt>> {
    logged("instance_trust", core.instance_trust(&id).await)
}

#[tauri::command]
pub async fn instance_trust_set(
    core: CoreState<'_>,
    id: String,
    auto_update: bool,
) -> Res<Instance> {
    logged(
        "instance_trust_set",
        core.instance_trust_set(&id, auto_update).await,
    )
}

#[tauri::command]
pub async fn instance_trust_forget(core: CoreState<'_>, id: String) -> Res<Instance> {
    logged(
        "instance_trust_forget",
        core.instance_trust_forget(&id).await,
    )
}

#[tauri::command]
pub async fn server_status(core: CoreState<'_>, id: String) -> Res<ServerStatusView> {
    logged("server_status", core.server_status(&id).await)
}

#[tauri::command]
pub async fn server_relink(
    core: CoreState<'_>,
    id: String,
    link: String,
    auto_update: Option<bool>,
) -> Res<Instance> {
    logged(
        "server_relink",
        core.server_relink(&id, &link, auto_update).await,
    )
}

#[tauri::command]
pub async fn server_link(
    core: CoreState<'_>,
    id: String,
    link: String,
    auto_update: Option<bool>,
) -> Res<Instance> {
    logged(
        "server_link",
        core.server_link(&id, &link, auto_update).await,
    )
}

#[tauri::command]
pub async fn server_unlink(core: CoreState<'_>, id: String) -> Res<Instance> {
    logged("server_unlink", core.server_unlink(&id).await)
}

#[tauri::command]
pub async fn perland_status(core: CoreState<'_>) -> Res<PerlandStatus> {
    logged("perland_status", core.perland_status().await)
}

#[tauri::command]
pub async fn perland_sign_in(core: CoreState<'_>, language: String) -> Res<Option<PerlandAccount>> {
    logged("perland_sign_in", core.perland_sign_in(&language).await)
}

#[tauri::command]
pub async fn perland_sign_in_reopen(core: CoreState<'_>) -> Res<()> {
    logged("perland_sign_in_reopen", core.perland_sign_in_reopen())
}

#[tauri::command]
pub async fn perland_sign_in_cancel(core: CoreState<'_>) -> Res<()> {
    core.perland_sign_in_cancel();
    Ok(())
}

/// Opened from Rust, like `open_link`, so the webview's opener scope stays as narrow as it was.
#[tauri::command]
pub async fn perland_manage(core: CoreState<'_>, stack: String) -> Res<()> {
    logged("perland_manage", core.perland_manage(&stack))
}

#[tauri::command]
pub async fn perland_sign_out(core: CoreState<'_>) -> Res<()> {
    logged("perland_sign_out", core.perland_sign_out().await)
}

#[tauri::command]
pub async fn perland_account_email_start(
    core: CoreState<'_>,
    email: String,
    language: String,
) -> Res<EmailCodeSent> {
    logged(
        "perland_account_email_start",
        core.perland_account_email_start(&email, &language).await,
    )
}

#[tauri::command]
pub async fn perland_account_email_verify(
    core: CoreState<'_>,
    email: String,
    code: String,
) -> Res<PerlandAccount> {
    logged(
        "perland_account_email_verify",
        core.perland_account_email_verify(&email, &code).await,
    )
}

#[tauri::command]
pub async fn perland_link_code(core: CoreState<'_>) -> Res<LinkCodeView> {
    logged("perland_link_code", core.perland_link_code().await)
}

#[tauri::command]
pub async fn perland_link_poll(core: CoreState<'_>) -> Res<Option<String>> {
    logged("perland_link_poll", core.perland_link_poll().await)
}

#[tauri::command]
pub async fn perland_unlink(core: CoreState<'_>) -> Res<()> {
    logged("perland_unlink", core.perland_unlink().await)
}

#[tauri::command]
pub async fn perland_stats(core: CoreState<'_>) -> Res<Option<PerlandStats>> {
    logged("perland_stats", core.perland_stats().await)
}

#[tauri::command]
pub async fn your_servers(core: CoreState<'_>) -> Res<Option<YourServersPage>> {
    logged("your_servers", core.your_servers().await)
}

/// Fire and forget: never fails.
#[tauri::command]
pub async fn your_servers_follow(core: CoreState<'_>, invite: String) -> Res<()> {
    core.your_servers_follow(&invite).await;
    Ok(())
}

#[tauri::command]
pub async fn your_servers_unfollow(core: CoreState<'_>, invite: String) -> Res<()> {
    logged(
        "your_servers_unfollow",
        core.your_servers_unfollow(&invite).await,
    )
}

#[tauri::command]
pub async fn your_servers_forget(core: CoreState<'_>, invite: String) -> Res<()> {
    logged(
        "your_servers_forget",
        core.your_servers_forget(&invite).await,
    )
}

/// Fire and forget: never fails.
#[tauri::command]
pub async fn your_servers_joined(core: CoreState<'_>, invite: String) -> Res<()> {
    core.your_servers_joined(&invite).await;
    Ok(())
}

#[tauri::command]
pub async fn free_server(core: CoreState<'_>) -> Res<Option<FreeServerPage>> {
    logged("free_server", core.free_server().await)
}

#[tauri::command]
pub async fn free_server_create(
    core: CoreState<'_>,
    name: String,
    kind: String,
    version: Option<String>,
    modrinth_version_id: Option<String>,
    settings: Option<FreeServerSettings>,
    language: String,
) -> Res<FreeServerCard> {
    logged(
        "free_server_create",
        core.free_server_create(
            &name,
            &kind,
            version,
            modrinth_version_id,
            settings,
            &language,
        )
        .await,
    )
}

#[tauri::command]
pub async fn free_server_start(core: CoreState<'_>) -> Res<FreeServerCard> {
    logged("free_server_start", core.free_server_start().await)
}

#[tauri::command]
pub async fn free_server_delete(core: CoreState<'_>) -> Res<bool> {
    logged("free_server_delete", core.free_server_delete().await)
}

#[tauri::command]
pub async fn free_server_play(core: CoreState<'_>) -> Res<String> {
    logged("free_server_play", core.free_server_play().await)
}

#[tauri::command]
pub async fn managed_servers(core: CoreState<'_>) -> Res<Vec<ManagedServer>> {
    logged("managed_servers", core.managed_servers().await)
}

#[tauri::command]
pub async fn manage_detail(
    core: CoreState<'_>,
    tenant_id: String,
    stack: String,
) -> Res<ManageDetail> {
    logged(
        "manage_detail",
        core.manage_detail(&tenant_id, &stack).await,
    )
}

#[tauri::command]
pub async fn manage_action(
    core: CoreState<'_>,
    tenant_id: String,
    stack: String,
    action: String,
) -> Res<()> {
    logged(
        "manage_action",
        core.manage_action(&tenant_id, &stack, &action).await,
    )
}

#[tauri::command]
pub async fn manage_diagnosis(
    core: CoreState<'_>,
    tenant_id: String,
    stack: String,
) -> Res<ManageDiagnosis> {
    logged(
        "manage_diagnosis",
        core.manage_diagnosis(&tenant_id, &stack).await,
    )
}

#[tauri::command]
pub async fn manage_players(
    core: CoreState<'_>,
    tenant_id: String,
    stack: String,
) -> Res<ManagePlayers> {
    logged(
        "manage_players",
        core.manage_players(&tenant_id, &stack).await,
    )
}

#[tauri::command]
pub async fn manage_players_change(
    core: CoreState<'_>,
    tenant_id: String,
    stack: String,
    change: ManageListChange,
) -> Res<Vec<ManageChangeResult>> {
    logged(
        "manage_players_change",
        core.manage_players_change(&tenant_id, &stack, change).await,
    )
}

#[tauri::command]
pub async fn manage_settings(
    core: CoreState<'_>,
    tenant_id: String,
    stack: String,
) -> Res<ManageSettings> {
    logged(
        "manage_settings",
        core.manage_settings(&tenant_id, &stack).await,
    )
}

#[tauri::command]
pub async fn manage_settings_save(
    core: CoreState<'_>,
    tenant_id: String,
    stack: String,
    save: ManageSettingsSave,
) -> Res<ManageSaved> {
    logged(
        "manage_settings_save",
        core.manage_settings_save(&tenant_id, &stack, save).await,
    )
}

#[tauri::command]
pub async fn manage_console(
    core: CoreState<'_>,
    tenant_id: String,
    stack: String,
    command: String,
    confirm: bool,
) -> Res<ManageConsoleReply> {
    logged(
        "manage_console",
        core.manage_console(&tenant_id, &stack, &command, confirm)
            .await,
    )
}

/// Follows the server's console log as `server_log` events until closed.
#[tauri::command]
pub async fn manage_console_open(core: CoreState<'_>, tenant_id: String, stack: String) -> Res<()> {
    logged(
        "manage_console_open",
        core.inner().manage_console_open(&tenant_id, &stack).await,
    )
}

#[tauri::command]
pub async fn manage_console_close(
    core: CoreState<'_>,
    tenant_id: String,
    stack: String,
) -> Res<()> {
    core.manage_console_close(&tenant_id, &stack);
    Ok(())
}

/// Opened from Rust, like `perland_manage`: the URL can hold a one-time sign-in code.
#[tauri::command]
pub async fn manage_open_panel(
    core: CoreState<'_>,
    tenant_id: String,
    stack: Option<String>,
) -> Res<()> {
    logged(
        "manage_open_panel",
        core.manage_open_panel(&tenant_id, stack).await,
    )
}

/// The panel's account page, opened from Rust for the same reason.
#[tauri::command]
pub async fn perland_open_account(core: CoreState<'_>) -> Res<()> {
    logged("perland_open_account", core.perland_open_account().await)
}

/// Called by the close dialog. Stopping waits a few seconds so the kills land before exit;
/// keeping the games playing counts their time so far, as nothing tracks them after exit.
#[tauri::command]
pub async fn quit(app: AppHandle, core: CoreState<'_>, stop_games: bool) -> Res<()> {
    if stop_games {
        core.stop_all(Duration::from_secs(5)).await;
    } else {
        core.record_running_playtime().await;
    }
    app.exit(0);
    Ok(())
}

#[tauri::command]
pub async fn diagnostics_export(core: CoreState<'_>, path: PathBuf) -> Res<String> {
    logged(
        "diagnostics_export",
        core.diagnostics_export(path, crate::host::os_description())
            .await,
    )
    .map(|p| p.display().to_string())
}

#[tauri::command]
pub async fn friends_check(
    core: CoreState<'_>,
    id: String,
) -> Res<launcher_app::dto::FriendsCheck> {
    logged("friends_check", core.friends_check(&id).await)
}

#[tauri::command]
pub async fn friends_create(
    core: CoreState<'_>,
    id: String,
    name: String,
    settings: Option<FreeServerSettings>,
    language: String,
) -> Res<FreeServerCard> {
    logged(
        "friends_create",
        core.friends_create(&id, &name, settings, &language).await,
    )
}

#[tauri::command]
pub async fn creatable_teams(core: CoreState<'_>) -> Res<Vec<launcher_app::dto::CreatableTeam>> {
    logged("creatable_teams", core.creatable_teams().await)
}

#[tauri::command]
pub async fn team_room(core: CoreState<'_>, tenant_id: String) -> Res<launcher_app::dto::TeamRoom> {
    logged("team_room", core.team_room(&tenant_id).await)
}

#[tauri::command]
pub async fn team_versions(
    core: CoreState<'_>,
    tenant_id: String,
    server_type: String,
    minecraft: Option<String>,
) -> Res<Vec<launcher_core::perland::EngineVersion>> {
    logged(
        "team_versions",
        core.team_versions(&tenant_id, &server_type, minecraft)
            .await,
    )
}

#[tauri::command]
pub async fn team_create(
    core: CoreState<'_>,
    request: launcher_app::dto::TeamCreateRequest,
) -> Res<launcher_app::dto::TeamServerCreated> {
    logged("team_create", core.team_create(request).await)
}

#[tauri::command]
pub async fn team_check(
    core: CoreState<'_>,
    tenant_id: String,
    id: String,
) -> Res<launcher_app::dto::FriendsCheck> {
    logged("team_check", core.team_check(&tenant_id, &id).await)
}

#[tauri::command]
pub async fn team_create_from_instance(
    core: CoreState<'_>,
    request: launcher_app::dto::TeamInstanceRequest,
) -> Res<launcher_app::dto::TeamServerCreated> {
    logged(
        "team_create_from_instance",
        core.team_create_from_instance(request).await,
    )
}

#[tauri::command]
pub async fn share_preview(
    core: CoreState<'_>,
    id: String,
) -> Res<launcher_app::dto::SharePreview> {
    logged("share_preview", core.share_preview(&id).await)
}

#[tauri::command]
pub async fn share_export(
    core: CoreState<'_>,
    id: String,
    choice: launcher_core::share::ShareChoice,
    path: PathBuf,
) -> Res<String> {
    logged("share_export", core.share_export(&id, choice, path).await)
        .map(|p| p.display().to_string())
}

/// Reveals the file the last share wrote. The path never comes from the webview.
#[tauri::command]
pub fn share_reveal(app: AppHandle, core: CoreState<'_>) -> Res<()> {
    if let Some(path) = core.share_last() {
        let _ = app.opener().reveal_item_in_dir(path);
    }
    Ok(())
}

/// Reveals the file the last export wrote. The path never comes from the webview.
#[tauri::command]
pub fn diagnostics_reveal(app: AppHandle, core: CoreState<'_>) -> Res<()> {
    if let Some(path) = core.diagnostics_last() {
        let _ = app.opener().reveal_item_in_dir(path);
    }
    Ok(())
}

// The Skins screen (see `launcher_app::skins`). Textures cross as PNG `data:` URLs.

#[tauri::command]
pub async fn skins_list(
    core: CoreState<'_>,
    owner: Option<String>,
    starter: Option<String>,
) -> Res<Vec<launcher_core::skins_library::SkinEntry>> {
    logged(
        "skins_list",
        core.skins_list(owner.as_deref(), starter.as_deref()).await,
    )
}

#[tauri::command]
pub async fn skin_texture(core: CoreState<'_>, id: String) -> Res<String> {
    logged("skin_texture", core.skin_texture(&id).await)
}

#[tauri::command]
pub async fn skin_create(
    core: CoreState<'_>,
    name: String,
    model: launcher_core::skins_library::SkinModel,
    texture: String,
    owner: Option<String>,
    seeded: Option<bool>,
) -> Res<launcher_core::skins_library::SkinEntry> {
    logged(
        "skin_create",
        core.skin_create(
            &name,
            model,
            &texture,
            owner.as_deref(),
            seeded.unwrap_or(false),
        )
        .await,
    )
}

#[tauri::command]
pub async fn skin_import(
    core: CoreState<'_>,
    path: PathBuf,
    owner: Option<String>,
) -> Res<launcher_core::skins_library::SkinEntry> {
    logged(
        "skin_import",
        core.skin_import(path, owner.as_deref()).await,
    )
}

#[tauri::command]
pub async fn skin_save(
    core: CoreState<'_>,
    id: String,
    texture: String,
) -> Res<launcher_core::skins_library::SkinEntry> {
    logged("skin_save", core.skin_save(&id, &texture).await)
}

#[tauri::command]
pub async fn skin_update(
    core: CoreState<'_>,
    id: String,
    name: Option<String>,
    model: Option<launcher_core::skins_library::SkinModel>,
) -> Res<launcher_core::skins_library::SkinEntry> {
    logged("skin_update", core.skin_update(&id, name, model).await)
}

#[tauri::command]
pub async fn skin_duplicate(
    core: CoreState<'_>,
    id: String,
    name: String,
) -> Res<launcher_core::skins_library::SkinEntry> {
    logged("skin_duplicate", core.skin_duplicate(&id, &name).await)
}

#[tauri::command]
pub async fn skin_reorder(
    core: CoreState<'_>,
    owner: Option<String>,
    ids: Vec<String>,
) -> Res<Vec<launcher_core::skins_library::SkinEntry>> {
    logged(
        "skin_reorder",
        core.skin_reorder(owner.as_deref(), &ids).await,
    )
}

#[tauri::command]
pub async fn skin_delete(core: CoreState<'_>, id: String) -> Res<()> {
    logged("skin_delete", core.skin_delete(&id).await)
}

#[tauri::command]
pub async fn skin_export(core: CoreState<'_>, id: String, path: PathBuf) -> Res<String> {
    logged("skin_export", core.skin_export(&id, path).await).map(|p| p.display().to_string())
}

#[tauri::command]
pub async fn skin_versions(
    core: CoreState<'_>,
    id: String,
) -> Res<Vec<launcher_core::skins_library::SkinVersion>> {
    logged("skin_versions", core.skin_versions(&id).await)
}

#[tauri::command]
pub async fn skin_version_texture(core: CoreState<'_>, id: String, version: String) -> Res<String> {
    logged(
        "skin_version_texture",
        core.skin_version_texture(&id, &version).await,
    )
}

#[tauri::command]
pub async fn skin_restore(
    core: CoreState<'_>,
    id: String,
    version: String,
) -> Res<launcher_core::skins_library::SkinEntry> {
    logged("skin_restore", core.skin_restore(&id, &version).await)
}

#[tauri::command]
pub async fn skin_version_copy(
    core: CoreState<'_>,
    id: String,
    version: String,
    name: String,
) -> Res<launcher_core::skins_library::SkinEntry> {
    logged(
        "skin_version_copy",
        core.skin_version_copy(&id, &version, &name).await,
    )
}

#[tauri::command]
pub async fn skin_versions_clear(core: CoreState<'_>, id: String) -> Res<()> {
    logged("skin_versions_clear", core.skin_versions_clear(&id).await)
}

#[tauri::command]
pub async fn skin_checkpoint(core: CoreState<'_>, id: String) -> Res<()> {
    logged("skin_checkpoint", core.skin_checkpoint(&id).await)
}

#[tauri::command]
pub async fn player_skin(
    core: CoreState<'_>,
    uuid: String,
) -> Res<launcher_app::skins::PlayerSkin> {
    logged("player_skin", core.player_skin(&uuid).await)
}

#[tauri::command]
pub async fn skin_current(
    core: CoreState<'_>,
    uuid: String,
) -> Res<Option<launcher_app::skins::CurrentSkin>> {
    logged("skin_current", core.skin_current(&uuid).await)
}

#[tauri::command]
pub async fn skin_sync_current(
    core: CoreState<'_>,
    uuid: String,
    name: String,
) -> Res<Option<launcher_core::skins_library::SkinEntry>> {
    logged(
        "skin_sync_current",
        core.skin_sync_current(&uuid, &name).await,
    )
}

#[tauri::command]
pub async fn skin_catalog(core: CoreState<'_>) -> Res<launcher_app::skins::CatalogAnswer> {
    Ok(core.skin_catalog().await)
}

#[tauri::command]
pub async fn skin_catalog_file(core: CoreState<'_>, sha256: String) -> Res<String> {
    logged("skin_catalog_file", core.skin_catalog_file(&sha256).await)
}

#[tauri::command]
pub async fn skin_painting(core: CoreState<'_>, id: String) -> Res<Option<String>> {
    logged("skin_painting", core.skin_painting(&id).await)
}

#[tauri::command]
pub async fn skin_look_save(
    core: CoreState<'_>,
    id: String,
    look: launcher_core::skins_library::SkinLook,
    painting: Option<String>,
    texture: String,
) -> Res<launcher_core::skins_library::SkinEntry> {
    logged(
        "skin_look_save",
        core.skin_look_save(&id, look, painting.as_deref(), &texture)
            .await,
    )
}

#[tauri::command]
pub async fn skin_look_clear(
    core: CoreState<'_>,
    id: String,
) -> Res<launcher_core::skins_library::SkinEntry> {
    logged("skin_look_clear", core.skin_look_clear(&id).await)
}

#[tauri::command]
pub async fn skin_wear(
    core: CoreState<'_>,
    id: String,
    uuid: String,
) -> Res<Vec<launcher_core::skins_library::SkinEntry>> {
    logged("skin_wear", core.skin_wear(&id, &uuid).await)
}
