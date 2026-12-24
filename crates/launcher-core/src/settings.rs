//! Launcher-wide preferences in `settings.json`.
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::{
    accounts::BuildKind,
    error::{ErrorCode, LauncherError, Result},
    fsutil::write_atomic,
    instances::validate_memory,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Lang {
    En,
    Es,
    Ca,
    Fr,
    De,
    Ru,
    Pt,
    It,
}

impl Lang {
    /// The language's tag, as `settings.json` stores it.
    pub fn tag(self) -> &'static str {
        match self {
            Lang::En => "en",
            Lang::Es => "es",
            Lang::Ca => "ca",
            Lang::Fr => "fr",
            Lang::De => "de",
            Lang::Ru => "ru",
            Lang::Pt => "pt",
            Lang::It => "it",
        }
    }
}

/// How the rail draws instance icons: the notched square, or a pixel-stepped circle.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum IconShape {
    Round,
    /// Also what an unknown shape from a newer launcher loads as, so a downgrade doesn't mark
    /// the whole settings file damaged. (`serde(other)` must be the last variant.)
    #[default]
    #[serde(other)]
    Square,
}

/// The launcher's colour theme. A theme swaps only the neutrals (the room and its steps); the role
/// hues (amber, lime, coral, blue) are the same in every theme.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    Stone,
    Night,
    Forest,
    Nether,
    End,
    Cherry,
    /// The player's own room, mixed from `Settings::custom_room`.
    Custom,
    /// Warm laminate black, the original room. Also what an unknown theme from a newer launcher
    /// loads as. (`serde(other)` must be the last variant.)
    #[default]
    #[serde(other)]
    Laminate,
}

/// The colour of Play and the other keys that act. `Room` keeps the room's own act hue; the
/// others replace it in every room. Lime, coral and blue are never offered: they mean running,
/// failing and in progress.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Accent {
    Amber,
    Orange,
    Pink,
    Violet,
    Cyan,
    Bone,
    /// The room's own. Also what an unknown accent from a newer launcher loads as.
    /// (`serde(other)` must be the last variant.)
    #[default]
    #[serde(other)]
    Room,
}

/// The two colours the player's own room is mixed from, each `#rrggbb` in lower case. Anything
/// else loads and saves as the default colour, so a hand-edited file never breaks the look.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CustomRoom {
    pub background: String,
    pub buttons: String,
}

impl Default for CustomRoom {
    fn default() -> Self {
        Self {
            background: "#101820".into(),
            buttons: "#ff6ad5".into(),
        }
    }
}

impl CustomRoom {
    /// Each colour well-formed and lower case, or the default's.
    fn sanitized(self) -> Self {
        let default = Self::default();
        let keep = |value: String, fallback: String| {
            let ok = value.len() == 7
                && value.starts_with('#')
                && value[1..].chars().all(|c| c.is_ascii_hexdigit());
            if ok {
                value.to_ascii_lowercase()
            } else {
                fallback
            }
        };
        Self {
            background: keep(self.background, default.background),
            buttons: keep(self.buttons, default.buttons),
        }
    }
}

/// The face for body text. Signage (Bungee) never changes.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UiFont {
    /// The operating system's own UI font.
    System,
    /// Atkinson Hyperlegible Next. Also what an unknown font loads as.
    #[default]
    #[serde(other)]
    Hyperlegible,
}

/// How a screen comes in when the player moves to it.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Transitions {
    /// The arcade cabinet's own: a few snapped frames.
    Stepped,
    /// Nothing moves: the screen is simply there.
    Off,
    /// Eased fades and slides. Also what an unknown choice from a newer launcher loads as.
    /// (`serde(other)` must be the last variant.)
    #[default]
    #[serde(other)]
    Smooth,
}

/// How much the launcher moves: its own choice, whatever the operating system asks (many players
/// turn Windows' animations off for speed, not for comfort).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Motion {
    /// Nothing drifts, sweeps or turns: Home's hills, the loading sweeps and the player's figure
    /// stand still, and the interface's own animations snap.
    Reduced,
    /// Everything moves. Also what an unknown choice from a newer launcher loads as.
    /// (`serde(other)` must be the last variant.)
    #[default]
    #[serde(other)]
    Full,
}

/// Whether the player lets the launcher send anonymous error reports and usage counts (see
/// `telemetry`). Nothing is sent until the player has said yes.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DataSharing {
    Share,
    DontShare,
    /// Not answered yet. Also what an unknown value from a newer launcher loads as.
    /// (`serde(other)` must be the last variant.)
    #[default]
    #[serde(other)]
    Ask,
}

impl DataSharing {
    /// True only once the player has said yes.
    pub fn shares(self) -> bool {
        self == DataSharing::Share
    }
}

/// Which graphics card the game is started on (see `graphics`).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GraphicsCard {
    /// The high-performance card.
    Dedicated,
    /// The power-saving card.
    Integrated,
    /// The system decides, as if the launcher had no say. Also what an unknown choice from a
    /// newer launcher loads as. (`serde(other)` must be the last variant.)
    #[default]
    #[serde(other)]
    Automatic,
}

/// Which launcher releases this install follows (spec §4.4).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Channel {
    Stable,
    Beta,
}

impl Channel {
    /// The player's pick, else the build's own channel: beta builds follow beta, the rest stable.
    pub fn effective(choice: Option<Channel>, build: BuildKind) -> Channel {
        choice.unwrap_or(if build == BuildKind::Beta {
            Channel::Beta
        } else {
            Channel::Stable
        })
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub version: u32,
    /// `None` until the player picks one; the UI then follows the OS language.
    pub language: Option<Lang>,
    pub default_memory_mb: u32,
    pub minimize_on_play: bool,
    pub first_run_done: bool,
    /// `None` until the player picks one; then it follows the build (`Channel::effective`).
    pub update_channel: Option<Channel>,
    /// The instance rail shows names and status (wide) rather than icons only.
    pub rail_expanded: bool,
    /// The shape of instance icons in the rail.
    pub icon_shape: IconShape,
    /// The colour theme.
    pub theme: Theme,
    /// The colour of Play and the keys that act.
    pub accent: Accent,
    /// The colours of the player's own room (`Theme::Custom`).
    pub custom_room: CustomRoom,
    /// The body text font.
    pub font: UiFont,
    /// Whether anonymous error reports and usage counts may be sent (see `telemetry`).
    pub anonymous_data: DataSharing,
    /// The graphics card games start on.
    pub graphics_card: GraphicsCard,
    /// How screens come in.
    pub transitions: Transitions,
    /// How much the launcher moves (Personalize → Animations).
    pub motion: Motion,
    /// Glass: away from Home, the instance's art shows blurred through tinted chrome. Off until the
    /// player turns it on in Personalize.
    pub glass: bool,
    /// Scanlines: fine dark lines across Home's art, as on an old screen. On until the player turns
    /// them off in Personalize.
    pub scanlines: bool,
    /// Christmas and Halloween decorate the launcher on their days. On until the player turns it off
    /// in Personalize.
    pub seasonal: bool,
    /// The instances the rail keeps once it holds too many to show them all, in the rail's order.
    /// `None` until the player pins or unpins one; the UI then keeps the first few of the order.
    pub pinned_instances: Option<Vec<String>>,
}

/// The most instances the rail can keep pinned; more never fit the smallest window anyway.
pub const MAX_PINNED: usize = 64;

impl Default for Settings {
    fn default() -> Self {
        Self {
            version: 1,
            language: None,
            default_memory_mb: 4096,
            minimize_on_play: true,
            first_run_done: false,
            update_channel: None,
            rail_expanded: false,
            icon_shape: IconShape::Square,
            theme: Theme::Laminate,
            accent: Accent::Room,
            custom_room: CustomRoom::default(),
            font: UiFont::Hyperlegible,
            anonymous_data: DataSharing::Ask,
            graphics_card: GraphicsCard::Automatic,
            transitions: Transitions::Smooth,
            motion: Motion::Full,
            glass: false,
            scanlines: true,
            seasonal: true,
            pinned_instances: None,
        }
    }
}

impl Settings {
    fn sanitized(self) -> Self {
        let pinned_instances = self.pinned_instances.map(|ids| {
            let mut kept: Vec<String> = Vec::new();
            for id in ids {
                if kept.len() == MAX_PINNED {
                    break;
                }
                if !id.is_empty() && id.len() <= 128 && !kept.contains(&id) {
                    kept.push(id);
                }
            }
            kept
        });
        Self {
            custom_room: self.custom_room.sanitized(),
            pinned_instances,
            ..self
        }
    }
}

pub struct SettingsStore {
    path: PathBuf,
}

impl SettingsStore {
    pub fn new(path: impl Into<PathBuf>) -> Self {
        Self { path: path.into() }
    }

    /// Never fails: a missing file means defaults, a damaged one means defaults plus a warning.
    pub async fn load(&self) -> (Settings, Option<LauncherError>) {
        let bytes = match tokio::fs::read(&self.path).await {
            Ok(bytes) => bytes,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                return (Settings::default(), None)
            }
            Err(e) => return (Settings::default(), Some(damaged(e))),
        };
        match parse(&bytes) {
            Ok(settings) => (settings, None),
            Err(e) => (Settings::default(), Some(damaged(e))),
        }
    }

    pub async fn save(&self, settings: &Settings) -> Result<()> {
        validate_memory(settings.default_memory_mb)?;
        let settings = settings.clone().sanitized();
        let bytes = serialize(&settings).map_err(|e| {
            LauncherError::disk(ErrorCode::DiskWriteFailed, "Couldn't save settings")
                .with_param("item", "settings")
                .with_detail(e)
        })?;
        write_atomic(&self.path, &bytes).await
    }

    /// Writes a file from before `anonymousData` back with both keys, once. A missing file, or
    /// one that won't parse, is left alone. Returns whether it wrote.
    pub async fn migrate(&self) -> Result<bool> {
        let Ok(bytes) = tokio::fs::read(&self.path).await else {
            return Ok(false);
        };
        let Ok(value) = serde_json::from_slice::<serde_json::Value>(&bytes) else {
            return Ok(false);
        };
        if value.get("anonymousData").is_some() {
            return Ok(false);
        }
        let Ok(settings) = parse(&bytes) else {
            return Ok(false);
        };
        self.save(&settings).await?;
        Ok(true)
    }
}

/// Parses the file once as a value, then as `Settings`. A file without `anonymousData` takes
/// its answer from the legacy `shareAnonymousData`: yes was the old default, not an answer, so
/// it asks again; an explicit no stays no.
fn parse(bytes: &[u8]) -> serde_json::Result<Settings> {
    let value: serde_json::Value = serde_json::from_slice(bytes)?;
    let mut settings: Settings = serde_json::from_value(value.clone())?;
    if value.get("anonymousData").is_none() {
        settings.anonymous_data = match value.get("shareAnonymousData") {
            Some(serde_json::Value::Bool(false)) => DataSharing::DontShare,
            _ => DataSharing::Ask,
        };
    }
    Ok(settings.sanitized())
}

/// The file's JSON. It also carries `shareAnonymousData`, which only an older launcher reads:
/// it is on only for an explicit yes, so a downgrade never shares without one.
fn serialize(settings: &Settings) -> serde_json::Result<Vec<u8>> {
    let mut value = serde_json::to_value(settings)?;
    if let Some(map) = value.as_object_mut() {
        map.insert(
            "shareAnonymousData".into(),
            settings.anonymous_data.shares().into(),
        );
    }
    serde_json::to_vec_pretty(&value)
}

fn damaged(e: impl std::fmt::Display) -> LauncherError {
    LauncherError::disk(
        ErrorCode::SettingsDamaged,
        "Your launcher settings couldn't be read, so the defaults are in use",
    )
    .with_fix("Set your preferences again in Settings")
    .with_detail(e)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::accounts::BuildKind;
    use crate::ErrorCode;

    #[tokio::test]
    async fn missing_file_gives_defaults_without_warning() {
        let tmp = tempfile::tempdir().unwrap();
        let store = SettingsStore::new(tmp.path().join("settings.json"));
        let (settings, warning) = store.load().await;
        assert_eq!(settings, Settings::default());
        assert!(warning.is_none());
        assert_eq!(settings.default_memory_mb, 4096);
        assert!(settings.minimize_on_play);
        assert!(!settings.first_run_done);
        assert!(!settings.rail_expanded);
    }

    #[tokio::test]
    async fn transitions_default_to_smooth_round_trip_and_fall_back() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        let store = SettingsStore::new(&path);
        assert_eq!(store.load().await.0.transitions, Transitions::Smooth);

        for (choice, word) in [
            (Transitions::Stepped, "stepped"),
            (Transitions::Off, "off"),
            (Transitions::Smooth, "smooth"),
        ] {
            let chosen = Settings {
                transitions: choice,
                ..Settings::default()
            };
            store.save(&chosen).await.unwrap();
            let raw = std::fs::read_to_string(&path).unwrap();
            assert!(
                raw.contains(&format!("\"transitions\": \"{word}\"")),
                "{raw}"
            );
            assert_eq!(store.load().await, (chosen, None));
        }

        // A choice from a newer launcher is the default here, not damaged settings.
        std::fs::write(&path, r#"{"transitions": "warp"}"#).unwrap();
        let (settings, warning) = store.load().await;
        assert!(warning.is_none(), "{warning:?}");
        assert_eq!(settings.transitions, Transitions::Smooth);
    }

    #[tokio::test]
    async fn motion_is_full_by_default_round_trips_and_falls_back() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        let store = SettingsStore::new(&path);
        // Full, whatever the operating system asks: the launcher's own choice (2026-12-22).
        assert_eq!(store.load().await.0.motion, Motion::Full);

        for (choice, word) in [(Motion::Reduced, "reduced"), (Motion::Full, "full")] {
            let chosen = Settings {
                motion: choice,
                ..Settings::default()
            };
            store.save(&chosen).await.unwrap();
            let raw = std::fs::read_to_string(&path).unwrap();
            assert!(raw.contains(&format!("\"motion\": \"{word}\"")), "{raw}");
            assert_eq!(store.load().await, (chosen, None));
        }

        // An older file has no motion, and a newer launcher's choice reads as the default.
        std::fs::write(&path, r#"{"firstRunDone": true}"#).unwrap();
        assert_eq!(store.load().await.0.motion, Motion::Full);
        std::fs::write(&path, r#"{"motion": "dizzy"}"#).unwrap();
        let (settings, warning) = store.load().await;
        assert!(warning.is_none(), "{warning:?}");
        assert_eq!(settings.motion, Motion::Full);
    }

    #[tokio::test]
    async fn glass_is_off_for_older_files_and_round_trips() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        std::fs::write(&path, r#"{"version": 1, "firstRunDone": true}"#).unwrap();
        let store = SettingsStore::new(&path);
        let (settings, warning) = store.load().await;
        assert!(warning.is_none());
        assert!(!settings.glass);
        assert!(!Settings::default().glass);

        let chosen = Settings {
            glass: true,
            ..settings
        };
        store.save(&chosen).await.unwrap();
        let raw = std::fs::read_to_string(&path).unwrap();
        assert!(raw.contains("\"glass\": true"), "{raw}");
        assert_eq!(store.load().await, (chosen, None));
    }

    #[tokio::test]
    async fn scanlines_are_on_for_older_files_and_round_trip() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        std::fs::write(&path, r#"{"version": 1, "firstRunDone": true}"#).unwrap();
        let store = SettingsStore::new(&path);
        let (settings, warning) = store.load().await;
        assert!(warning.is_none());
        assert!(settings.scanlines);

        let chosen = Settings {
            scanlines: false,
            ..settings
        };
        store.save(&chosen).await.unwrap();
        let raw = std::fs::read_to_string(&path).unwrap();
        assert!(raw.contains("\"scanlines\": false"), "{raw}");
        assert_eq!(store.load().await, (chosen, None));
    }

    #[tokio::test]
    async fn seasonal_is_on_for_older_files_and_round_trips() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        std::fs::write(&path, r#"{"version": 1, "firstRunDone": true}"#).unwrap();
        let store = SettingsStore::new(&path);
        let (settings, warning) = store.load().await;
        assert!(warning.is_none());
        assert!(settings.seasonal);

        let chosen = Settings {
            seasonal: false,
            ..settings
        };
        store.save(&chosen).await.unwrap();
        let raw = std::fs::read_to_string(&path).unwrap();
        assert!(raw.contains("\"seasonal\": false"), "{raw}");
        assert_eq!(store.load().await, (chosen, None));
    }

    #[tokio::test]
    async fn icon_shape_defaults_to_square_and_round_trips() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        std::fs::write(&path, r#"{"firstRunDone": true}"#).unwrap();
        let store = SettingsStore::new(&path);
        let (settings, warning) = store.load().await;
        assert!(warning.is_none());
        assert_eq!(settings.icon_shape, IconShape::Square);

        let round = Settings {
            icon_shape: IconShape::Round,
            ..settings
        };
        store.save(&round).await.unwrap();
        let raw = std::fs::read_to_string(&path).unwrap();
        assert!(raw.contains("\"iconShape\": \"round\""), "{raw}");
        assert_eq!(store.load().await, (round, None));
    }

    #[tokio::test]
    async fn round_trip_in_camel_case() {
        let tmp = tempfile::tempdir().unwrap();
        let store = SettingsStore::new(tmp.path().join("settings.json"));
        let settings = Settings {
            language: Some(Lang::Es),
            first_run_done: true,
            rail_expanded: true,
            ..Settings::default()
        };
        store.save(&settings).await.unwrap();
        let raw = std::fs::read_to_string(tmp.path().join("settings.json")).unwrap();
        assert!(raw.contains("\"language\": \"es\""), "{raw}");
        assert!(raw.contains("\"firstRunDone\": true"), "{raw}");
        assert!(raw.contains("\"railExpanded\": true"), "{raw}");
        assert_eq!(store.load().await, (settings, None));
    }

    #[tokio::test]
    async fn every_language_loads_by_its_tag() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        for lang in [
            Lang::En,
            Lang::Es,
            Lang::Ca,
            Lang::Fr,
            Lang::De,
            Lang::Ru,
            Lang::Pt,
            Lang::It,
        ] {
            std::fs::write(&path, format!(r#"{{"language":"{}"}}"#, lang.tag())).unwrap();
            let (settings, warning) = SettingsStore::new(&path).load().await;
            assert_eq!(settings.language, Some(lang));
            assert!(warning.is_none());
        }
    }

    #[tokio::test]
    async fn settings_unknown_language_falls_back() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        std::fs::write(&path, r#"{"language":"nl","futureField":1}"#).unwrap();
        let (settings, warning) = SettingsStore::new(&path).load().await;
        assert_eq!(settings, Settings::default());
        assert_eq!(warning.unwrap().code, ErrorCode::SettingsDamaged);
    }

    #[tokio::test]
    async fn unknown_icon_shape_loads_as_square() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        std::fs::write(
            &path,
            r#"{"language":"es","railExpanded":true,"iconShape":"hexagon"}"#,
        )
        .unwrap();
        let (settings, warning) = SettingsStore::new(&path).load().await;
        assert!(warning.is_none(), "{warning:?}");
        assert_eq!(settings.icon_shape, IconShape::Square);
        assert_eq!(settings.language, Some(Lang::Es));
        assert!(settings.rail_expanded);
    }

    #[tokio::test]
    async fn theme_and_font_default_and_round_trip() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        std::fs::write(&path, r#"{"firstRunDone": true}"#).unwrap();
        let store = SettingsStore::new(&path);
        let (settings, warning) = store.load().await;
        assert!(warning.is_none());
        assert_eq!(settings.theme, Theme::Laminate);
        assert_eq!(settings.font, UiFont::Hyperlegible);

        let night = Settings {
            theme: Theme::Night,
            font: UiFont::System,
            ..settings
        };
        store.save(&night).await.unwrap();
        let raw = std::fs::read_to_string(&path).unwrap();
        assert!(raw.contains("\"theme\": \"night\""), "{raw}");
        assert!(raw.contains("\"font\": \"system\""), "{raw}");
        assert_eq!(store.load().await, (night, None));
    }

    #[tokio::test]
    async fn unknown_theme_and_font_load_as_defaults() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        std::fs::write(
            &path,
            r#"{"language":"es","railExpanded":true,"iconShape":"round","theme":"neon","font":"comic"}"#,
        )
        .unwrap();
        let (settings, warning) = SettingsStore::new(&path).load().await;
        assert!(warning.is_none(), "{warning:?}");
        assert_eq!(settings.theme, Theme::Laminate);
        assert_eq!(settings.font, UiFont::Hyperlegible);
        assert_eq!(settings.language, Some(Lang::Es));
        assert!(settings.rail_expanded);
        assert_eq!(settings.icon_shape, IconShape::Round);
    }

    #[tokio::test]
    async fn new_rooms_accent_and_custom_room_round_trip() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        let store = SettingsStore::new(&path);
        let (defaults, _) = store.load().await;
        assert_eq!(defaults.accent, Accent::Room);
        assert_eq!(defaults.custom_room, CustomRoom::default());
        for (theme, word) in [
            (Theme::Nether, "nether"),
            (Theme::End, "end"),
            (Theme::Cherry, "cherry"),
            (Theme::Custom, "custom"),
        ] {
            let chosen = Settings {
                theme,
                accent: Accent::Violet,
                custom_room: CustomRoom {
                    background: "#170f1f".into(),
                    buttons: "#c58cff".into(),
                },
                ..Settings::default()
            };
            store.save(&chosen).await.unwrap();
            let raw = std::fs::read_to_string(&path).unwrap();
            assert!(raw.contains(&format!("\"theme\": \"{word}\"")), "{raw}");
            assert!(raw.contains("\"accent\": \"violet\""), "{raw}");
            assert!(raw.contains("\"background\": \"#170f1f\""), "{raw}");
            assert_eq!(store.load().await, (chosen, None));
        }
    }

    #[tokio::test]
    async fn unknown_accent_loads_as_the_rooms_own() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        std::fs::write(&path, r#"{"accent":"neon"}"#).unwrap();
        let (settings, warning) = SettingsStore::new(&path).load().await;
        assert!(warning.is_none(), "{warning:?}");
        assert_eq!(settings.accent, Accent::Room);
    }

    #[tokio::test]
    async fn a_malformed_room_colour_loads_and_saves_as_the_default() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        std::fs::write(
            &path,
            r##"{"customRoom":{"background":"red","buttons":"#C58CFF"}}"##,
        )
        .unwrap();
        let store = SettingsStore::new(&path);
        let (settings, warning) = store.load().await;
        assert!(warning.is_none(), "{warning:?}");
        assert_eq!(
            settings.custom_room.background,
            CustomRoom::default().background
        );
        assert_eq!(settings.custom_room.buttons, "#c58cff");

        let bad = Settings {
            custom_room: CustomRoom {
                background: "#12345".into(),
                buttons: "javascript:".into(),
            },
            ..Settings::default()
        };
        store.save(&bad).await.unwrap();
        assert_eq!(store.load().await.0.custom_room, CustomRoom::default());
    }

    #[tokio::test]
    async fn unknown_fields_alone_are_fine() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        std::fs::write(&path, r#"{"language":"en","futureField":1}"#).unwrap();
        let (settings, warning) = SettingsStore::new(&path).load().await;
        assert_eq!(settings.language, Some(Lang::En));
        assert!(warning.is_none());
    }

    #[tokio::test]
    async fn pinned_instances_start_unset_and_save_deduplicated_and_capped() {
        let tmp = tempfile::tempdir().unwrap();
        let store = SettingsStore::new(tmp.path().join("settings.json"));
        assert_eq!(store.load().await.0.pinned_instances, None);
        let mut ids: Vec<String> = vec![
            "survival".into(),
            "creative".into(),
            "survival".into(),
            String::new(),
        ];
        ids.extend((0..100).map(|n| format!("pack-{n}")));
        let settings = Settings {
            pinned_instances: Some(ids),
            ..Settings::default()
        };
        store.save(&settings).await.unwrap();
        let pinned = store.load().await.0.pinned_instances.unwrap();
        assert_eq!(pinned.len(), MAX_PINNED);
        assert_eq!(
            &pinned[..3],
            &["survival".to_string(), "creative".into(), "pack-0".into()]
        );
    }

    #[tokio::test]
    async fn an_empty_pin_list_stays_a_choice() {
        let tmp = tempfile::tempdir().unwrap();
        let store = SettingsStore::new(tmp.path().join("settings.json"));
        let settings = Settings {
            pinned_instances: Some(vec![]),
            ..Settings::default()
        };
        store.save(&settings).await.unwrap();
        assert_eq!(store.load().await.0.pinned_instances, Some(vec![]));
    }

    #[tokio::test]
    async fn save_validates_memory() {
        let tmp = tempfile::tempdir().unwrap();
        let store = SettingsStore::new(tmp.path().join("settings.json"));
        let bad = Settings {
            default_memory_mb: 64,
            ..Settings::default()
        };
        assert_eq!(
            store.save(&bad).await.unwrap_err().code,
            ErrorCode::MemoryOutOfRange
        );
    }

    #[tokio::test]
    async fn data_sharing_defaults_to_ask_and_round_trips() {
        assert_eq!(Settings::default().anonymous_data, DataSharing::Ask);
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        let store = SettingsStore::new(&path);
        for (choice, word, legacy) in [
            (DataSharing::Ask, "ask", false),
            (DataSharing::Share, "share", true),
            (DataSharing::DontShare, "dontShare", false),
        ] {
            let chosen = Settings {
                anonymous_data: choice,
                ..Settings::default()
            };
            store.save(&chosen).await.unwrap();
            let raw = std::fs::read_to_string(&path).unwrap();
            assert!(
                raw.contains(&format!("\"anonymousData\": \"{word}\"")),
                "{raw}"
            );
            assert!(
                raw.contains(&format!("\"shareAnonymousData\": {legacy}")),
                "{raw}"
            );
            assert_eq!(store.load().await, (chosen, None));
        }
    }

    #[tokio::test]
    async fn an_older_file_migrates_by_the_legacy_switch() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        let store = SettingsStore::new(&path);
        for (json, expected) in [
            (r#"{"shareAnonymousData": true}"#, DataSharing::Ask),
            (r#"{"shareAnonymousData": false}"#, DataSharing::DontShare),
            (r#"{"firstRunDone": true}"#, DataSharing::Ask),
            (
                r#"{"anonymousData": "share", "shareAnonymousData": false}"#,
                DataSharing::Share,
            ),
            (r#"{"anonymousData": "maybe"}"#, DataSharing::Ask),
        ] {
            std::fs::write(&path, json).unwrap();
            let (settings, warning) = store.load().await;
            assert!(warning.is_none(), "{json}: {warning:?}");
            assert_eq!(settings.anonymous_data, expected, "{json}");
        }
    }

    #[tokio::test]
    async fn damaged_settings_ask_again() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        std::fs::write(&path, "{not json").unwrap();
        let (settings, warning) = SettingsStore::new(&path).load().await;
        assert_eq!(settings.anonymous_data, DataSharing::Ask);
        assert_eq!(warning.unwrap().code, ErrorCode::SettingsDamaged);
    }

    #[tokio::test]
    async fn migrate_writes_an_older_file_once_and_never_a_missing_or_damaged_one() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        let store = SettingsStore::new(&path);

        assert!(!store.migrate().await.unwrap());
        assert!(!path.exists());

        std::fs::write(
            &path,
            r#"{"shareAnonymousData": true, "firstRunDone": true}"#,
        )
        .unwrap();
        assert!(store.migrate().await.unwrap());
        let raw = std::fs::read_to_string(&path).unwrap();
        assert!(raw.contains("\"anonymousData\": \"ask\""), "{raw}");
        assert!(raw.contains("\"shareAnonymousData\": false"), "{raw}");
        assert!(raw.contains("\"firstRunDone\": true"), "{raw}");
        assert!(!store.migrate().await.unwrap());

        std::fs::write(&path, "{not json").unwrap();
        assert!(!store.migrate().await.unwrap());
        assert_eq!(std::fs::read(&path).unwrap(), b"{not json");
    }

    #[tokio::test]
    async fn an_older_launcher_round_trip_never_shares() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        let store = SettingsStore::new(&path);
        for (saved, expected) in [
            (DataSharing::Ask, DataSharing::DontShare),
            (DataSharing::Share, DataSharing::Ask),
        ] {
            let settings = Settings {
                anonymous_data: saved,
                ..Settings::default()
            };
            store.save(&settings).await.unwrap();
            let legacy =
                serde_json::from_slice::<serde_json::Value>(&std::fs::read(&path).unwrap())
                    .unwrap()["shareAnonymousData"]
                    .clone();
            // What an older launcher writes back: only the legacy key.
            std::fs::write(
                &path,
                serde_json::json!({ "shareAnonymousData": legacy }).to_string(),
            )
            .unwrap();
            assert_eq!(store.load().await.0.anonymous_data, expected);
        }
    }

    #[tokio::test]
    async fn graphics_card_defaults_to_automatic_and_round_trips() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        // A file from before the choice existed.
        std::fs::write(&path, r#"{"firstRunDone": true}"#).unwrap();
        let store = SettingsStore::new(&path);
        let (settings, warning) = store.load().await;
        assert!(warning.is_none());
        assert_eq!(settings.graphics_card, GraphicsCard::Automatic);

        for (card, word) in [
            (GraphicsCard::Dedicated, "dedicated"),
            (GraphicsCard::Integrated, "integrated"),
            (GraphicsCard::Automatic, "automatic"),
        ] {
            let chosen = Settings {
                graphics_card: card,
                ..settings.clone()
            };
            store.save(&chosen).await.unwrap();
            let raw = std::fs::read_to_string(&path).unwrap();
            assert!(
                raw.contains(&format!("\"graphicsCard\": \"{word}\"")),
                "{raw}"
            );
            assert_eq!(store.load().await, (chosen, None));
        }
    }

    #[tokio::test]
    async fn unknown_graphics_card_loads_as_automatic() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        std::fs::write(&path, r#"{"language":"es","graphicsCard":"external"}"#).unwrap();
        let (settings, warning) = SettingsStore::new(&path).load().await;
        assert!(warning.is_none(), "{warning:?}");
        assert_eq!(settings.graphics_card, GraphicsCard::Automatic);
        assert_eq!(settings.language, Some(Lang::Es));
    }

    #[test]
    fn channel_follows_the_build_until_the_player_picks() {
        assert_eq!(Channel::effective(None, BuildKind::Beta), Channel::Beta);
        assert_eq!(
            Channel::effective(None, BuildKind::Release),
            Channel::Stable
        );
        assert_eq!(Channel::effective(None, BuildKind::Dev), Channel::Stable);
        assert_eq!(
            Channel::effective(Some(Channel::Stable), BuildKind::Beta),
            Channel::Stable
        );
        assert_eq!(
            Channel::effective(Some(Channel::Beta), BuildKind::Release),
            Channel::Beta
        );
    }

    #[tokio::test]
    async fn an_old_file_without_a_channel_reads_as_none() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        std::fs::write(
            &path,
            r#"{"version":1,"language":"en","defaultMemoryMb":4096,"minimizeOnPlay":true,"firstRunDone":true}"#,
        )
        .unwrap();
        let (settings, warning) = SettingsStore::new(&path).load().await;
        assert!(warning.is_none());
        assert_eq!(settings.update_channel, None);
        // Files from before themes keep everything they had and get the original look.
        assert!(settings.first_run_done);
        assert_eq!(settings.language, Some(Lang::En));
        assert_eq!(settings.theme, Theme::Laminate);
        assert_eq!(settings.font, UiFont::Hyperlegible);
    }

    #[tokio::test]
    async fn channel_round_trips() {
        let tmp = tempfile::tempdir().unwrap();
        let store = SettingsStore::new(tmp.path().join("settings.json"));
        let settings = Settings {
            update_channel: Some(Channel::Beta),
            ..Settings::default()
        };
        store.save(&settings).await.unwrap();
        let raw = std::fs::read_to_string(tmp.path().join("settings.json")).unwrap();
        assert!(raw.contains("\"updateChannel\": \"beta\""), "{raw}");
        assert_eq!(store.load().await, (settings, None));
    }

    #[tokio::test]
    async fn unknown_channel_is_a_damaged_file() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("settings.json");
        std::fs::write(&path, r#"{"updateChannel":"nightly"}"#).unwrap();
        let (settings, warning) = SettingsStore::new(&path).load().await;
        assert_eq!(settings, Settings::default());
        assert_eq!(warning.unwrap().code, ErrorCode::SettingsDamaged);
    }
}
