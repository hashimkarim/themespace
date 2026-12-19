//! Mirrors `parseTheme` in `web/lib/theme.ts`, check for check and in the same
//! order, so both refuse the same files with the same words.
use std::{collections::BTreeMap, sync::LazyLock};

use serde_json::{Map, Value};
use unicode_normalization::{UnicodeNormalization, char::is_combining_mark};

use crate::{
    Appearance, Color, Error, FontPack, Fonts, Palette, Parent, Style, Theme, colors::can_override,
    style,
};

type Result<T> = std::result::Result<T, Error>;

fn fail<T>(message: impl Into<String>) -> Result<T> {
    Err(Error(message.into()))
}

/// JavaScript's idea of a missing value: absent, or null.
fn given<'a>(map: &'a Map<String, Value>, key: &str) -> Option<&'a Value> {
    map.get(key).filter(|v| !v.is_null())
}

fn truthy(value: &Value) -> bool {
    match value {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64() != Some(0.0),
        Value::String(s) => !s.is_empty(),
        _ => true,
    }
}

fn object(value: Option<&Value>) -> Result<&Map<String, Value>> {
    match value {
        Some(Value::Object(map)) => Ok(map),
        _ => fail("Expected an object."),
    }
}

fn trim(text: &str) -> &str {
    // Rust and JavaScript disagree on two characters.
    text.trim_matches(|c: char| (c.is_whitespace() && c != '\u{85}') || c == '\u{feff}')
}

/// Lengths count UTF-16 units, as JavaScript's do.
fn string(value: Option<&Value>, max: usize, name: &str) -> Result<String> {
    match value.and_then(Value::as_str) {
        Some(text)
            if !trim(text).is_empty()
                && text.encode_utf16().count() <= max
                && !text.chars().any(|c| c < ' ') =>
        {
            Ok(trim(text).to_owned())
        }
        _ => fail(format!("Invalid {name}.")),
    }
}

fn number(value: Option<&Value>, range: &std::ops::RangeInclusive<f64>, name: &str) -> Result<f64> {
    match value.and_then(Value::as_f64) {
        Some(n) if range.contains(&n) => Ok(n),
        _ => fail(format!("Invalid {name}.")),
    }
}

fn number_or(
    value: Option<&Value>,
    default: f64,
    range: &std::ops::RangeInclusive<f64>,
    name: &str,
) -> Result<f64> {
    if value.is_none() {
        return Ok(default);
    }
    number(value, range, name)
}

pub(crate) fn slugify(text: &str) -> String {
    let mut slug = String::new();
    for c in text.to_lowercase().nfkd() {
        if c.is_ascii_lowercase() || c.is_ascii_digit() {
            slug.push(c);
        } else if !slug.ends_with('-') {
            slug.push('-');
        }
    }
    let slug = slug.strip_prefix('-').unwrap_or(&slug);
    let slug = slug.strip_suffix('-').unwrap_or(slug);
    let slug = &slug[..slug.len().min(60)];
    match slug.strip_suffix('-').unwrap_or(slug) {
        "" => "my-theme".to_owned(),
        slug => slug.to_owned(),
    }
}

/// A font name that's safe in every format ThemeSpace exports.
fn is_family(name: &str) -> bool {
    // `is_alphanumeric` also counts some marks and the circled letters.
    let circled = |c: char| {
        matches!(c, '\u{24b6}'..='\u{24e9}' | '\u{1f130}'..='\u{1f149}'
            | '\u{1f150}'..='\u{1f169}' | '\u{1f170}'..='\u{1f189}')
    };
    let letter = |c: char| c.is_alphanumeric() && !is_combining_mark(c) && !circled(c);
    let chars: Vec<char> = name.chars().collect();
    let (Some(&first), Some(&last)) = (chars.first(), chars.last()) else {
        return false;
    };
    chars.len() <= 60
        && letter(first)
        && chars
            .iter()
            .all(|&c| letter(c) || is_combining_mark(c) || " ._+-".contains(c))
        && (letter(last) || is_combining_mark(last) || last == '+')
        && (chars.len() > 1 || letter(last))
}

fn families(map: &Map<String, Value>) -> Result<Fonts> {
    let mut fonts = Fonts::default();
    for (role, slot) in [
        ("body", &mut fonts.body),
        ("heading", &mut fonts.heading),
        ("ui", &mut fonts.ui),
        ("mono", &mut fonts.mono),
    ] {
        let family = given(map, role).or_else(|| given(map, "sans").filter(|_| role == "body"));
        match family {
            None => {}
            Some(Value::String(name)) if is_family(name) => *slot = Some(name.clone()),
            Some(_) => return fail("Choose a supported font family."),
        }
    }
    Ok(fonts)
}

/// Families ThemeSpace once attached to its presets, by preset.
static ASSIGNED: LazyLock<BTreeMap<String, [String; 2]>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../data/assigned-fonts.json")).expect("generated file")
});

/// Older themes always stored a font pair, so ThemeSpace filled one in. Drop
/// the families it assigned and keep the ones someone chose or a scan found.
fn own_fonts(fonts: Fonts, id: &str, parent: Option<&Parent>, author: &str) -> Fonts {
    let same = |pair: [&str; 2]| {
        fonts.body.as_deref() == Some(pair[0]) && fonts.mono.as_deref() == Some(pair[1])
    };
    let assigned = |id: &str| {
        ASSIGNED
            .get(id.strip_prefix("preset-").unwrap_or(id))
            .is_some_and(|[body, mono]| same([body, mono]))
    };
    if same(["Geist", "Geist Mono"])
        || assigned(id)
        || parent.is_some_and(|p| assigned(&p.id))
        || (author == "Imported" && assigned("comfy"))
    {
        return Fonts::default();
    }
    // Scans only ever read the sans family; the rest came from the Comfy preset.
    if author == "ThemeSpace Companion" {
        let comfy = &ASSIGNED["comfy"][0];
        return Fonts {
            body: fonts.body.filter(|body| body != "Geist" && body != comfy),
            ..Fonts::default()
        };
    }
    fonts
}

fn palette(value: &Value, key: &str) -> Result<Palette> {
    let p = object(Some(value))?;
    let color = |role: &str| match p.get(role).and_then(Value::as_str).map(str::parse) {
        Some(Ok(color)) => Ok(color),
        _ => fail(format!(
            "Invalid {key} {role} color. Use six-digit hex colors."
        )),
    };
    Ok(Palette {
        background: color("background")?,
        surface: color("surface")?,
        accent: color("accent")?,
        foreground: color("foreground")?,
        muted: color("muted")?,
        success: color("success")?,
        warning: color("warning")?,
        error: color("error")?,
        overrides: match given(p, "overrides") {
            None => BTreeMap::new(),
            some => object(some)?
                .iter()
                .map(|(role, value)| {
                    let color = value.as_str().and_then(|v| v.parse::<Color>().ok());
                    match color {
                        Some(color) if can_override(role) => Ok((role.clone(), color)),
                        _ => fail(format!("Invalid override: {role}.")),
                    }
                })
                .collect::<Result<_>>()?,
        },
    })
}

pub(crate) fn theme(value: &Value) -> Result<Theme> {
    let t = object(Some(value))?;
    if t.get("schemaVersion").and_then(Value::as_f64) != Some(1.0) {
        return fail("Unsupported theme version. Choose a ThemeSpace version 1 JSON file.");
    }
    let default_appearance = match t.get("defaultAppearance").and_then(Value::as_str) {
        Some("dark") => Appearance::Dark,
        Some("light") => Appearance::Light,
        _ => return fail("Choose a valid default appearance."),
    };
    let modes = object(t.get("modes"))?;
    let mode = |key: &str| {
        modes
            .get(key)
            .filter(|v| truthy(v))
            .map(|v| palette(v, key))
            .transpose()
    };
    let (dark, light) = (mode("dark")?, mode("light")?);
    let default = match default_appearance {
        Appearance::Dark => &dark,
        Appearance::Light => &light,
    };
    if default.is_none() {
        return fail("The default appearance is missing.");
    }
    let none = Map::new();
    let fonts = match given(t, "fonts") {
        None => &none,
        some => object(some)?,
    };
    let s = object(t.get("style"))?;
    let chosen = families(fonts)?;
    let targets = match t.get("targets") {
        Some(Value::Array(list)) if list.len() <= 60 => list
            .iter()
            .map(|id| {
                id.as_str()
                    .filter(|id| {
                        (1..=50).contains(&id.len())
                            && id
                                .bytes()
                                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
                    })
                    .map(str::to_owned)
            })
            .collect::<Option<Vec<_>>>(),
        _ => None,
    };
    let Some(mut targets) = targets else {
        return fail("Invalid export targets.");
    };
    let mut seen = std::collections::HashSet::new();
    targets.retain(|id| seen.insert(id.clone()));
    // Older themes kept the base size with the families.
    let size = number_or(
        given(s, "size").or_else(|| given(fonts, "size")),
        14.0,
        &style::SIZE,
        "font size",
    )?;
    let license = match t.get("license").and_then(Value::as_str) {
        Some(l @ ("CC0-1.0" | "MIT" | "All rights reserved" | "Unspecified")) => l.to_owned(),
        _ => return fail("Choose a valid license."),
    };
    let id = slugify(&string(t.get("id"), 80, "theme ID")?);
    let name = string(t.get("name"), 80, "theme name")?;
    let description = t
        .get("description")
        .and_then(Value::as_str)
        .map(|text| {
            let mut units = 0;
            trim(text)
                .chars()
                .take_while(|c| {
                    units += c.len_utf16();
                    units <= 500
                })
                .map(|c| if c < ' ' { ' ' } else { c })
                .collect()
        })
        .unwrap_or_default();
    let author = string(t.get("author"), 80, "author")?;
    let code_size = size.clamp(*style::CODE_SIZE.start(), *style::CODE_SIZE.end());
    let style = Style {
        size,
        code_size: number_or(
            given(s, "codeSize"),
            code_size,
            &style::CODE_SIZE,
            "code size",
        )?,
        radius: number(s.get("radius"), &style::RADIUS, "radius")?,
        spacing: number(s.get("spacing"), &style::SPACING, "spacing")?,
        shadow: number(s.get("shadow"), &style::SHADOW, "shadow")?,
        motion: number(s.get("motion"), &style::MOTION, "motion")?,
        contrast: number_or(given(s, "contrast"), 100.0, &style::CONTRAST, "contrast")?,
        glass: number_or(given(s, "glass"), 100.0, &style::GLASS, "glass opacity")?,
    };
    let parent = t
        .get("parent")
        .filter(|v| truthy(v))
        .map(|value| {
            let p = object(Some(value))?;
            Ok(Parent {
                id: string(p.get("id"), 100, "parent ID")?,
                name: string(p.get("name"), 80, "parent name")?,
                author: string(p.get("author"), 80, "parent author")?,
                version: p
                    .get("version")
                    .map(|v| number(Some(v), &(1.0..=1e9), "parent version"))
                    .transpose()?,
            })
        })
        .transpose()?;
    let fonts = if fonts.contains_key("size") {
        own_fonts(chosen, &id, parent.as_ref(), &author)
    } else {
        chosen
    };
    let font_pack = t
        .get("fontPack")
        .filter(|v| truthy(v) && fonts != Fonts::default())
        .map(|value| {
            let pack = object(Some(value))?;
            Ok(FontPack {
                id: slugify(&string(pack.get("id"), 100, "font pack ID")?),
                name: string(pack.get("name"), 80, "font pack name")?,
                author: string(pack.get("author"), 80, "font pack author")?,
            })
        })
        .transpose()?;
    Ok(Theme {
        id,
        name,
        description,
        author,
        license,
        default_appearance,
        dark,
        light,
        fonts,
        font_pack,
        style,
        targets,
        parent,
    })
}
