//! The window's web engine on Linux (WebKitGTK).

/// What WebKitGTK is told before the window opens: its DMABUF renderer off, since with some graphics drivers (a virtual
/// machine's among them) it leaves the whole window blank. A value the player set themselves is left alone.
pub fn linux_env(already_set: impl Fn(&str) -> bool) -> Vec<(&'static str, &'static str)> {
    [("WEBKIT_DISABLE_DMABUF_RENDERER", "1")]
        .into_iter()
        .filter(|(name, _)| !already_set(name))
        .collect()
}

/// The GTK setting the window sets once GTK is up. Hinted, WebKitGTK rounds every glyph's advance to a whole pixel, so
/// text runs wider than WebView2 draws it on Windows and lines wrap elsewhere; unhinted, it keeps WebView2's fractional
/// advances. Set by the launcher itself, it outranks the desktop's own setting for this window only.
pub const LINUX_FONT_HINT_STYLE: (&str, &str) = ("gtk-xft-hintstyle", "hintnone");

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn turns_the_dmabuf_renderer_off_unless_the_player_chose() {
        assert_eq!(
            linux_env(|_| false),
            vec![("WEBKIT_DISABLE_DMABUF_RENDERER", "1")]
        );
        assert!(linux_env(|name| name == "WEBKIT_DISABLE_DMABUF_RENDERER").is_empty());
    }

    #[test]
    fn lays_text_out_unhinted_like_webview2() {
        assert_eq!(LINUX_FONT_HINT_STYLE, ("gtk-xft-hintstyle", "hintnone"));
    }
}
