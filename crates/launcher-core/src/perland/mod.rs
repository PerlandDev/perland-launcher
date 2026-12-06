//! Perland player accounts: the Engine's `/api/v1/player` routes. A player token is a
//! credential: nothing here prints one, and every error names the Engine's host only.
pub mod api;
pub mod auth;
pub mod log_stream;
pub mod loopback;
pub mod oauth;
pub mod panel;
pub mod pkce;
pub mod session;
pub mod session_jwt;
pub mod stacks;
pub mod studio;
pub mod team_create;
mod wire;

pub use api::{
    CreateAllowance, CreateFreeServer, Deletion, DiscordAccount, Disk, EmailStarted, FreeLimits,
    FreeServer, FreeServerSettings, FreeServerState, FreeSettingsLimits, GitHubAccount, LinkCode,
    ManageRefCore, MedalEntry, MemoryLimits, MinecraftAccount, PackLimits, Player, PlayerClient,
    PlayerConfig, PlayerStats, Relation, ServerStats, SignInMethod, StatsInvite, TokenAnswer,
    YourServer,
};
pub use auth::{AuthClient, Handoff, Membership, SessionJwt};
pub use log_stream::{
    follow_logs, follow_logs_after, follow_logs_with, strip_formatting, LogLine, SseEvent,
    SseParser,
};
pub use loopback::{Callback, Language, Loopback, Page};
pub use oauth::{oauth_authorize_url, Discovery, OAuthClient, CLIENT_ID, SCOPE};
pub use panel::{
    account_path, handoff_url, manage_url, panel_page, panel_url, server_path, upgrade_path,
};
pub use pkce::Pkce;
pub use session::{
    KeyringStore, MemoryStore, Profile, SecretError, SecretStore, Session, SessionStore,
};
pub use session_jwt::{jwt_exp, JwtCache, JwtSource, REFRESH_MARGIN_SECS};
pub use stacks::{
    Apply, Ban, BanList, ConsoleReply, Diagnosis, Issue, IssueSubject, Lifecycle, ListKind,
    NameList, NameResult, Online, SettingsDoc, SettingsSaved, StackClient, StackContainer,
    StackDetail, StackIdle, StackItem,
};
pub use studio::{
    DraftItem, DraftRef, DraftWarning, InviteState, OtherDraft, PackDraft, PackMod, PackMods,
    PackOp, PackStep, Saved,
};
pub use team_create::{
    CreateServer, CreatedServer, EngineVersion, ServerCustomization, TeamUsage, UsageAvailable,
    UsageLimits,
};
