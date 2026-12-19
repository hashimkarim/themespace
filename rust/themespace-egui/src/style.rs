use egui::{
    Color32, Context, CornerRadius, Margin, Stroke, Style, TextStyle, ThemePreference, Visuals,
    vec2,
};
use themespace::{Appearance, Color, Mode, Settings, Theme};

pub fn color32(c: Color) -> Color32 {
    Color32::from_rgb(c.r, c.g, c.b)
}

/// Puts the chosen theme on the whole app. Call it once at startup and again
/// whenever [`AppearancePanel::show`](crate::AppearancePanel::show) says
/// something changed. egui follows the computer's appearance by itself.
pub fn apply(ctx: &Context, settings: &Settings) {
    for slot in [egui::Theme::Dark, egui::Theme::Light] {
        let appearance = settings.appearance(slot == egui::Theme::Dark);
        // In a fixed mode both slots hold that appearance, so a system change
        // can't show the other one.
        let style = style_for(
            &settings.worn(appearance),
            appearance,
            (*ctx.style_of(slot)).clone(),
        );
        ctx.set_style_of(slot, style);
    }
    ctx.set_theme(match settings.mode {
        Mode::System => ThemePreference::System,
        Mode::Light => ThemePreference::Light,
        Mode::Dark => ThemePreference::Dark,
    });
    // The frame being drawn keeps the style it started with.
    ctx.request_repaint();
}

/// `base` with the theme's colours, sizes, corners, spacing and motion. Font
/// families stay as `base` has them, because egui can only draw fonts the app
/// has loaded. If the theme lacks the appearance, `base` comes back unchanged.
pub fn style_for(theme: &Theme, appearance: Appearance, mut base: Style) -> Style {
    let Some(c) = theme.colors(appearance) else {
        return base;
    };
    let s = &theme.style;
    let dark = appearance == Appearance::Dark;
    let line = |color| Stroke::new(1.0, color32(color));
    let radius = CornerRadius::same(s.radius as u8);
    let floating = {
        let [r, g, b, _] = color32(c.elevated).to_array();
        Color32::from_rgba_unmultiplied(r, g, b, (s.glass * 2.55).round() as u8)
    };

    let mut v = if dark {
        Visuals::dark()
    } else {
        Visuals::light()
    };
    v.panel_fill = color32(c.background);
    v.window_fill = floating;
    v.window_stroke = line(c.border);
    v.window_corner_radius = radius;
    v.menu_corner_radius = radius;
    let shade = Color32::from_black_alpha((s.shadow * 255.0).round() as u8);
    v.window_shadow.color = shade;
    v.popup_shadow.color = shade;
    v.faint_bg_color = color32(c.surface);
    v.extreme_bg_color = color32(c.input);
    v.code.bg_color = color32(c.surface);
    v.weak_text_color = Some(color32(c.muted));
    v.hyperlink_color = color32(c.accent);
    v.warn_fg_color = color32(c.warning);
    v.error_fg_color = color32(c.error);
    v.selection.bg_fill = color32(c.selection);
    v.selection.stroke = line(c.selection_foreground);
    v.text_cursor.stroke.color = color32(c.accent);
    let w = &mut v.widgets;
    for (widget, fill, edge) in [
        (&mut w.noninteractive, c.background, c.border),
        (&mut w.inactive, c.elevated, c.border),
        (&mut w.hovered, c.hover, c.focus),
        (&mut w.active, c.selection, c.focus),
        (&mut w.open, c.hover, c.border),
    ] {
        widget.bg_fill = color32(fill);
        widget.weak_bg_fill = color32(fill);
        widget.bg_stroke = line(edge);
        widget.fg_stroke = line(c.foreground);
        widget.corner_radius = radius;
        widget.expansion = 0.0;
    }
    base.visuals = v;

    for (style, font) in &mut base.text_styles {
        let size = match style {
            TextStyle::Small => s.size * 0.85,
            TextStyle::Body | TextStyle::Button => s.size,
            TextStyle::Heading => s.size * 1.4,
            TextStyle::Monospace => s.code_size,
            // The app's own styles keep the sizes it gave them.
            TextStyle::Name(_) => continue,
        };
        font.size = size as f32;
    }
    let unit = s.spacing as f32;
    base.spacing.item_spacing = vec2(unit * 2.0, unit * 1.5);
    base.spacing.button_padding = vec2(unit * 2.5, unit);
    base.spacing.window_margin = Margin::same((unit * 3.0) as i8);
    base.spacing.menu_margin = Margin::same((unit * 1.5) as i8);
    base.spacing.interact_size.y = s.size as f32 * 1.4 + unit * 1.5;
    base.animation_time = s.motion as f32 / 1000.0;
    base
}
