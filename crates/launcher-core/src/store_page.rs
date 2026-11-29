//! Reads a server's published store page for the launcher's Server Room.
//!
//! The engine validates and filters the page document; this reader is
//! tolerant the way the play site's reader is: an unknown or hidden section is
//! skipped, a prop of the wrong shape is ignored, a text past its limit is cut
//! and a section without what it needs to draw is left out. Owner text is
//! only ever text: control and bidi characters are removed here.
//!
//! It also maps the play site's theme preset to the launcher room nearest to
//! it and makes the server's colour readable against that room.

use serde_json::Value;

use crate::store::StoreLive;

/// The launcher's rooms a server's theme can map to.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Room {
    Laminate,
    Stone,
    Night,
    Forest,
    Nether,
    End,
}

impl Room {
    /// The room's `ground` colour (DESIGN.md), as `#rrggbb`.
    pub fn ground(self) -> &'static str {
        match self {
            Room::Laminate => "#181410",
            Room::Stone => "#141619",
            Room::Night => "#10131f",
            Room::Forest => "#111712",
            Room::Nether => "#1a0f0e",
            Room::End => "#121019",
        }
    }
}

/// The play-site preset's nearest room; `None` for an unknown preset (the
/// caller keeps the player's own room).
pub fn room_for_preset(preset: &str) -> Option<Room> {
    Some(match preset {
        "beacon" => Room::Stone,
        "overworld" => Room::Forest,
        "nether" => Room::Nether,
        "end" => Room::End,
        "parchment" => Room::Laminate,
        "arcade" => Room::Night,
        _ => return None,
    })
}

const INK: (f64, f64, f64) = (246.0, 241.0, 231.0); // #f6f1e7
const MIN_CONTRAST: f64 = 3.0;

fn parse_hex(s: &str) -> Option<(f64, f64, f64)> {
    let h = s.strip_prefix('#')?;
    if h.len() != 6 || !h.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let p = |i: usize| u8::from_str_radix(&h[i..i + 2], 16).ok().map(f64::from);
    Some((p(0)?, p(2)?, p(4)?))
}

fn luminance((r, g, b): (f64, f64, f64)) -> f64 {
    let lin = |c: f64| {
        let c = c / 255.0;
        if c <= 0.04045 {
            c / 12.92
        } else {
            ((c + 0.055) / 1.055).powf(2.4)
        }
    };
    0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

fn contrast(a: (f64, f64, f64), b: (f64, f64, f64)) -> f64 {
    let (la, lb) = (luminance(a), luminance(b));
    let (hi, lo) = if la > lb { (la, lb) } else { (lb, la) };
    (hi + 0.05) / (lo + 0.05)
}

fn to_hex((r, g, b): (f64, f64, f64)) -> String {
    let c = |v: f64| v.round().clamp(0.0, 255.0) as u8;
    format!("#{:02x}{:02x}{:02x}", c(r), c(g), c(b))
}

/// The server's colour as a non-text mark on `room`: the accent itself when it
/// reaches 3:1 against the room's ground, else stepped toward `ink` in 5 %
/// steps until it does. `None` for an accent that is not `#rrggbb`.
pub fn server_colour(accent: &str, room: Room) -> Option<String> {
    let mut c = parse_hex(accent)?;
    let ground = parse_hex(room.ground())?;
    for step in 0..=20 {
        if step > 0 {
            let t = 0.05;
            c = (
                c.0 + (INK.0 - c.0) * t,
                c.1 + (INK.1 - c.1) * t,
                c.2 + (INK.2 - c.2) * t,
            );
        }
        if contrast(c, ground) >= MIN_CONTRAST {
            return Some(to_hex(c));
        }
    }
    Some(to_hex(INK))
}

/// Owner text as plain text: control, bidi and format characters removed,
/// line breaks and tabs made spaces, trimmed, cut to `max_chars` characters.
pub fn clean_text(s: &str, max_chars: usize) -> String {
    let kept: String = s
        .chars()
        .map(|c| {
            if matches!(c, '\n' | '\r' | '\t') {
                ' '
            } else {
                c
            }
        })
        .filter(|c| !is_bad(*c))
        .collect();
    kept.trim().chars().take(max_chars).collect()
}

fn is_bad(c: char) -> bool {
    c.is_control()
        || matches!(c,
            // U+200D (zero width joiner) stays: emoji sequences need it, and the engine keeps it.
            '\u{061c}' | '\u{200b}' | '\u{200c}' | '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}'
            | '\u{2060}'..='\u{2069}' | '\u{feff}')
}

#[derive(Clone, Debug, PartialEq)]
pub struct Announcement {
    pub text: String,
    /// `info`, `sale` or `event`.
    pub tone: String,
    pub ends_at: Option<String>,
    /// An announcement with an end time is a dated event.
    pub is_event: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Goal {
    pub title: String,
    pub text: String,
    /// The month's progress; uncapped, so it may pass 100.
    pub percent: f64,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RecentBuy {
    pub player_name: String,
    pub package_name: String,
    pub at: String,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct LinkOut {
    pub label: String,
    pub url: String,
    /// The host shown beside the label.
    pub host: String,
}

#[derive(Clone, Debug, PartialEq)]
pub struct RoomPage {
    pub tagline: Option<String>,
    pub hero_image_id: Option<String>,
    pub featured_package_id: Option<String>,
    pub announcements: Vec<Announcement>,
    pub goal: Option<Goal>,
    pub supporters: Vec<String>,
    pub recent: Vec<RecentBuy>,
    pub discord: Option<LinkOut>,
    pub faq: Vec<(String, String)>,
    pub rules: Vec<String>,
    pub while_you_wait: bool,
    pub community_tab: bool,
    pub language: Option<String>,
}

fn is_image_id(s: &str) -> bool {
    s.len() == 16 && s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn str_of<'a>(v: &'a Value, key: &str) -> Option<&'a str> {
    v.get(key).and_then(Value::as_str)
}

fn line(v: &Value, key: &str, max: usize) -> String {
    str_of(v, key)
        .map(|s| clean_text(s, max))
        .unwrap_or_default()
}

fn nonempty(s: String) -> Option<String> {
    (!s.is_empty()).then_some(s)
}

fn image_of(v: &Value, key: &str) -> Option<String> {
    str_of(v, key)
        .filter(|s| is_image_id(s))
        .map(str::to_string)
}

fn discord_link(raw: &str) -> Option<String> {
    let rest = raw
        .strip_prefix("https://discord.gg/")
        .or_else(|| raw.strip_prefix("https://discord.com/invite/"))?;
    let ok = (2..=32).contains(&rest.len())
        && rest.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
    ok.then(|| raw.to_string())
}

fn count_of(props: &Value, min: i64, max: i64, def: usize) -> usize {
    props
        .get("count")
        .and_then(Value::as_i64)
        .filter(|n| (min..=max).contains(n))
        .map(|n| n as usize)
        .unwrap_or(def)
}

/// Reads the page document. Never fails: a document that is not an object
/// gives the defaults.
pub fn read_page(page: &Value, live: &StoreLive) -> RoomPage {
    let mut out = RoomPage {
        tagline: None,
        hero_image_id: None,
        featured_package_id: None,
        announcements: Vec::new(),
        goal: None,
        supporters: Vec::new(),
        recent: Vec::new(),
        discord: None,
        faq: Vec::new(),
        rules: Vec::new(),
        while_you_wait: true,
        community_tab: true,
        language: None,
    };
    if !page.is_object() {
        return out;
    }

    out.language = str_of(page, "language")
        .map(|s| clean_text(s, 8))
        .filter(|s| !s.is_empty() && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-'));

    let mut hero_tagline = None;
    let mut hero_image = None;
    let mut featured = None;
    let mut seen_ids = std::collections::HashSet::new();
    let sections = page
        .get("sections")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    for s in sections {
        if !s.is_object() || s.get("hidden").and_then(Value::as_bool) == Some(true) {
            continue;
        }
        let (Some(kind), Some(id)) = (str_of(s, "type"), str_of(s, "id")) else {
            continue;
        };
        if !seen_ids.insert(id.to_string()) {
            continue;
        }
        let empty = Value::Null;
        let props = s.get("props").filter(|p| p.is_object()).unwrap_or(&empty);
        match kind {
            "hero" => {
                if hero_tagline.is_none() {
                    hero_tagline = nonempty(line(props, "tagline", 160));
                }
                if hero_image.is_none() {
                    hero_image = image_of(props, "imageId");
                }
            }
            "featured" => {
                if featured.is_none() {
                    featured = nonempty(line(props, "packageId", 64));
                }
            }
            "announcement" => {
                let text = line(props, "text", 160);
                if text.is_empty() || out.announcements.len() >= 3 {
                    continue;
                }
                let tone = match str_of(props, "tone") {
                    Some(t @ ("info" | "sale" | "event")) => t.to_string(),
                    _ => "info".to_string(),
                };
                let ends_at = str_of(props, "endsAt")
                    .filter(|t| !t.trim().is_empty())
                    .map(|t| clean_text(t, 40));
                out.announcements.push(Announcement {
                    text,
                    tone,
                    is_event: ends_at.is_some(),
                    ends_at,
                });
            }
            "goal" if out.goal.is_none() => {
                if let Some(g) = live.goals.get(id) {
                    out.goal = Some(Goal {
                        title: line(props, "title", 80),
                        text: line(props, "text", 200),
                        percent: g.percent,
                    });
                }
            }
            "supporters" if out.supporters.is_empty() => {
                let n = count_of(props, 3, 10, 5);
                out.supporters = live
                    .supporters
                    .iter()
                    .map(|p| clean_text(&p.player_name, 40))
                    .filter(|n| !n.is_empty())
                    .take(n)
                    .collect();
            }
            "recent" if out.recent.is_empty() => {
                let n = count_of(props, 3, 10, 5);
                out.recent = live
                    .recent
                    .iter()
                    .map(|r| RecentBuy {
                        player_name: clean_text(&r.player_name, 40),
                        package_name: clean_text(&r.package_name, 80),
                        at: clean_text(&r.at, 40),
                    })
                    .filter(|r| !r.player_name.is_empty())
                    .take(n)
                    .collect();
            }
            "discord" if out.discord.is_none() => {
                if let Some(url) = str_of(props, "url").and_then(discord_link) {
                    let button = line(props, "button", 30);
                    let label = if button.is_empty() {
                        "Discord".to_string()
                    } else {
                        button
                    };
                    let host = if url.starts_with("https://discord.gg/") {
                        "discord.gg"
                    } else {
                        "discord.com"
                    };
                    out.discord = Some(LinkOut {
                        label,
                        url,
                        host: host.to_string(),
                    });
                }
            }
            "faq" => {
                for item in props
                    .get("items")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                    .take(20)
                {
                    let q = line(item, "question", 160);
                    let a = str_of(item, "answer")
                        .map(|a| clean_multiline(a, 1000))
                        .unwrap_or_default();
                    if !q.is_empty() && !a.is_empty() && out.faq.len() < 40 {
                        out.faq.push((q, a));
                    }
                }
            }
            "rules" => {
                for item in props
                    .get("items")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                    .take(30)
                {
                    let r = item
                        .as_str()
                        .map(|r| clean_text(r, 240))
                        .unwrap_or_default();
                    if !r.is_empty() && out.rules.len() < 60 {
                        out.rules.push(r);
                    }
                }
            }
            _ => {}
        }
    }

    // The launcher block wins over the hero and featured sections.
    let launcher = page.get("launcher").filter(|l| l.is_object());
    let (mut l_tagline, mut l_image, mut l_featured) = (None, None, None);
    if let Some(l) = launcher {
        l_tagline = nonempty(line(l, "tagline", 120));
        l_image = image_of(l, "bannerImageId");
        l_featured = nonempty(line(l, "featuredPackageId", 64));
        // The engine's DefaultLauncher: both on unless the block says off.
        out.while_you_wait = l
            .get("whileYouWait")
            .and_then(Value::as_bool)
            .unwrap_or(true);
        out.community_tab = l.get("community").and_then(Value::as_bool).unwrap_or(true);
    }
    out.tagline = l_tagline.or(hero_tagline);
    out.hero_image_id = l_image.or(hero_image);
    out.featured_package_id = l_featured.or(featured);
    out
}

/// Like `clean_text`, but keeps line breaks (for an answer's `- ` list lines).
pub fn clean_multiline(s: &str, max_chars: usize) -> String {
    let kept: String = s
        .replace("\r\n", "\n")
        .replace('\r', "\n")
        .chars()
        .map(|c| if c == '\t' { ' ' } else { c })
        .filter(|c| *c == '\n' || !is_bad(*c))
        .collect();
    kept.trim().chars().take(max_chars).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn live() -> StoreLive {
        serde_json::from_value(json!({
            "recent": [{"playerName": "Ana", "packageName": "VIP", "at": "2026-11-01T00:00:00Z"}],
            "supporters": [{"playerName": "Bo"}],
            "goals": {"g1": {"percent": 140.0}},
        }))
        .unwrap()
    }

    #[test]
    fn maps_six_presets() {
        assert_eq!(room_for_preset("beacon"), Some(Room::Stone));
        assert_eq!(room_for_preset("overworld"), Some(Room::Forest));
        assert_eq!(room_for_preset("nether"), Some(Room::Nether));
        assert_eq!(room_for_preset("end"), Some(Room::End));
        assert_eq!(room_for_preset("parchment"), Some(Room::Laminate));
        assert_eq!(room_for_preset("arcade"), Some(Room::Night));
        assert_eq!(room_for_preset("zzz"), None);
    }

    #[test]
    fn server_colour_keeps_readable_accent() {
        assert_eq!(
            server_colour("#ff7a3d", Room::Nether).as_deref(),
            Some("#ff7a3d")
        );
        assert_eq!(server_colour("nope", Room::Nether), None);
    }

    #[test]
    fn server_colour_steps_dark_accent_to_3_to_1() {
        let c = server_colour("#1a0f0e", Room::Nether).unwrap();
        assert_ne!(c, "#1a0f0e");
        let ratio = contrast(
            parse_hex(&c).unwrap(),
            parse_hex(Room::Nether.ground()).unwrap(),
        );
        assert!(ratio >= 3.0, "{c} has {ratio}");
    }

    #[test]
    fn keeps_the_zero_width_joiner_of_emoji() {
        let family = "\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}";
        assert_eq!(clean_text(family, 160), family);
        assert_eq!(clean_multiline(family, 160), family);
    }

    #[test]
    fn parse_hex_refuses_a_sign() {
        assert_eq!(parse_hex("#+12345"), None);
        assert_eq!(parse_hex("#1+2345"), None);
        assert_eq!(server_colour("#+fffff", Room::Nether), None);
        assert!(parse_hex("#a0B1c2").is_some());
    }

    #[test]
    fn strips_bidi_and_cuts_long_text() {
        assert_eq!(clean_text("a\u{202E}b", 160), "ab");
        assert_eq!(clean_text(&"x".repeat(4000), 160).chars().count(), 160);
    }

    #[test]
    fn read_page_launcher_block_wins_over_hero() {
        let page = json!({
            "language": "es",
            "launcher": {"bannerImageId": "0123456789abcdef", "tagline": "From launcher",
                "featuredPackageId": "p2", "whileYouWait": false},
            "sections": [
                {"id": "h", "type": "hero", "hidden": false,
                 "props": {"tagline": "From hero", "imageId": "fedcba9876543210"}},
                {"id": "f", "type": "featured", "hidden": false, "props": {"packageId": "p1"}},
            ],
        });
        let r = read_page(&page, &live());
        assert_eq!(r.tagline.as_deref(), Some("From launcher"));
        assert_eq!(r.hero_image_id.as_deref(), Some("0123456789abcdef"));
        assert_eq!(r.featured_package_id.as_deref(), Some("p2"));
        assert!(!r.while_you_wait);
        assert!(r.community_tab);
        assert_eq!(r.language.as_deref(), Some("es"));

        let no_block = json!({"sections": page["sections"]});
        let r = read_page(&no_block, &live());
        assert_eq!(r.tagline.as_deref(), Some("From hero"));
        assert_eq!(r.hero_image_id.as_deref(), Some("fedcba9876543210"));
        assert_eq!(r.featured_package_id.as_deref(), Some("p1"));
        assert!(r.while_you_wait && r.community_tab);
    }

    #[test]
    fn read_page_skips_unknown_sections() {
        let page = json!({"sections": [
            {"id": "x", "type": "teleporter", "props": {"tagline": "no"}},
            {"id": "h", "type": "hero", "hidden": true, "props": {"tagline": "hidden"}},
            {"id": "n", "type": "rules", "props": {"items": ["Be kind", 5, "  "]}},
            {"id": "q", "type": "faq", "props": {"items": [{"question": "Q?", "answer": "A"}, {"question": "no answer"}]}},
            {"id": "g1", "type": "goal", "props": {"title": "Goal", "targetMinor": 5000}},
            {"id": "s", "type": "supporters", "props": {"count": "many"}},
            {"id": "r", "type": "recent", "props": {}},
            "junk",
        ]});
        let r = read_page(&page, &live());
        assert_eq!(r.tagline, None);
        assert_eq!(r.rules, vec!["Be kind"]);
        assert_eq!(r.faq, vec![("Q?".to_string(), "A".to_string())]);
        assert_eq!(r.goal.as_ref().map(|g| g.percent), Some(140.0));
        assert_eq!(r.supporters, vec!["Bo"]);
        assert_eq!(r.recent.len(), 1);
        assert_eq!(read_page(&json!("nope"), &live()).rules.len(), 0);
    }

    #[test]
    fn discord_link_requires_https_discord_host() {
        let with = |url: &str| {
            read_page(
                &json!({"sections": [{"id": "d", "type": "discord", "props": {"url": url, "button": "Join us"}}]}),
                &live(),
            )
            .discord
        };
        let ok = with("https://discord.gg/abc-123").unwrap();
        assert_eq!(ok.label, "Join us");
        assert_eq!(ok.host, "discord.gg");
        assert!(with("https://discord.com/invite/abc").is_some());
        assert!(with("http://discord.gg/abc").is_none());
        assert!(with("https://evil.example/discord.gg/abc").is_none());
        assert!(with("https://discord.gg/a").is_none());
    }

    #[test]
    fn announcement_with_ends_at_becomes_event() {
        let page = json!({"sections": [
            {"id": "a", "type": "announcement", "props": {"text": "Sale", "tone": "sale"}},
            {"id": "b", "type": "announcement", "props": {"text": "Hunt", "tone": "event", "endsAt": "2026-12-01T18:00:00Z"}},
        ]});
        let r = read_page(&page, &live());
        assert!(!r.announcements[0].is_event);
        assert!(r.announcements[1].is_event);
        assert_eq!(
            r.announcements[1].ends_at.as_deref(),
            Some("2026-12-01T18:00:00Z")
        );
    }
}
