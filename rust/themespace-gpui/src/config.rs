use std::collections::BTreeMap;

use gpui_kit::component::ThemeConfig;
use serde_json::{Value, json};
use themespace::{Appearance, Color, Theme};

use crate::hsla;

/// The theme as a gpui-kit theme. Font families are used only when they're in
/// `installed`, because gpui-kit takes a name on trust.
///
/// # Panics
/// If the theme has no such appearance. [`themespace::Settings::appearance`]
/// always gives one it has.
pub fn theme_config(theme: &Theme, appearance: Appearance, installed: &[String]) -> ThemeConfig {
    let mut kit: ThemeConfig = serde_json::from_value(config(theme, appearance, installed))
        .expect("gpui-kit's own format");
    // Not in the JSON: gpui-kit reads these names only when it's built with
    // syntax highlighting.
    let c = theme.colors(appearance).expect("checked above");
    let editor = kit.highlight.get_or_insert_default();
    editor.editor_background = Some(hsla(c.input));
    editor.editor_foreground = Some(hsla(c.foreground));
    editor.editor_active_line = Some(hsla(c.hover));
    editor.editor_line_number = Some(hsla(c.muted));
    editor.editor_active_line_number = Some(hsla(c.foreground));
    kit
}

fn config(theme: &Theme, appearance: Appearance, installed: &[String]) -> Value {
    let c = theme
        .colors(appearance)
        .expect("the theme's own appearance");
    let s = &theme.style;
    let dark = appearance == Appearance::Dark;
    let family = |choices: [&Option<String>; 2]| {
        choices
            .into_iter()
            .flatten()
            .find(|name| installed.contains(name))
            .cloned()
    };
    let hex = |color: Color| color.to_string();
    let alpha =
        |color: Color, percent: f64| format!("{color}{:02x}", (percent * 2.55).round() as u8);
    // A filled button one step lighter or darker under the pointer.
    let hover = |color: Color| hex(color.mix(c.background, 0.12));
    let press = |color: Color| hex(color.mix(c.background, 0.24));
    let on = |color: Color| hex(color.readable_text());

    let mut colors: BTreeMap<String, String> = [
        ("background", hex(c.background)),
        ("foreground", hex(c.foreground)),
        ("border", hex(c.border)),
        ("input.border", hex(c.border)),
        ("ring", hex(c.focus)),
        ("caret", hex(c.accent)),
        ("selection.background", alpha(c.accent, 30.0)),
        ("muted.background", hex(c.surface)),
        ("muted.foreground", hex(c.muted)),
        ("accent.background", hex(c.hover)),
        ("accent.foreground", hex(c.foreground)),
        ("popover.background", alpha(c.elevated, s.glass)),
        ("popover.foreground", hex(c.foreground)),
        ("link", hex(c.accent)),
        ("link.hover", hex(c.accent)),
        ("link.active", hex(c.accent)),
        ("button.background", hex(c.elevated)),
        ("button.hover.background", hex(c.hover)),
        ("button.active.background", hex(c.selection)),
        ("button.foreground", hex(c.foreground)),
        ("secondary.background", hex(c.elevated)),
        ("secondary.hover.background", hex(c.hover)),
        ("secondary.active.background", hex(c.selection)),
        ("secondary.foreground", hex(c.foreground)),
        ("group_box.background", hex(c.surface)),
        ("group_box.foreground", hex(c.foreground)),
        ("accordion.background", hex(c.background)),
        ("list.background", hex(c.background)),
        ("list.hover.background", hex(c.hover)),
        ("list.active.background", hex(c.selection)),
        ("list.active.border", hex(c.focus)),
        ("list.even.background", hex(c.surface)),
        ("list.head.background", hex(c.surface)),
        ("table.background", hex(c.background)),
        ("table.hover.background", hex(c.hover)),
        ("table.active.background", hex(c.selection)),
        ("table.active.border", hex(c.focus)),
        ("table.even.background", hex(c.surface)),
        ("table.head.background", hex(c.surface)),
        ("table.head.foreground", hex(c.muted)),
        ("table.row.border", hex(c.border)),
        ("tab_bar.background", hex(c.surface)),
        ("tab_bar.segmented.background", hex(c.surface)),
        ("tab.background", hex(c.surface)),
        ("tab.foreground", hex(c.muted)),
        ("tab.active.background", hex(c.background)),
        ("tab.active.foreground", hex(c.foreground)),
        ("sidebar.background", hex(c.surface)),
        ("sidebar.foreground", hex(c.foreground)),
        ("sidebar.border", hex(c.border)),
        ("sidebar.accent.background", hex(c.hover)),
        ("sidebar.accent.foreground", hex(c.foreground)),
        ("sidebar.primary.background", hex(c.accent_fill)),
        ("sidebar.primary.foreground", hex(c.accent_foreground)),
        ("title_bar.background", hex(c.surface)),
        ("title_bar.border", hex(c.border)),
        ("status_bar.background", hex(c.surface)),
        ("status_bar.border", hex(c.border)),
        ("window.border", hex(c.border)),
        ("skeleton.background", hex(c.hover)),
        ("progress.bar.background", hex(c.accent_fill)),
        ("slider.background", hex(c.accent_fill)),
        ("slider.thumb.background", hex(c.background)),
        ("switch.background", hex(c.border)),
        ("scrollbar.background", alpha(c.background, 0.0)),
        ("scrollbar.thumb.background", alpha(c.muted, 50.0)),
        ("scrollbar.thumb.hover.background", alpha(c.muted, 80.0)),
        ("drag.border", hex(c.focus)),
        ("drop_target.background", alpha(c.accent, 20.0)),
        ("chart.1", hex(c.chart1)),
        ("chart.2", hex(c.chart2)),
        ("chart.3", hex(c.chart3)),
        ("chart.4", hex(c.chart4)),
        ("chart.5", hex(c.chart5)),
        ("chart.bullish", hex(c.success)),
        ("chart.bearish", hex(c.error)),
        ("base.red", hex(c.ansi[1])),
        ("base.green", hex(c.ansi[2])),
        ("base.yellow", hex(c.ansi[3])),
        ("base.blue", hex(c.ansi[4])),
        ("base.magenta", hex(c.ansi[5])),
        ("base.cyan", hex(c.ansi[6])),
        ("base.red.light", hex(c.ansi[9])),
        ("base.green.light", hex(c.ansi[10])),
        ("base.yellow.light", hex(c.ansi[11])),
        ("base.blue.light", hex(c.ansi[12])),
        ("base.magenta.light", hex(c.ansi[13])),
        ("base.cyan.light", hex(c.ansi[14])),
    ]
    .map(|(name, color)| (name.to_owned(), color))
    .into();
    // gpui-kit's buttons read their own names as well as the general ones.
    for (name, fill, text) in [
        ("primary", c.accent_fill, hex(c.accent_foreground)),
        ("danger", c.error, on(c.error)),
        ("success", c.success, on(c.success)),
        ("warning", c.warning, on(c.warning)),
        ("info", c.info, on(c.info)),
    ] {
        for prefix in ["", "button."] {
            colors.insert(format!("{prefix}{name}.background"), hex(fill));
            colors.insert(format!("{prefix}{name}.hover.background"), hover(fill));
            colors.insert(format!("{prefix}{name}.active.background"), press(fill));
            colors.insert(format!("{prefix}{name}.foreground"), text.clone());
        }
    }
    let syntax: BTreeMap<_, _> = [
        ("attribute", c.syntax_function),
        ("boolean", c.syntax_number),
        ("comment", c.syntax_comment),
        ("comment_doc", c.syntax_comment),
        ("constant", c.syntax_number),
        ("constructor", c.syntax_type),
        ("enum", c.syntax_type),
        ("function", c.syntax_function),
        ("keyword", c.syntax_keyword),
        ("number", c.syntax_number),
        ("operator", c.foreground),
        ("property", c.foreground),
        ("punctuation", c.muted),
        ("string", c.syntax_string),
        ("tag", c.syntax_keyword),
        ("title", c.syntax_keyword),
        ("type", c.syntax_type),
        ("variable", c.foreground),
        ("link_text", c.accent),
        ("link_uri", c.accent),
    ]
    .map(|(name, color)| (name, json!({ "color": hex(color) })))
    .into();
    json!({
        "name": format!("{} {}", theme.name, if dark { "dark" } else { "light" }),
        "mode": if dark { "dark" } else { "light" },
        "font.size": s.size,
        "font.family": family([&theme.fonts.ui, &theme.fonts.body]),
        "mono_font.size": s.code_size,
        "mono_font.family": family([&theme.fonts.mono, &None]),
        "radius": s.radius.round() as u64,
        "radius.lg": (s.radius * 1.25).round() as u64,
        "shadow": s.shadow > 0.0,
        "colors": colors,
        "highlight": {
            "error": hex(c.error),
            "warning": hex(c.warning),
            "info": hex(c.info),
            "success": hex(c.success),
            "hint": hex(c.muted),
            "syntax": syntax,
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// gpui-kit ignores names it doesn't know, so a typo here or a rename
    /// there would otherwise pass unnoticed.
    #[test]
    fn every_name_is_one_gpui_kit_knows() {
        let theme = &Theme::built_in()[0];
        let written = config(theme, Appearance::Dark, &[]);
        let read = theme_config(theme, Appearance::Dark, &[]);
        let read = serde_json::to_value(read).unwrap();
        let has = |path: &[&str]| {
            let get = |from: &Value| {
                path.iter()
                    .try_fold(from.clone(), |v, key| v.get(*key).cloned())
                    .unwrap()
            };
            for name in get(&written).as_object().unwrap().keys() {
                let value = &get(&read)[name];
                let missing = value.is_null() && !name.ends_with("font.family");
                assert!(!missing, "{path:?} {name}");
            }
        };
        has(&[]);
        has(&["colors"]);
        has(&["highlight"]);
        has(&["highlight", "syntax"]);
    }
}
