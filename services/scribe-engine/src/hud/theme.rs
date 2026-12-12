//! Colors and font of every overlay. The app sends its theme (`hud.theme`). Without one the
//! overlays use Graphite, the app's default dark theme.
use crate::config::HudTheme;
use std::sync::RwLock;

pub type Rgba = (u8, u8, u8, u8);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Palette {
    pub surface: Rgba,
    pub text: Rgba,
    pub muted: Rgba,
    pub state: Rgba,
    pub on_state: Rgba,
    pub action: Rgba,
    pub on_action: Rgba,
    pub error: Rgba,
    pub error_surface: Rgba,
    pub error_text: Rgba,
}

const fn rgb(v: u32) -> Rgba {
    ((v >> 16) as u8, (v >> 8) as u8, v as u8, 255)
}

pub const GRAPHITE: Palette = Palette {
    surface: rgb(0x1c1c1c),
    text: rgb(0xf5f5f5),
    muted: rgb(0x8f8f8f),
    state: rgb(0x2f6eeb),
    on_state: rgb(0xffffff),
    action: rgb(0xd73337),
    on_action: rgb(0xffffff),
    error: rgb(0xfb414a),
    error_surface: rgb(0x301214),
    error_text: rgb(0xff6467),
};

static PALETTE: RwLock<Palette> = RwLock::new(GRAPHITE);

/// `#rrggbb`, or `fallback` for anything else.
fn hex(s: &str, fallback: Rgba) -> Rgba {
    s.strip_prefix('#')
        .filter(|h| h.len() == 6)
        .and_then(|h| u32::from_str_radix(h, 16).ok())
        .map_or(fallback, rgb)
}

impl Palette {
    pub fn from_theme(t: &HudTheme) -> Self {
        let d = GRAPHITE;
        Self {
            surface: hex(&t.surface, d.surface),
            text: hex(&t.text, d.text),
            muted: hex(&t.muted, d.muted),
            state: hex(&t.state, d.state),
            on_state: hex(&t.on_state, d.on_state),
            action: hex(&t.action, d.action),
            on_action: hex(&t.on_action, d.on_action),
            error: hex(&t.error, d.error),
            error_surface: hex(&t.error_surface, d.error_surface),
            error_text: hex(&t.error_text, d.error_text),
        }
    }

    /// `percent` of the text color over the surface. It gives hairlines and gray steps that
    /// work in a dark theme and in a light one.
    pub fn step(&self, percent: u32) -> Rgba {
        let mix = |a: u8, b: u8| ((a as u32 * percent + b as u32 * (100 - percent)) / 100) as u8;
        let (t, s) = (self.text, self.surface);
        (mix(t.0, s.0), mix(t.1, s.1), mix(t.2, s.2), 255)
    }
}

/// Uses `theme` for every overlay drawn from now on. `None` goes back to Graphite.
pub fn set(theme: Option<&HudTheme>) {
    let next = theme.map_or(GRAPHITE, Palette::from_theme);
    *PALETTE.write().unwrap_or_else(|e| e.into_inner()) = next;
}

pub fn palette() -> Palette {
    *PALETTE.read().unwrap_or_else(|e| e.into_inner())
}

/// The GDI face name for overlay text. Loads the bundled Inter once, for this process only.
/// Segoe UI is the fallback when Windows refuses the font.
#[cfg(windows)]
pub fn face(medium: bool) -> &'static str {
    use std::sync::OnceLock;
    use windows_sys::Win32::Graphics::Gdi::AddFontMemResourceEx;
    static LOADED: OnceLock<bool> = OnceLock::new();
    let loaded = *LOADED.get_or_init(|| {
        [
            &include_bytes!("../../assets/fonts/Inter-Regular.ttf")[..],
            &include_bytes!("../../assets/fonts/Inter-Medium.ttf")[..],
        ]
        .iter()
        .all(|font| {
            let mut count = 0u32;
            // SAFETY: the bytes are static, and Windows copies them.
            let handle = unsafe {
                AddFontMemResourceEx(
                    font.as_ptr().cast(),
                    font.len() as u32,
                    std::ptr::null(),
                    &raw mut count,
                )
            };
            !handle.is_null() && count > 0
        })
    });
    match (loaded, medium) {
        (true, false) => "Inter",
        (true, true) => "Inter Medium",
        (false, _) => "Segoe UI",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_theme_replaces_graphite_and_a_bad_value_keeps_the_default() {
        let light = HudTheme {
            surface: "#f8f4ec".into(),
            text: "#1f1a14".into(),
            muted: "rgb(1,2,3)".into(),
            ..Default::default()
        };
        let p = Palette::from_theme(&light);
        assert_eq!(p.surface, (0xf8, 0xf4, 0xec, 255));
        assert_eq!(p.muted, GRAPHITE.muted);
        assert_eq!(p.action, GRAPHITE.action);
        assert_eq!(p.step(0), p.surface);
        assert_eq!(p.step(100), p.text);
    }

    #[cfg(windows)]
    #[test]
    fn the_bundled_font_loads() {
        assert_eq!(face(false), "Inter");
        assert_eq!(face(true), "Inter Medium");
    }
}
