use egui::{
    Align, Button, Color32, CornerRadius, Layout, Rect, RichText, Role, ScrollArea, Sense, Slider,
    Stroke, StrokeKind, TextEdit, TextStyle, Ui, WidgetInfo, pos2, vec2,
};
use themespace::{CONTROLS, Mode, Settings, Theme};

use crate::color32;

const CARD: egui::Vec2 = vec2(132.0, 92.0);

/// The appearance settings for an app: light or dark, the theme, its sizes and
/// contrast, and import and export. Keep one between frames.
#[derive(Clone, Debug)]
pub struct AppearancePanel {
    /// System, light or dark.
    pub modes: bool,
    /// The list of themes.
    pub themes: bool,
    /// The sliders for size, contrast, menus, roundness and spacing.
    pub sliders: bool,
    /// Adding a theme from ThemeSpace and copying the one in use.
    pub files: bool,
    import: String,
    message: Option<(bool, String)>,
}

impl Default for AppearancePanel {
    fn default() -> Self {
        Self {
            modes: true,
            themes: true,
            sliders: true,
            files: true,
            import: String::new(),
            message: None,
        }
    }
}

impl AppearancePanel {
    /// Draws the panel. When something changed it applies it to the app and
    /// returns `true`, which is when to save `settings`.
    pub fn show(&mut self, ui: &mut Ui, settings: &mut Settings) -> bool {
        let before = settings.clone();
        ui.spacing_mut().item_spacing.y = ui.spacing().item_spacing.y.max(6.0);
        if self.modes {
            row(
                ui,
                "Appearance",
                "Follow your computer, or pick one",
                |ui| {
                    // Right to left, so last comes first.
                    for (mode, label) in [
                        (Mode::Dark, "Dark"),
                        (Mode::Light, "Light"),
                        (Mode::System, "System"),
                    ] {
                        ui.selectable_value(&mut settings.mode, mode, label);
                    }
                },
            );
            ui.separator();
        }
        if self.themes {
            heading(ui, "Theme");
            themes(ui, settings);
            ui.separator();
        }
        if self.sliders {
            sliders(ui, settings);
            ui.separator();
        }
        if self.files {
            self.files(ui, settings);
        }
        let changed = *settings != before;
        if changed {
            crate::apply(ui.ctx(), settings);
        }
        changed
    }

    fn files(&mut self, ui: &mut Ui, settings: &mut Settings) {
        ui.horizontal(|ui| {
            heading(ui, "Your themes");
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                if ui.button("Copy this theme").clicked() {
                    ui.ctx().copy_text(settings.theme.to_json());
                    self.message = Some((true, format!("Copied {}.", settings.theme.name)));
                }
                let id = settings.theme.id.clone();
                if settings.imported.iter().any(|t| t.id == id)
                    && ui.button("Remove this theme").clicked()
                {
                    self.message = Some((true, format!("Removed {}.", settings.theme.name)));
                    settings.remove(&id);
                }
                ui.hyperlink_to("Open ThemeSpace", "https://themespace.app");
            });
        });
        let hint = "Paste a theme's JSON from ThemeSpace";
        ScrollArea::vertical()
            .id_salt("themespace-import")
            .max_height(96.0)
            .show(ui, |ui| {
                let edit = ui.add(
                    TextEdit::multiline(&mut self.import)
                        .id_salt("themespace-import-text")
                        .hint_text(hint)
                        .font(TextStyle::Monospace)
                        .desired_rows(3)
                        .desired_width(f32::INFINITY),
                );
                if edit.changed() {
                    self.message = None;
                }
            });
        ui.horizontal(|ui| {
            let ready = !self.import.trim().is_empty();
            if ui.add_enabled(ready, Button::new("Add theme")).clicked() {
                self.message = Some(match settings.import(&self.import) {
                    Ok(()) => {
                        self.import.clear();
                        (true, format!("Added {}.", settings.theme.name))
                    }
                    Err(error) => (false, error.to_string()),
                });
            }
            if let Some((ok, text)) = &self.message {
                let color = if *ok {
                    ui.visuals().text_color()
                } else {
                    ui.visuals().error_fg_color
                };
                ui.label(RichText::new(text).color(color));
            }
        });
    }
}

fn heading(ui: &mut Ui, text: &str) {
    ui.label(RichText::new(text).strong());
}

/// A label and its explanation on the left, the control on the right.
fn row(ui: &mut Ui, label: &str, hint: &str, control: impl FnOnce(&mut Ui)) {
    ui.horizontal(|ui| {
        ui.vertical(|ui| {
            ui.spacing_mut().item_spacing.y = 2.0;
            heading(ui, label);
            ui.label(RichText::new(hint).small().weak());
        });
        ui.with_layout(Layout::right_to_left(Align::Center), control);
    });
}

fn sliders(ui: &mut Ui, settings: &mut Settings) {
    for control in CONTROLS {
        row(ui, control.label, control.hint, |ui| {
            let value = ui.label(control.text(&settings.theme.style));
            // A steady column, so sliders line up whatever the number is.
            let used = value.rect.width();
            ui.add_space((48.0 - used).max(0.0));
            let slider = ui.add(
                Slider::from_get_set(control.range.clone(), |new| {
                    if let Some(new) = new {
                        control.set(&mut settings.theme.style, new);
                    }
                    control.get(&settings.theme.style)
                })
                .step_by(control.step)
                .trailing_fill(true)
                .show_value(false),
            );
            let now = control.get(&settings.theme.style);
            slider.widget_info(|| WidgetInfo::slider(ui.is_enabled(), now, control.label));
        });
        // More than a label keeps from its own hint, so the pairs stay apart.
        ui.add_space(8.0);
    }
    let changed = settings.is_changed();
    if ui
        .add_enabled(changed, Button::new("Reset this theme"))
        .clicked()
    {
        let id = settings.theme.id.clone();
        settings.choose(&id);
    }
}

fn themes(ui: &mut Ui, settings: &mut Settings) {
    let mut chosen = None;
    let dark = ui.visuals().dark_mode;
    // Any theme in use is in the list, even one an app set by itself.
    let mut list: Vec<Theme> = settings.themes().cloned().collect();
    if !list.iter().any(|t| t.id == settings.theme.id) {
        list.push(settings.theme.clone());
    }
    let gap = ui.spacing().item_spacing.x;
    let columns = (((ui.available_width() + gap) / (CARD.x + gap)) as usize).max(1);
    for themes in list.chunks(columns) {
        ui.horizontal(|ui| {
            for theme in themes {
                let selected = theme.id == settings.theme.id;
                let card = card(ui, theme, dark, selected);
                if card.clicked() && !selected {
                    chosen = Some(theme.id.clone());
                }
            }
        });
    }
    if let Some(id) = chosen {
        settings.choose(&id);
    }
}

/// A small picture of an app wearing the theme, with its name below.
fn card(ui: &mut Ui, theme: &Theme, dark: bool, selected: bool) -> egui::Response {
    let (rect, response) = ui.allocate_exact_size(CARD, Sense::click());
    response.widget_info(|| {
        WidgetInfo::selected(Role::RadioButton, ui.is_enabled(), selected, &theme.name)
    });
    if !ui.is_rect_visible(rect) {
        return response;
    }
    let appearance = Settings {
        theme: theme.clone(),
        ..Settings::default()
    };
    let c = appearance.colors(dark);
    let name_height = 24.0;
    let picture = Rect::from_min_max(rect.min, pos2(rect.max.x, rect.max.y - name_height));
    let radius = CornerRadius::same(theme.style.radius.min(10.0) as u8);
    let painter = ui.painter().with_clip_rect(ui.clip_rect());
    painter.rect_filled(picture, radius, color32(c.background));
    let side = Rect::from_min_max(picture.min, pos2(picture.min.x + 34.0, picture.max.y));
    let left = CornerRadius {
        ne: 0,
        se: 0,
        ..radius
    };
    painter.rect_filled(side, left, color32(c.surface));
    let bar = |x: f32, y: f32, width: f32, color: Color32| {
        let min = picture.min + vec2(x, y);
        painter.rect_filled(Rect::from_min_size(min, vec2(width, 5.0)), 2.5, color);
    };
    bar(8.0, 12.0, 18.0, color32(c.accent));
    bar(8.0, 24.0, 14.0, color32(c.muted));
    bar(8.0, 36.0, 18.0, color32(c.muted));
    bar(44.0, 12.0, 54.0, color32(c.foreground));
    bar(44.0, 24.0, 72.0, color32(c.muted));
    for (i, color) in [c.accent, c.success, c.warning, c.error].iter().enumerate() {
        let center = picture.min + vec2(50.0 + i as f32 * 17.0, 46.0);
        painter.circle_filled(center, 5.5, color32(*color));
    }
    let visuals = ui.visuals();
    let edge = if selected {
        Stroke::new(2.0, visuals.hyperlink_color)
    } else if response.hovered() || response.has_focus() {
        visuals.widgets.hovered.bg_stroke
    } else {
        visuals.widgets.noninteractive.bg_stroke
    };
    painter.rect_stroke(picture, radius, edge, StrokeKind::Inside);
    let color = if selected {
        visuals.text_color()
    } else {
        visuals.weak_text_color()
    };
    let name = egui::WidgetText::from(RichText::new(&theme.name).small().color(color)).into_galley(
        ui,
        Some(egui::TextWrapMode::Truncate),
        CARD.x,
        TextStyle::Small,
    );
    painter.galley(
        pos2(rect.min.x, rect.max.y - name_height + 5.0),
        name,
        color,
    );
    response
}
