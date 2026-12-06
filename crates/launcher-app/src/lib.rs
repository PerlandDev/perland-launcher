//! Everything the desktop app does, as plain Rust: commands in, events out. No Tauri here,
//! so all of it is testable with the fakes in `testing`.
pub mod app;
pub mod browse;
pub mod browser;
mod continue_play;
mod crash_fixes;
pub mod deep_link;
mod dropped;
pub mod dto;
pub mod events;
pub mod folders;
mod free_servers;
mod friends;
mod import;
#[cfg(test)]
mod live_tests;
pub mod logged;
pub mod logs;
pub mod manage;
mod manage_console;
pub mod medals;
mod minecraft_link;
pub mod msa;
mod news;
mod packs;
pub mod perland;
mod public_servers;
mod restore;
pub mod runner;
mod runs;
mod server_pack;
mod servers;
mod share;
pub mod skins;
mod team_create;
pub mod telemetry;
#[cfg(test)]
pub(crate) mod testing;
mod trust;
pub mod updates;
mod your_servers;

pub use app::{AppConfig, AppCore};
pub use browser::{Browser, CoreBrowser};
pub use events::{AppEvent, ExitInfo, Host, RunStateKind, SignInWindow};
pub use manage::{CoreStack, StackApi};
pub use msa::{CoreMsa, MsaApi};
pub use perland::{CorePlayer, PlayerApi};
pub use runner::{CoreRunner, Kill, Runner, RunningGame};
