use crate::{Appearance, Color, Palette};

macro_rules! colors {
    ($($(#[$doc:meta])* $field:ident = $name:literal,)*) => {
        /// Every colour a theme defines, worked out for one appearance with
        /// the theme's contrast applied.
        #[derive(Clone, Debug, PartialEq, Eq)]
        pub struct Colors {
            $($(#[$doc])* pub $field: Color,)*
            /// The 16 terminal colours.
            pub ansi: [Color; 16],
        }

        impl Colors {
            /// Each colour with the name ThemeSpace uses for it.
            pub fn iter(&self) -> impl Iterator<Item = (String, Color)> + '_ {
                [$(($name.to_owned(), self.$field),)*]
                    .into_iter()
                    .chain(self.ansi.iter().enumerate().map(|(i, c)| (format!("ansi{i}"), *c)))
            }

            fn set(&mut self, name: &str, color: Color) {
                match name {
                    $($name => self.$field = color,)*
                    _ => if let Some(slot) = ansi_index(name) {
                        self.ansi[slot] = color;
                    },
                }
            }
        }

        fn is_named(name: &str) -> bool {
            matches!(name, $($name)|*)
        }
    };
}

colors! {
    background = "background",
    surface = "surface",
    accent = "accent",
    foreground = "foreground",
    muted = "muted",
    success = "success",
    warning = "warning",
    error = "error",
    elevated = "elevated",
    input = "input",
    border = "border",
    focus = "focus",
    accent_fill = "accentFill",
    accent_foreground = "accentForeground",
    accent2 = "accent2",
    accent2_foreground = "accent2Foreground",
    accent3 = "accent3",
    accent3_foreground = "accent3Foreground",
    selection = "selection",
    selection_foreground = "selectionForeground",
    hover = "hover",
    info = "info",
    syntax_keyword = "syntaxKeyword",
    syntax_string = "syntaxString",
    syntax_number = "syntaxNumber",
    syntax_function = "syntaxFunction",
    syntax_type = "syntaxType",
    syntax_comment = "syntaxComment",
    chart1 = "chart1",
    chart2 = "chart2",
    chart3 = "chart3",
    chart4 = "chart4",
    chart5 = "chart5",
}

fn ansi_index(name: &str) -> Option<usize> {
    let digits = name.strip_prefix("ansi")?;
    let index: usize = digits.parse().ok()?;
    (index < 16 && index.to_string() == digits).then_some(index)
}

const BASE: [&str; 8] = [
    "background",
    "surface",
    "accent",
    "foreground",
    "muted",
    "success",
    "warning",
    "error",
];

/// Whether a palette's `overrides` may set this colour.
pub(crate) fn can_override(name: &str) -> bool {
    !BASE.contains(&name) && (is_named(name) || ansi_index(name).is_some())
}

/// Mirrors `resolve` in `web/lib/theme.ts`, which owns this maths.
pub(crate) fn resolve(p: &Palette, appearance: Appearance, contrast: f64) -> Colors {
    const ORCHID: Color = Color::hex(0xd38ed7);
    let own = |name: &str, fallback| p.overrides.get(name).copied().unwrap_or(fallback);
    let accent_fill = own("accentFill", p.accent);
    let accent2 = own("accent2", p.success);
    let accent3 = own("accent3", p.warning);
    let info = p.accent.mix(p.success, 0.3);
    let orchid = p.accent.mix(ORCHID, 0.65);
    let mut c = Colors {
        background: p.background,
        surface: p.surface,
        accent: p.accent,
        foreground: p.foreground,
        muted: p.muted,
        success: p.success,
        warning: p.warning,
        error: p.error,
        elevated: p.background.mix(p.foreground, 0.07),
        input: p.surface.mix(p.foreground, 0.04),
        border: p.background.mix(p.foreground, 0.15),
        focus: p.accent,
        accent_fill,
        accent_foreground: accent_fill.readable_text(),
        accent2,
        accent2_foreground: accent2.readable_text(),
        accent3,
        accent3_foreground: accent3.readable_text(),
        selection: p.background.mix(p.accent, 0.26),
        selection_foreground: p.foreground,
        hover: p.background.mix(p.foreground, 0.11),
        info,
        syntax_keyword: p.accent,
        syntax_string: p.warning,
        syntax_number: p.warning.mix(p.error, 0.3),
        syntax_function: p.accent.mix(p.foreground, 0.18),
        syntax_type: p.success.mix(p.accent, 0.45),
        syntax_comment: p.muted,
        chart1: p.accent,
        chart2: accent2,
        chart3: accent3,
        chart4: p.error,
        chart5: orchid,
        ansi: [
            p.background,
            p.error,
            p.success,
            p.warning,
            p.accent,
            orchid,
            info,
            p.foreground,
            p.muted,
            p.error.mix(p.foreground, 0.18),
            p.success.mix(p.foreground, 0.18),
            p.warning.mix(p.foreground, 0.18),
            p.accent.mix(p.foreground, 0.25),
            orchid.mix(p.foreground, 0.2),
            info.mix(p.foreground, 0.2),
            match appearance {
                Appearance::Dark => Color::hex(0xffffff),
                Appearance::Light => Color::hex(0x101320),
            },
        ],
    };
    for (name, color) in &p.overrides {
        c.set(name, *color);
    }
    if contrast != 100.0 {
        let base = contrast.min(100.0) / 100.0;
        let boost = (contrast - 100.0).max(0.0) / 100.0;
        let target = match appearance {
            Appearance::Dark => Color::hex(0xffffff),
            Appearance::Light => Color::hex(0x000000),
        };
        let text = |color: Color| c.background.mix(color, base).mix(target, boost);
        let foreground = text(c.foreground);
        let (muted, comment) = (text(c.muted), text(c.syntax_comment));
        c.border = c
            .background
            .mix(c.border, base)
            .mix(foreground, boost / 4.0);
        c.foreground = foreground;
        c.muted = muted;
        c.syntax_comment = comment;
    }
    c
}
