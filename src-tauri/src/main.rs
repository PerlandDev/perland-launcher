// No console window in release builds on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
#[cfg(target_os = "linux")]
mod folders;
mod host;
mod updater;

use std::{path::PathBuf, sync::Arc};

use launcher_app::{AppConfig, AppCore, CoreMsa, CoreRunner};
use launcher_core::{
    accounts::BuildKind,
    download::Downloader,
    install::Installer,
    meta::MetaClient,
    msa::{
        secrets::{FallbackSecrets, KeyringSecrets},
        MsaEndpoints,
    },
    paths::LauncherDirs,
    platform::Platform,
};
use tauri::{Emitter, Manager, WindowEvent};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_window_state::StateFlags;

/// The window's host, logging what matters on its way (the launcher log) and reporting the
/// errors (anonymous error reports, when the player shares them).
pub type Host =
    launcher_app::logged::LoggedHost<launcher_app::telemetry::ReportingHost<host::TauriHost>>;
pub type Core = AppCore<CoreRunner, Host>;
pub type Updates = launcher_app::updates::Updates<updater::TauriUpdateSource, Host>;

const CLOSE_REQUESTED: &str = "launcher://close-requested";

fn main() {
    // Before WebKitGTK starts: with some graphics drivers its DMABUF renderer leaves the window blank.
    #[cfg(target_os = "linux")]
    for (name, value) in launcher_core::webview::linux_env(|name| std::env::var_os(name).is_some())
    {
        std::env::set_var(name, value);
    }
    launcher_core::logging::init(&LauncherDirs::new(data_root()));
    tauri::Builder::default()
        // Must be first: a second launch focuses the running launcher instead.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
                // The Microsoft sign-in window opens centred each time.
                .with_filter(|label| !host::is_sign_in_window(label))
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            // Before the window lays out any text: unhinted glyphs, so text runs as wide as on
            // Windows (see `LINUX_FONT_HINT_STYLE`).
            #[cfg(target_os = "linux")]
            if let Some(settings) = gtk::Settings::default() {
                use gtk::glib::prelude::ObjectExt;
                let (name, value) = launcher_core::webview::LINUX_FONT_HINT_STYLE;
                settings.set_property(name, value);
            }
            // The window is built here rather than from the config so that DevTools exist only
            // while developing (`tauri dev`): tester builds have debug assertions on, which would
            // otherwise turn them on (and "Inspect" in the page menu) for players.
            let window = app
                .config()
                .app
                .windows
                .iter()
                .find(|w| w.label == "main")
                .ok_or("the main window is missing from tauri.conf.json")?
                .clone();
            // It opens hidden (`visible: false`) on the room's dark ground rather than the webview's
            // white: the UI shows it once its first screen is drawn in the player's theme
            // (`RevealWindow`). Should the UI never get that far, it shows anyway after a few seconds.
            let main = tauri::WebviewWindowBuilder::from_config(app.handle(), &window)?
                .devtools(cfg!(dev))
                .background_color(tauri::window::Color(0x18, 0x14, 0x10, 0xff))
                .build()?;
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_secs(4)).await;
                if !main.is_visible().unwrap_or(true) {
                    tracing::warn!("the UI didn't show the window; showing it");
                    let _ = main.show();
                }
            });
            let telemetry = build_telemetry();
            launcher_app::telemetry::set_app_telemetry(telemetry.clone());
            launcher_app::telemetry::install_panic_hook(telemetry.clone());
            // One host for the core and the updater.
            let host = Arc::new(launcher_app::logged::LoggedHost(
                launcher_app::telemetry::ReportingHost::new(
                    host::TauriHost::new(app.handle().clone()),
                    telemetry.clone(),
                ),
            ));
            let core = build_core(host.clone(), telemetry.clone())?;
            app.manage(core.clone());
            // Reads the player's switch: until this returns, nothing is collected.
            tauri::async_runtime::block_on(core.telemetry_begin());
            let pinging = core.clone();
            tauri::async_runtime::spawn(async move {
                pinging.telemetry_start().await;
            });
            let medals = core.clone();
            tauri::async_runtime::spawn(async move {
                medals.medals_start().await;
            });
            let build = BuildKind::current();
            // Not `settings_get`: its one-time damaged-settings warning would go to no listener.
            let channel = tauri::async_runtime::block_on(core.update_channel());
            tracing::info!(
                version = env!("CARGO_PKG_VERSION"),
                build = ?build,
                channel = ?channel,
                os = std::env::consts::OS,
                arch = std::env::consts::ARCH,
                "Perland Launcher started"
            );
            let updates = Updates::new(
                Arc::new(updater::TauriUpdateSource::new(app.handle().clone())),
                host,
                build,
                channel,
            );
            updates.set_telemetry(telemetry);
            app.manage(updates.clone());
            tauri::async_runtime::spawn(async move {
                updates
                    .run(
                        launcher_app::updates::START_DELAY,
                        launcher_app::updates::RECHECK_EVERY,
                    )
                    .await;
            });
            // Installers register the scheme (NSIS, the .deb); a dev run or an AppImage registers
            // itself (per user, no admin).
            #[cfg(any(windows, target_os = "linux"))]
            if launcher_app::deep_link::should_self_register(
                cfg!(debug_assertions),
                cfg!(windows),
                std::env::var_os("APPIMAGE").is_some(),
            ) {
                if let Err(e) = app.deep_link().register_all() {
                    tracing::warn!(error = %e, "couldn't register perland:// links");
                }
            }
            // Started by a link…
            if let Ok(Some(urls)) = app.deep_link().get_current() {
                for url in urls {
                    core.deep_link(url.as_str());
                }
            }
            // …or handed one while running (a second launch, through single-instance).
            let linked = core.clone();
            app.deep_link().on_open_url(move |event| {
                for url in event.urls() {
                    linked.deep_link(url.as_str());
                }
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing while a game runs asks first (the UI shows the dialog).
            if let WindowEvent::CloseRequested { api, .. } = event {
                if let Some(core) = window.try_state::<Arc<Core>>() {
                    if core.has_active_runs() {
                        api.prevent_close();
                        let _ = window.emit(CLOSE_REQUESTED, ());
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::settings_get,
            commands::settings_set,
            commands::instances_list,
            commands::instance_reorder,
            commands::playtime_list,
            commands::medals_view,
            commands::instance_create,
            commands::import_inspect,
            commands::import_instance,
            commands::import_cancel,
            commands::instance_update,
            commands::instance_rename,
            commands::instance_delete,
            commands::catalog_minecraft,
            commands::catalog_loaders,
            commands::accounts_list,
            commands::account_add_offline,
            commands::account_rename_offline,
            commands::account_set_active,
            commands::account_remove,
            commands::account_sign_in_microsoft,
            commands::account_sign_in_cancel,
            commands::account_ready,
            commands::account_face,
            commands::play,
            commands::continue_target,
            commands::play_continue,
            commands::play_repair,
            commands::stop,
            commands::run_states,
            commands::log_tail,
            commands::mods_list,
            commands::mod_icon,
            commands::mod_set_enabled,
            commands::mods_add,
            commands::drop_inspect,
            commands::drop_add,
            commands::mod_remove,
            commands::content_list,
            commands::shader_support,
            commands::content_remove,
            commands::open_folder,
            commands::java_test,
            commands::java_overview,
            commands::pack_add,
            commands::play_answer,
            commands::pack_update,
            commands::pack_update_again,
            commands::restore_point,
            commands::restore_go_back,
            commands::pack_status,
            commands::pack_contents,
            commands::pack_set_optional,
            commands::manual_import,
            commands::instance_art,
            commands::instance_art_set,
            commands::instance_screenshots,
            commands::instance_screenshot,
            commands::instance_icon_set,
            commands::instance_banner_view_set,
            commands::deep_link_take,
            commands::browse_search,
            commands::browse_categories,
            commands::browse_project,
            commands::browse_versions,
            commands::browse_image,
            commands::browse_installed,
            commands::browse_plan,
            commands::browse_install,
            commands::open_link,
            commands::invite_from_link,
            commands::join_preview,
            commands::servers_list,
            commands::servers_icon,
            commands::server_news,
            commands::server_news_opened,
            commands::news_image,
            commands::join_add,
            commands::join_trust,
            commands::instance_trust,
            commands::instance_trust_set,
            commands::instance_trust_forget,
            commands::server_status,
            commands::server_relink,
            commands::server_link,
            commands::server_unlink,
            commands::perland_status,
            commands::perland_sign_in,
            commands::perland_sign_in_reopen,
            commands::perland_sign_in_cancel,
            commands::perland_manage,
            commands::perland_sign_out,
            commands::perland_account_email_start,
            commands::perland_account_email_verify,
            commands::perland_link_code,
            commands::perland_link_poll,
            commands::perland_unlink,
            commands::perland_stats,
            commands::your_servers,
            commands::your_servers_follow,
            commands::your_servers_unfollow,
            commands::your_servers_forget,
            commands::your_servers_joined,
            commands::free_server,
            commands::free_server_create,
            commands::free_server_start,
            commands::free_server_delete,
            commands::free_server_play,
            commands::server_pack,
            commands::server_pack_add,
            commands::server_pack_remove,
            commands::server_pack_undo,
            commands::server_pack_catch_up,
            commands::server_pack_apply,
            commands::managed_servers,
            commands::manage_detail,
            commands::manage_action,
            commands::manage_diagnosis,
            commands::manage_players,
            commands::manage_players_change,
            commands::manage_settings,
            commands::manage_settings_save,
            commands::manage_console,
            commands::manage_console_open,
            commands::manage_console_close,
            commands::manage_open_panel,
            commands::perland_open_account,
            commands::whats_new_seen,
            commands::whats_new_mark,
            commands::telemetry_report,
            commands::update_status,
            commands::update_check,
            commands::update_restart,
            commands::diagnostics_export,
            commands::diagnostics_reveal,
            commands::friends_check,
            commands::friends_create,
            commands::creatable_teams,
            commands::team_room,
            commands::team_versions,
            commands::team_create,
            commands::team_check,
            commands::team_create_from_instance,
            commands::share_preview,
            commands::share_export,
            commands::share_reveal,
            commands::skins_list,
            commands::skin_texture,
            commands::skin_create,
            commands::skin_import,
            commands::skin_save,
            commands::skin_update,
            commands::skin_duplicate,
            commands::skin_reorder,
            commands::skin_versions,
            commands::skin_version_texture,
            commands::skin_restore,
            commands::skin_version_copy,
            commands::skin_checkpoint,
            commands::skin_versions_clear,
            commands::skin_delete,
            commands::skin_export,
            commands::skin_current,
            commands::player_skin,
            commands::skin_sync_current,
            commands::skin_wear,
            commands::skin_catalog,
            commands::skin_catalog_file,
            commands::skin_painting,
            commands::skin_look_save,
            commands::skin_look_clear,
            commands::quit,
        ])
        .build(tauri::generate_context!())
        .expect("Perland Launcher failed to start")
        .run(|app, event| {
            // Quitting installs a ready update, unless something still runs (spec §4.3).
            if let tauri::RunEvent::Exit = event {
                if let (Some(core), Some(updates)) = (
                    app.try_state::<Arc<Core>>(),
                    app.try_state::<Arc<Updates>>(),
                ) {
                    let busy = core.update_blocked();
                    tauri::async_runtime::block_on(updates.on_quit(busy));
                }
            }
        });
}

/// The launcher's data folder. `PERLAND_LAUNCHER_ROOT` points development runs at a scratch
/// one. With neither, "." only lets logging start; `build_core` then refuses to start the app.
fn data_root() -> PathBuf {
    root_from_env().unwrap_or_else(|| PathBuf::from("."))
}

fn root_from_env() -> Option<PathBuf> {
    std::env::var_os("PERLAND_LAUNCHER_ROOT")
        .map(PathBuf::from)
        .or_else(LauncherDirs::default_root)
}

/// `PERLAND_SITE_URL`: the Perland site the public server list is read from. An unusable value
/// is ignored, and only that fact is logged: the value could be anything.
fn site_override(raw: Option<&str>) -> Option<launcher_core::invite::Url> {
    let raw = raw?;
    let site = launcher_core::public_list::site_url(raw);
    if site.is_none() {
        tracing::warn!("PERLAND_SITE_URL isn't an https site (or http on this computer); ignored");
    }
    site
}

/// `PERLAND_PANEL_URL`: the Perland panel, where Manage in Perland opens a server the player
/// owns. Read when the app starts, else as it was when the app was built (the Release workflow
/// passes the repository variable); unset or unusable, the launcher offers no Manage in Perland.
fn panel_url(run: Option<&str>, built: Option<&str>) -> Option<launcher_core::invite::Url> {
    let raw = run.or(built).filter(|raw| !raw.trim().is_empty())?;
    let panel = launcher_core::perland::panel_url(raw);
    if panel.is_none() {
        tracing::warn!(
            "PERLAND_PANEL_URL isn't an https address (or http on this computer); ignored"
        );
    }
    panel
}

/// Anonymous error reports and usage counts: off in a dev build, with
/// `PERLAND_LAUNCHER_TELEMETRY=0`, and with a scratch data folder (`PERLAND_LAUNCHER_ROOT`),
/// unless `PERLAND_LAUNCHER_TELEMETRY_URL` names an Engine to test against. The player's own
/// switch is read later (`telemetry_begin`).
fn build_telemetry() -> Arc<launcher_app::telemetry::Telemetry> {
    use launcher_app::telemetry::{mode, Telemetry, TelemetryConfig, ENDPOINT_ENV, SWITCH_ENV};
    let version = env!("CARGO_PKG_VERSION");
    let site = site_override(std::env::var("PERLAND_SITE_URL").ok().as_deref())
        .or_else(|| launcher_core::public_list::site_url(launcher_core::public_list::DEFAULT_SITE));
    let (Some(root), Some(site), Ok(http)) =
        (root_from_env(), site, launcher_core::http::client(version))
    else {
        return Telemetry::off();
    };
    Telemetry::new(TelemetryConfig {
        mode: mode(
            BuildKind::current(),
            std::env::var(SWITCH_ENV).ok().as_deref(),
            std::env::var_os("PERLAND_LAUNCHER_ROOT").is_some(),
            std::env::var(ENDPOINT_ENV).ok().as_deref(),
            site,
        ),
        data_root: LauncherDirs::new(root).root().to_path_buf(),
        launcher_version: version.to_string(),
        http,
    })
}

fn build_core(
    host: Arc<Host>,
    telemetry: Arc<launcher_app::telemetry::Telemetry>,
) -> Result<Arc<Core>, Box<dyn std::error::Error>> {
    let root = root_from_env().ok_or("couldn't find a data folder")?;
    let dirs = LauncherDirs::new(root);
    let version = env!("CARGO_PKG_VERSION").to_string();
    let http = launcher_core::http::client(&version)?;
    let meta = MetaClient::new(http.clone(), dirs.meta());
    let installer = Arc::new(Installer {
        dirs: dirs.clone(),
        meta: meta.clone(),
        downloader: Downloader::new(http.clone()),
        platform: Platform::current(),
    });
    let browse = launcher_core::browse::Browse::new(
        http.clone(),
        launcher_core::http::client_without_redirects(&version)?,
        Downloader::new(http.clone()),
        &dirs,
        launcher_core::browse::BrowseConfig::default(),
    );
    let syncer = launcher_core::sync::Syncer::for_installer(installer.clone(), http);
    // Never follows a redirect: one would replay a code or refresh token to another host.
    let msa = Arc::new(CoreMsa::new(
        launcher_core::http::client_without_redirects(&version)?,
        MsaEndpoints::production(),
        // The Azure app when the build has one (a dev run may point at its own; a shipped build
        // uses the one it was built with), else the Minecraft Launcher's client.
        Some(launcher_core::msa::app(
            std::env::var("PERLAND_MS_CLIENT_ID").ok().as_deref(),
            option_env!("PERLAND_MS_CLIENT_ID"),
            BuildKind::current(),
        )),
    ));
    let mut runner = CoreRunner::new(installer, syncer, version.clone(), browse, msa);
    if let Some(site) = site_override(std::env::var("PERLAND_SITE_URL").ok().as_deref()) {
        runner = runner.with_site(site);
    }
    let runner = Arc::new(runner);
    let config = AppConfig {
        dirs,
        build: BuildKind::current(),
        launcher_version: version,
        system_memory_mb: host::system_memory_mb(),
        graphics: launcher_core::graphics::detect(),
        downloads_dir: launcher_core::sync::manual::downloads_dir(),
        panel: panel_url(
            std::env::var("PERLAND_PANEL_URL").ok().as_deref(),
            option_env!("PERLAND_PANEL_URL"),
        ),
        telemetry,
    };
    Ok(AppCore::new(
        config,
        meta,
        runner,
        host,
        // Where there is no credential store, the Microsoft sign-in lasts until the launcher closes.
        Arc::new(FallbackSecrets::new(KeyringSecrets::new())),
    ))
}
