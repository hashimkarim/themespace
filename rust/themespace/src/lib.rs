#![doc = include_str!("../README.md")]

mod color;
mod colors;
mod controls;
mod parse;
mod settings;

use std::{collections::BTreeMap, fmt, sync::LazyLock};

use serde::{Deserialize, Deserializer, Serialize, Serializer, de, ser::SerializeMap};
use serde_json::Value;

pub use color::Color;
pub use colors::Colors;
pub use controls::{CONTROLS, Control};
pub use settings::{Mode, Settings};

/// Why a theme file was refused, in words for the person who chose it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Error(pub(crate) String);

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}
impl std::error::Error for Error {}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Appearance {
    Dark,
    Light,
}

/// The eight colours a theme chooses, and any others it sets by name.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Palette {
    pub background: Color,
    pub surface: Color,
    pub accent: Color,
    pub foreground: Color,
    pub muted: Color,
    pub success: Color,
    pub warning: Color,
    pub error: Color,
    pub overrides: BTreeMap<String, Color>,
}

/// Font family names. A theme often has none. Nothing here loads a font.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Fonts {
    pub body: Option<String>,
    pub heading: Option<String>,
    pub ui: Option<String>,
    pub mono: Option<String>,
}

/// The choices that aren't colours. [`style`] holds each one's range.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Style {
    /// Interface text, in pixels.
    pub size: f64,
    /// Code text, in pixels.
    pub code_size: f64,
    /// Corner radius, in pixels.
    pub radius: f64,
    /// The spacing unit, in pixels.
    pub spacing: f64,
    /// Shadow strength.
    pub shadow: f64,
    /// Transition time, in milliseconds.
    pub motion: f64,
    /// Percent. Already applied to [`Colors`].
    pub contrast: f64,
    /// How solid menus, dialogs and popovers are, in percent.
    pub glass: f64,
}

/// The range each [`Style`] field may have.
pub mod style {
    use std::ops::RangeInclusive;
    pub const SIZE: RangeInclusive<f64> = 11.0..=22.0;
    pub const CODE_SIZE: RangeInclusive<f64> = 10.0..=18.0;
    pub const RADIUS: RangeInclusive<f64> = 0.0..=24.0;
    pub const SPACING: RangeInclusive<f64> = 2.0..=8.0;
    pub const SHADOW: RangeInclusive<f64> = 0.0..=1.0;
    pub const MOTION: RangeInclusive<f64> = 0.0..=600.0;
    pub const CONTRAST: RangeInclusive<f64> = 50.0..=200.0;
    pub const GLASS: RangeInclusive<f64> = 40.0..=100.0;
}

/// The font pack a theme's families came from.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FontPack {
    pub id: String,
    pub name: String,
    pub author: String,
}

/// The theme this one was remixed from.
#[derive(Clone, Debug, PartialEq)]
pub struct Parent {
    pub id: String,
    pub name: String,
    pub author: String,
    pub version: Option<f64>,
}

/// A ThemeSpace theme. With serde it reads and writes ThemeSpace's own JSON.
#[derive(Clone, Debug, PartialEq)]
pub struct Theme {
    pub id: String,
    pub name: String,
    pub description: String,
    pub author: String,
    pub license: String,
    pub fonts: Fonts,
    pub font_pack: Option<FontPack>,
    pub style: Style,
    pub targets: Vec<String>,
    pub parent: Option<Parent>,
    // Private: a theme always has the appearance it opens in.
    default_appearance: Appearance,
    dark: Option<Palette>,
    light: Option<Palette>,
}

impl Theme {
    /// Reads a theme exported from ThemeSpace. Anything the website would
    /// refuse is refused here, with the same message.
    pub fn from_json(text: &str) -> Result<Self, Error> {
        let value = serde_json::from_str(text)
            .map_err(|_| Error("That file isn't valid JSON.".to_owned()))?;
        parse::theme(&value)
    }

    /// The theme as a file ThemeSpace can import.
    pub fn to_json(&self) -> String {
        serde_json::to_string_pretty(self).expect("a theme is always valid JSON")
    }

    /// The themes ThemeSpace ships.
    pub fn built_in() -> &'static [Theme] {
        static THEMES: LazyLock<Vec<Theme>> = LazyLock::new(|| {
            serde_json::from_str(include_str!("../data/themes.json")).expect("generated file")
        });
        &THEMES
    }

    /// The appearance the theme was designed around.
    pub fn default_appearance(&self) -> Appearance {
        self.default_appearance
    }

    /// The colours the theme chose, or `None` if it has no such appearance.
    pub fn palette(&self, appearance: Appearance) -> Option<&Palette> {
        match appearance {
            Appearance::Dark => self.dark.as_ref(),
            Appearance::Light => self.light.as_ref(),
        }
    }

    /// Adds or replaces an appearance.
    pub fn set_palette(&mut self, appearance: Appearance, palette: Palette) {
        match appearance {
            Appearance::Dark => self.dark = Some(palette),
            Appearance::Light => self.light = Some(palette),
        }
    }

    /// Every colour, or `None` if the theme has no such appearance.
    pub fn colors(&self, appearance: Appearance) -> Option<Colors> {
        self.palette(appearance)
            .map(|p| colors::resolve(p, appearance, self.style.contrast))
    }
}

/// Whole numbers without a decimal point, as JavaScript writes them.
fn number(n: f64) -> Value {
    if n.fract() == 0.0 && n.abs() < 1e15 {
        Value::from(n as i64)
    } else {
        Value::from(n)
    }
}

impl Serialize for Palette {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let mut map = s.serialize_map(None)?;
        for (name, color) in [
            ("background", self.background),
            ("surface", self.surface),
            ("accent", self.accent),
            ("foreground", self.foreground),
            ("muted", self.muted),
            ("success", self.success),
            ("warning", self.warning),
            ("error", self.error),
        ] {
            map.serialize_entry(name, &color.to_string())?;
        }
        let overrides: BTreeMap<_, _> = self
            .overrides
            .iter()
            .map(|(name, color)| (name, color.to_string()))
            .collect();
        map.serialize_entry("overrides", &overrides)?;
        map.end()
    }
}

struct Entries<'a>(Vec<(&'a str, Value)>);
impl Serialize for Entries<'_> {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.collect_map(self.0.iter().map(|(k, v)| (k, v)))
    }
}

impl Serialize for Theme {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        struct Modes<'a>(&'a Theme);
        impl Serialize for Modes<'_> {
            fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
                let mut map = s.serialize_map(None)?;
                if let Some(dark) = &self.0.dark {
                    map.serialize_entry("dark", dark)?;
                }
                if let Some(light) = &self.0.light {
                    map.serialize_entry("light", light)?;
                }
                map.end()
            }
        }
        let mut map = s.serialize_map(None)?;
        map.serialize_entry("schemaVersion", &1)?;
        map.serialize_entry("id", &self.id)?;
        map.serialize_entry("name", &self.name)?;
        map.serialize_entry("description", &self.description)?;
        map.serialize_entry("author", &self.author)?;
        map.serialize_entry("license", &self.license)?;
        map.serialize_entry(
            "defaultAppearance",
            match self.default_appearance {
                Appearance::Dark => "dark",
                Appearance::Light => "light",
            },
        )?;
        map.serialize_entry("modes", &Modes(self))?;
        let fonts = [
            ("body", &self.fonts.body),
            ("heading", &self.fonts.heading),
            ("ui", &self.fonts.ui),
            ("mono", &self.fonts.mono),
        ];
        map.serialize_entry(
            "fonts",
            &Entries(
                fonts
                    .into_iter()
                    .filter_map(|(role, name)| Some((role, Value::from(name.clone()?))))
                    .collect(),
            ),
        )?;
        let style = &self.style;
        map.serialize_entry(
            "style",
            &Entries(vec![
                ("size", number(style.size)),
                ("codeSize", number(style.code_size)),
                ("radius", number(style.radius)),
                ("spacing", number(style.spacing)),
                ("shadow", number(style.shadow)),
                ("motion", number(style.motion)),
                ("contrast", number(style.contrast)),
                ("glass", number(style.glass)),
            ]),
        )?;
        map.serialize_entry("targets", &self.targets)?;
        if let Some(parent) = &self.parent {
            let mut entries = vec![
                ("id", Value::from(parent.id.clone())),
                ("name", Value::from(parent.name.clone())),
                ("author", Value::from(parent.author.clone())),
            ];
            entries.extend(parent.version.map(|v| ("version", number(v))));
            map.serialize_entry("parent", &Entries(entries))?;
        }
        if let Some(pack) = &self.font_pack {
            map.serialize_entry(
                "fontPack",
                &Entries(vec![
                    ("id", Value::from(pack.id.clone())),
                    ("name", Value::from(pack.name.clone())),
                    ("author", Value::from(pack.author.clone())),
                ]),
            )?;
        }
        map.end()
    }
}

impl<'de> Deserialize<'de> for Theme {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        parse::theme(&Value::deserialize(d)?).map_err(de::Error::custom)
    }
}
