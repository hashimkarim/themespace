use egui::{
    Align, Button, CornerRadius, Layout, Rect, Response, RichText, Role as Kind, Sense, Slider,
    Stroke, StrokeKind, TextEdit, TextStyle, Ui, UiBuilder, WidgetInfo, pos2, vec2,
};
use themespace::{
    Appearance, CONTROLS, Color, Draft, Mode, ROLES, Settings, Tab, Theme, read_code, show_code,
};

use crate::picture::{self, CIRCLE};

#[cfg(feature = "online")]
use crate::waiting::Waiting;
#[cfg(feature = "online")]
use themespace::online::{self, Found};

/// Cards shown before "Show more".
const PAGE: usize = 24;
const CARD_WIDTH: f32 = 190.0;
const CARD_HEIGHT: f32 = 122.0;
/// How long typing must rest before a search is sent.
#[cfg(feature = "online")]
const REST: f64 = 0.35;

/// The appearance settings for an app: light or dark, the themes, a browser
/// and an editor for more, and the sliders. Keep one between frames.
#[derive(Clone, Debug)]
pub struct AppearancePanel {
    /// System, light or dark.
    pub modes: bool,
    /// The themes.
    pub themes: bool,
    /// Making, adding, changing and removing themes.
    pub library: bool,
    /// The sliders for size, contrast, menus, roundness and spacing.
    pub sliders: bool,
    /// Looking up codes and the Explore tab. Nothing is asked of the server
    /// until someone uses one of them.
    #[cfg(feature = "online")]
    pub online: bool,
    /// Where codes and Explore come from.
    #[cfg(feature = "online")]
    pub server: String,
    page: Page,
    message: Option<Message>,
    #[cfg(feature = "online")]
    explore: Explore,
    #[cfg(feature = "online")]
    lookup: Option<Waiting<Found>>,
}

#[derive(Clone, Debug)]
enum Message {
    Done(String),
    Problem(String),
}

#[derive(Clone, Debug, Default)]
enum Page {
    #[default]
    Main,
    Browse {
        tab: Tab,
        query: String,
        entry: String,
        shown: usize,
    },
    Edit {
        draft: Box<Draft>,
        appearance: Appearance,
        /// The colour codes being typed.
        hex: [String; ROLES.len()],
    },
}

#[cfg(feature = "online")]
#[derive(Clone, Debug, Default)]
struct Explore {
    /// The search the results are for.
    loaded: Option<String>,
    found: Vec<Found>,
    problem: Option<String>,
    waiting: Option<(String, Waiting<Vec<Found>>)>,
    typed_at: f64,
}

/// What someone did to a card.
enum Act {
    Use(Option<Appearance>),
    Copy,
    Edit,
    CopyCode(String),
    CopyJson,
    Remove,
}

impl Default for AppearancePanel {
    fn default() -> Self {
        Self {
            modes: true,
            themes: true,
            library: true,
            sliders: true,
            #[cfg(feature = "online")]
            online: true,
            #[cfg(feature = "online")]
            server: online::SERVER.to_owned(),
            page: Page::Main,
            message: None,
            #[cfg(feature = "online")]
            explore: Explore::default(),
            #[cfg(feature = "online")]
            lookup: None,
        }
    }
}

impl AppearancePanel {
    /// Draws the panel. When something changed it applies it to the app and
    /// returns `true`, which is when to save `settings`.
    pub fn show(&mut self, ui: &mut Ui, settings: &mut Settings) -> bool {
        let before = settings.clone();
        ui.spacing_mut().item_spacing.y = ui.spacing().item_spacing.y.max(6.0);
        #[cfg(feature = "online")]
        self.finish_lookup(settings);
        match std::mem::take(&mut self.page) {
            Page::Main => self.main(ui, settings),
            Page::Browse {
                tab,
                query,
                entry,
                shown,
            } => self.browse(ui, settings, tab, query, entry, shown),
            Page::Edit {
                draft,
                appearance,
                hex,
            } => self.edit(ui, settings, draft, appearance, hex),
        }
        let changed = *settings != before;
        if changed {
            crate::apply(ui.ctx(), settings);
        }
        changed
    }

    /// Goes to another page. Whatever was said belonged to this one.
    fn open(&mut self, page: Page) {
        self.page = page;
        self.message = None;
    }

    fn open_editor(&mut self, draft: Draft, ui: &Ui) {
        let shown = if ui.visuals().dark_mode {
            Appearance::Dark
        } else {
            Appearance::Light
        };
        let appearance = match draft.theme().palette(shown) {
            Some(_) => shown,
            None => draft.theme().default_appearance(),
        };
        self.open(Page::Edit {
            draft: Box::new(draft),
            appearance,
            hex: Default::default(),
        });
    }

    fn main(&mut self, ui: &mut Ui, settings: &mut Settings) {
        if self.modes {
            heading(ui, "Appearance");
            modes(ui, settings);
            ui.add_space(12.0);
        }
        if self.themes {
            ui.horizontal(|ui| {
                heading(ui, "Theme");
                if !self.library {
                    return;
                }
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    if ui.button("Add theme").clicked() {
                        self.open_browser();
                    }
                    if ui.button("Create theme").clicked() {
                        self.open_editor(settings.create(), ui);
                    }
                });
            });
            self.say(ui);
            let list: Vec<Theme> = settings.main_list().into_iter().cloned().collect();
            if let Some((i, act)) = self.grid(ui, settings, &list, false) {
                self.act(ui, settings, &list[i], act);
            }
            ui.add_space(12.0);
        }
        if self.sliders {
            heading(ui, "Interface");
            ui.add_space(4.0);
            sliders(ui, settings);
        }
    }

    fn open_browser(&mut self) {
        self.open(Page::Browse {
            tab: Tab::All,
            query: String::new(),
            entry: String::new(),
            shown: PAGE,
        });
    }

    fn say(&self, ui: &mut Ui) {
        match &self.message {
            Some(Message::Done(text)) => ui.label(text),
            Some(Message::Problem(text)) => {
                ui.label(RichText::new(text).color(ui.visuals().error_fg_color))
            }
            None => return,
        };
    }

    /// Cards in as many columns as fit. Returns what was done to which one.
    fn grid(
        &self,
        ui: &mut Ui,
        settings: &Settings,
        list: &[Theme],
        browsing: bool,
    ) -> Option<(usize, Act)> {
        let mut done = None;
        let gap = 8.0;
        let width = ui.available_width();
        let columns = (((width + gap) / (CARD_WIDTH + gap)) as usize).max(1);
        let card_width = (width - gap * (columns - 1) as f32) / columns as f32;
        ui.scope(|ui| {
            ui.spacing_mut().item_spacing = vec2(gap, gap);
            for (row, themes) in list.chunks(columns).enumerate() {
                ui.horizontal(|ui| {
                    for (column, theme) in themes.iter().enumerate() {
                        if let Some(act) = self.card(ui, settings, theme, card_width, browsing) {
                            done = Some((row * columns + column, act));
                        }
                    }
                });
            }
        });
        done
    }

    fn card(
        &self,
        ui: &mut Ui,
        settings: &Settings,
        theme: &Theme,
        width: f32,
        browsing: bool,
    ) -> Option<Act> {
        let mut act = None;
        let height = CARD_HEIGHT + if browsing { 16.0 } else { 0.0 };
        let (rect, card) = ui.allocate_exact_size(vec2(width, height), Sense::click());
        let used = |appearance| settings.uses(&theme.id, appearance);
        let both = used(Appearance::Light) && used(Appearance::Dark);
        card.widget_info(|| WidgetInfo::selected(Kind::Button, true, both, &theme.name));
        if card.clicked() {
            act = Some(Act::Use(None));
        }
        if !ui.is_rect_visible(rect) {
            return act;
        }
        let visuals = ui.visuals();
        let corner = visuals.window_corner_radius.nw.min(12);
        let edge = if card.hovered() || card.has_focus() {
            Stroke::new(1.0, visuals.weak_text_color())
        } else {
            visuals.widgets.noninteractive.bg_stroke
        };
        ui.painter().rect(
            rect,
            CornerRadius::same(corner),
            visuals.faint_bg_color,
            edge,
            StrokeKind::Inside,
        );
        let has: Vec<Appearance> = [Appearance::Light, Appearance::Dark]
            .into_iter()
            .filter(|a| theme.palette(*a).is_some())
            .collect();
        let ring = CIRCLE + 10.0;
        let total = has.len() as f32 * ring + (has.len() - 1) as f32 * 10.0;
        for (i, appearance) in has.into_iter().enumerate() {
            let left = rect.center().x - total / 2.0 + i as f32 * (ring + 10.0);
            let area = Rect::from_min_size(pos2(left, rect.top() + 12.0), vec2(ring, ring));
            let selected = used(appearance);
            let word = match appearance {
                Appearance::Light => "light",
                Appearance::Dark => "dark",
            };
            let circle = ui
                .interact(area, card.id.with(word), Sense::click())
                .on_hover_text(format!("Use for {word} only"));
            let label = format!("Use {} for {word}", theme.name);
            circle.widget_info(|| WidgetInfo::selected(Kind::Button, true, selected, &label));
            picture::circle(ui.painter(), area.shrink(5.0), theme, appearance);
            let accent = ui.visuals().hyperlink_color;
            if selected {
                ui.painter().circle_stroke(
                    area.center(),
                    ring / 2.0 - 1.0,
                    Stroke::new(2.0, accent),
                );
                let corner = area.right_bottom() - vec2(9.0, 9.0);
                picture::badge(ui.painter(), corner, appearance, ui);
            } else if circle.hovered() || circle.has_focus() {
                let line = ui.visuals().weak_text_color();
                ui.painter()
                    .circle_stroke(area.center(), ring / 2.0 - 1.0, Stroke::new(1.0, line));
            }
            if circle.clicked() {
                act = Some(Act::Use(Some(appearance)));
            }
        }
        let below = Rect::from_min_max(
            pos2(rect.left() + 12.0, rect.top() + 12.0 + ring + 6.0),
            rect.max - vec2(8.0, 6.0),
        );
        let mut foot = ui.new_child(
            UiBuilder::new()
                .id_salt(card.id.with("foot"))
                .max_rect(below)
                .layout(Layout::right_to_left(Align::Center)),
        );
        let ui = &mut foot;
        if self.library
            && settings.find(&theme.id).is_some()
            && let Some(chosen) = card_menu(ui, settings, theme)
        {
            act = Some(chosen);
        }
        // Painted, because the card already says its name to screen readers.
        let words = ui.available_rect_before_wrap();
        let line = |text: RichText| {
            let wrap = Some(egui::TextWrapMode::Truncate);
            egui::WidgetText::from(text).into_galley(ui, wrap, words.width(), TextStyle::Body)
        };
        let mut lines = vec![line(RichText::new(&theme.name).strong())];
        if browsing {
            lines.push(line(
                RichText::new(format!("By {}", theme.author)).small().weak(),
            ));
        }
        let height: f32 = lines.iter().map(|l| l.size().y).sum();
        let mut top = words.center().y - height / 2.0;
        for line in lines {
            let next = top + line.size().y;
            let color = ui.visuals().text_color();
            ui.painter().galley(pos2(words.left(), top), line, color);
            top = next;
        }
        act
    }

    fn act(&mut self, ui: &Ui, settings: &mut Settings, theme: &Theme, act: Act) {
        self.message = None;
        match act {
            Act::Use(None) => settings.choose(&theme.id),
            Act::Use(Some(appearance)) => settings.choose_for(&theme.id, appearance),
            Act::Copy => {
                if let Some(draft) = settings.copy(&theme.id) {
                    self.open_editor(draft, ui);
                }
            }
            Act::Edit => {
                if let Some(draft) = settings.edit(&theme.id) {
                    self.open_editor(draft, ui);
                }
            }
            Act::CopyCode(code) => {
                let code = show_code(&code);
                ui.ctx().copy_text(code.clone());
                self.message = Some(Message::Done(format!(
                    "Copied {code}, the code for {}.",
                    theme.name
                )));
            }
            Act::CopyJson => {
                ui.ctx().copy_text(theme.to_json());
                self.message = Some(Message::Done(format!("Copied {} as JSON.", theme.name)));
            }
            Act::Remove => {
                settings.remove(&theme.id);
                self.message = Some(Message::Done(format!("Removed {}.", theme.name)));
            }
        }
    }

    fn browse(
        &mut self,
        ui: &mut Ui,
        settings: &mut Settings,
        mut tab: Tab,
        mut query: String,
        mut entry: String,
        mut shown: usize,
    ) {
        let mut back = false;
        ui.horizontal(|ui| {
            back = ui.button("Back").clicked();
            heading(ui, "Add a theme");
        });
        ui.add_space(4.0);
        ui.horizontal(|ui| {
            let label = ui.label("Code").id;
            let waiting = self.is_looking_up();
            let field = ui
                .add_enabled(
                    !waiting,
                    TextEdit::singleline(&mut entry)
                        .id_salt("themespace-entry")
                        .hint_text("SHJLK, or a theme's JSON")
                        .desired_width(220.0),
                )
                .labelled_by(label);
            if field.changed() {
                self.message = None;
            }
            let entered = field.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter));
            let ready = !waiting && !entry.trim().is_empty();
            let add = ui.add_enabled(ready, Button::new("Add")).clicked();
            if ready && (add || entered) {
                self.add(ui, settings, &entry);
            }
            if waiting {
                ui.spinner();
                ui.label("Looking it up…");
            }
        });
        self.say(ui);
        ui.add_space(8.0);
        ui.horizontal(|ui| {
            for other in Tab::EVERY {
                if other == Tab::Explore && !self.is_online() {
                    continue;
                }
                if ui.selectable_label(tab == other, other.label()).clicked() && tab != other {
                    tab = other;
                    shown = PAGE;
                    self.message = None;
                }
            }
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                let search = ui.add(
                    TextEdit::singleline(&mut query)
                        .id_salt("themespace-search")
                        .hint_text("Search names and authors")
                        .desired_width(220.0),
                );
                search
                    .widget_info(|| WidgetInfo::labeled(Kind::SearchInput, true, "Search themes"));
                if search.changed() {
                    shown = PAGE;
                    #[cfg(feature = "online")]
                    {
                        self.explore.typed_at = ui.input(|i| i.time);
                    }
                }
            });
        });
        ui.add_space(2.0);
        #[cfg(feature = "online")]
        if tab == Tab::Explore {
            self.load_explore(ui, &query);
        }
        let list: Vec<Theme> = match tab {
            #[cfg(feature = "online")]
            Tab::Explore => self.explore.found.iter().map(|f| f.theme.clone()).collect(),
            _ => settings.search(tab, &query).into_iter().cloned().collect(),
        };
        let page = &list[..shown.min(list.len())];
        let picked = self.grid(ui, settings, page, true);
        if list.is_empty() {
            self.nothing(ui, tab, &query);
        }
        if list.len() > shown {
            ui.add_space(4.0);
            if ui
                .button(format!("Show more ({} left)", list.len() - shown))
                .clicked()
            {
                shown += PAGE * 2;
            }
        }
        // `add` may have gone back to the main page by itself.
        let added = matches!(self.message, Some(Message::Done(_)));
        if !back && !added {
            self.page = Page::Browse {
                tab,
                query,
                entry,
                shown,
            };
        } else if back {
            self.message = None;
        }
        if let Some((i, act)) = picked {
            let theme = list[i].clone();
            #[cfg(feature = "online")]
            if let (Tab::Explore, Act::Use(appearance)) = (tab, &act) {
                let code = self.explore.found[i].code.clone();
                let id = settings.insert(theme, Some(code));
                match appearance {
                    Some(appearance) => settings.choose_for(&id, *appearance),
                    None => settings.choose(&id),
                }
                return;
            }
            self.act(ui, settings, &theme, act);
        }
    }

    /// Why there are no cards.
    fn nothing(&mut self, ui: &mut Ui, tab: Tab, query: &str) {
        ui.add_space(24.0);
        #[cfg(feature = "online")]
        if tab == Tab::Explore {
            if let Some(problem) = self.explore.problem.clone() {
                ui.vertical_centered(|ui| {
                    ui.label(problem);
                    if ui.button("Try again").clicked() {
                        self.explore.problem = None;
                        self.explore.loaded = None;
                    }
                });
                return;
            }
            if self.explore.loaded.as_deref() != Some(query.trim()) {
                ui.vertical_centered(|ui| {
                    ui.spinner();
                    ui.label("Loading themes from ThemeSpace…");
                });
                return;
            }
        }
        let (title, hint) = match tab {
            _ if !query.trim().is_empty() => ("No themes found", "Try another name or author."),
            Tab::Mine => (
                "No themes of your own yet",
                "Add one with its code, or go back and create one.",
            ),
            _ => (
                "Nothing published yet",
                "Publish the first on themespace.app.",
            ),
        };
        ui.vertical_centered(|ui| {
            heading(ui, title);
            ui.label(RichText::new(hint).weak());
        });
    }

    /// Adds what was typed: a code, or a theme's JSON.
    fn add(&mut self, ui: &Ui, settings: &mut Settings, entry: &str) {
        let entry = entry.trim();
        let Some(code) = read_code(entry) else {
            self.message = Some(if entry.starts_with('{') {
                match settings.import(entry) {
                    Ok(id) => added(settings, &id),
                    Err(error) => Message::Problem(error.to_string()),
                }
            } else {
                Message::Problem(
                    "That isn't a theme code or a theme's JSON. Codes are 5 or 8 letters without vowels, like SHJLK or KQMX-HTZR.".to_owned(),
                )
            });
            return;
        };
        if let Some(theme) = Theme::by_code(&code) {
            settings.choose(&theme.id);
            self.message = Some(added(settings, &theme.id));
            return;
        }
        #[cfg(feature = "online")]
        if self.online {
            let server = self.server.clone();
            self.message = None;
            self.lookup = Some(Waiting::start(ui.ctx(), move || {
                online::by_code(&server, &code)
            }));
            return;
        }
        let _ = ui;
        self.message = Some(Message::Problem(format!(
            "This app has no theme with the code {}.",
            show_code(&code)
        )));
    }

    #[cfg(feature = "online")]
    fn finish_lookup(&mut self, settings: &mut Settings) {
        let Some(answer) = self.lookup.as_ref().and_then(Waiting::take) else {
            return;
        };
        self.lookup = None;
        // Someone who left the page still gets the theme they asked for.
        match answer {
            Ok(found) => {
                let id = settings.add(found.theme, Some(found.code));
                self.message = Some(added(settings, &id));
                if matches!(self.page, Page::Browse { .. }) {
                    self.page = Page::Main;
                }
            }
            Err(error) => self.message = Some(Message::Problem(error.to_string())),
        }
    }

    /// Starts a search once typing rests, and takes in the answer.
    #[cfg(feature = "online")]
    fn load_explore(&mut self, ui: &Ui, query: &str) {
        let query = query.trim();
        if let Some((asked, waiting)) = &self.explore.waiting
            && let Some(answer) = waiting.take()
        {
            let asked = asked.clone();
            self.explore.waiting = None;
            match answer {
                Ok(found) => {
                    self.explore.found = found;
                    self.explore.problem = None;
                }
                Err(error) => {
                    self.explore.found.clear();
                    self.explore.problem = Some(error.to_string());
                }
            }
            self.explore.loaded = Some(asked);
        }
        if self.explore.loaded.as_deref() == Some(query) || self.explore.waiting.is_some() {
            return;
        }
        let rested = ui.input(|i| i.time) - self.explore.typed_at;
        if self.explore.loaded.is_some() && rested < REST {
            let rest = std::time::Duration::from_secs_f64(REST - rested);
            ui.ctx().request_repaint_after(rest);
            return;
        }
        self.explore.problem = None;
        let (server, asked) = (self.server.clone(), query.to_owned());
        let wanted = asked.clone();
        let waiting = Waiting::start(ui.ctx(), move || online::explore(&server, &wanted));
        self.explore.waiting = Some((asked, waiting));
    }

    fn is_online(&self) -> bool {
        #[cfg(feature = "online")]
        return self.online;
        #[cfg(not(feature = "online"))]
        false
    }

    fn is_looking_up(&self) -> bool {
        #[cfg(feature = "online")]
        return self.lookup.is_some();
        #[cfg(not(feature = "online"))]
        false
    }

    fn edit(
        &mut self,
        ui: &mut Ui,
        settings: &mut Settings,
        mut draft: Box<Draft>,
        mut appearance: Appearance,
        mut hex: [String; ROLES.len()],
    ) {
        let (mut cancel, mut save) = (false, false);
        ui.horizontal(|ui| {
            let title = if draft.is_edit() {
                "Edit theme"
            } else {
                "Create a theme"
            };
            heading(ui, title);
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                let colors = settings.colors(match ui.visuals().dark_mode {
                    true => Appearance::Dark,
                    false => Appearance::Light,
                });
                let text =
                    RichText::new("Save theme").color(crate::color32(colors.accent_foreground));
                let button = egui::Button::new(text).fill(crate::color32(colors.accent_fill));
                save = ui.add(button).clicked();
                cancel = ui.button("Cancel").clicked();
            });
        });
        self.say(ui);
        ui.add_space(6.0);
        ui.horizontal(|ui| {
            let label = ui.label("Name").id;
            ui.add(
                TextEdit::singleline(&mut draft.name)
                    .id_salt("themespace-name")
                    .char_limit(80)
                    .desired_width(260.0),
            )
            .labelled_by(label);
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                // A theme with one half has nothing to switch to.
                if [Appearance::Light, Appearance::Dark]
                    .iter()
                    .any(|a| draft.theme().palette(*a).is_none())
                {
                    return;
                }
                // Right to left, so last comes first.
                for (other, label) in [(Appearance::Dark, "Dark"), (Appearance::Light, "Light")] {
                    if ui.selectable_label(appearance == other, label).clicked() {
                        appearance = other;
                    }
                }
            });
        });
        ui.add_space(6.0);
        // Side by side when there's room, so a change shows where you look.
        let wide = ui.available_width() >= 560.0;
        let direction = match wide {
            true => Layout::left_to_right(Align::Min),
            false => Layout::top_down(Align::Min),
        };
        ui.with_layout(direction, |ui| {
            if let Some(colors) = draft.theme().colors(appearance) {
                let width = match wide {
                    true => ui.available_width() - 250.0,
                    false => ui.available_width(),
                }
                .min(460.0);
                let (rect, _) = ui.allocate_exact_size(vec2(width, width * 0.6), Sense::hover());
                picture::wireframe(ui.painter(), rect, rect, &colors);
                let edge = ui.visuals().widgets.noninteractive.bg_stroke;
                ui.painter()
                    .rect_stroke(rect, 0.0, edge, StrokeKind::Inside);
            }
            ui.vertical(|ui| color_rows(ui, &mut draft, appearance, &mut hex));
        });
        if cancel {
            self.message = None;
        } else if save {
            match settings.save(draft.as_ref().clone()) {
                Ok(id) => {
                    let name = settings.find(&id).map_or("", |t| &t.name);
                    self.message = Some(Message::Done(format!("Saved {name}.")));
                }
                Err(error) => {
                    self.message = Some(Message::Problem(error.to_string()));
                    self.page = Page::Edit {
                        draft,
                        appearance,
                        hex,
                    };
                }
            }
        } else {
            self.page = Page::Edit {
                draft,
                appearance,
                hex,
            };
        }
    }
}

/// A swatch to pick with, the colour as text, and what it's for.
fn color_rows(
    ui: &mut Ui,
    draft: &mut Draft,
    appearance: Appearance,
    hex: &mut [String; ROLES.len()],
) {
    for (role, text) in ROLES.iter().zip(hex) {
        let Some(color) = draft.color(role, appearance) else {
            continue;
        };
        ui.horizontal(|ui| {
            let mut rgb = [color.r, color.g, color.b];
            let swatch = ui.color_edit_button_srgb(&mut rgb);
            swatch.widget_info(|| {
                WidgetInfo::labeled(Kind::ColorWell, true, format!("{} colour", role.label))
            });
            // A background's own colour would blend into the page.
            let edge = Stroke::new(1.0, ui.visuals().weak_text_color());
            let corner = ui.visuals().widgets.inactive.corner_radius;
            ui.painter()
                .rect_stroke(swatch.rect, corner, edge, StrokeKind::Inside);
            let [r, g, b] = rgb;
            let picked = Color { r, g, b };
            if picked != color {
                draft.set_color(role, appearance, picked);
            }
            let field = ui.add(
                TextEdit::singleline(text)
                    .id_salt(("themespace-hex", role.label))
                    .font(TextStyle::Monospace)
                    .char_limit(7)
                    .desired_width(92.0),
            );
            field.widget_info(|| {
                WidgetInfo::labeled(Kind::TextInput, true, format!("{} code", role.label))
            });
            if field.changed()
                && let Ok(typed) = text.parse()
            {
                draft.set_color(role, appearance, typed);
            }
            // Follow the colour in use, except while someone types.
            if !field.has_focus()
                && let Some(now) = draft.color(role, appearance)
                && *text != now.to_string()
            {
                *text = now.to_string();
                ui.ctx().request_repaint();
            }
            ui.label(role.label);
        });
    }
}

fn added(settings: &Settings, id: &str) -> Message {
    let name = settings.find(id).map_or("", |t| &t.name);
    Message::Done(format!("Now using {name}."))
}

fn card_menu(ui: &mut Ui, settings: &Settings, theme: &Theme) -> Option<Act> {
    let mut act = None;
    ui.visuals_mut().button_frame = false;
    let menu = ui.menu_button("     ", |ui| {
        let own = settings.added().iter().any(|a| a.theme.id == theme.id);
        if own && ui.button("Edit").clicked() {
            act = Some(Act::Edit);
        }
        if ui.button("Make a copy").clicked() {
            act = Some(Act::Copy);
        }
        if let Some(code) = settings.code(&theme.id)
            && ui
                .button(format!("Copy code {}", show_code(code)))
                .clicked()
        {
            act = Some(Act::CopyCode(code.to_owned()));
        }
        if ui.button("Copy as JSON").clicked() {
            act = Some(Act::CopyJson);
        }
        if own && ui.button("Remove").clicked() {
            act = Some(Act::Remove);
        }
    });
    // Painted, because a font's "…" sits on the baseline.
    let middle = menu.response.rect.center();
    for x in [-4.5, 0.0, 4.5] {
        let color = ui.visuals().text_color();
        ui.painter()
            .circle_filled(middle + vec2(x, 0.0), 1.3, color);
    }
    let label = format!("More for {}", theme.name);
    menu.response
        .widget_info(|| WidgetInfo::labeled(Kind::Button, true, &label));
    act
}

fn heading(ui: &mut Ui, text: &str) {
    ui.label(RichText::new(text).strong());
}

/// System, light and dark, each a picture of the themes chosen for it.
fn modes(ui: &mut Ui, settings: &mut Settings) {
    let gap = 8.0;
    let width = (ui.available_width() - gap * 2.0) / 3.0;
    let picture = (width * 0.56).min(140.0);
    let height = picture + 38.0;
    ui.horizontal(|ui| {
        ui.spacing_mut().item_spacing.x = gap;
        for (mode, label) in [
            (Mode::System, "System"),
            (Mode::Light, "Light"),
            (Mode::Dark, "Dark"),
        ] {
            let selected = settings.mode == mode;
            let (rect, tile) = ui.allocate_exact_size(vec2(width, height), Sense::click());
            tile.widget_info(|| WidgetInfo::selected(Kind::RadioButton, true, selected, label));
            if tile.clicked() {
                settings.mode = mode;
            }
            mode_tile(ui, settings, mode, label, rect, &tile, selected);
        }
    });
}

fn mode_tile(
    ui: &Ui,
    settings: &Settings,
    mode: Mode,
    label: &str,
    rect: Rect,
    tile: &Response,
    selected: bool,
) {
    let visuals = ui.visuals();
    let corner = CornerRadius::same(visuals.window_corner_radius.nw.min(12));
    let edge = if selected {
        Stroke::new(2.0, visuals.hyperlink_color)
    } else if tile.hovered() || tile.has_focus() {
        Stroke::new(1.0, visuals.weak_text_color())
    } else {
        visuals.widgets.noninteractive.bg_stroke
    };
    let painter = ui.painter();
    painter.rect(
        rect,
        corner,
        visuals.faint_bg_color,
        edge,
        StrokeKind::Inside,
    );
    let frame = Rect::from_min_max(rect.min + vec2(8.0, 8.0), rect.max - vec2(8.0, 30.0));
    let draw = |clip, appearance| {
        picture::wireframe(painter, frame, clip, &settings.colors(appearance));
    };
    match mode {
        Mode::Light => draw(frame, Appearance::Light),
        Mode::Dark => draw(frame, Appearance::Dark),
        Mode::System => {
            let (left, right) = frame.split_left_right_at_fraction(0.5);
            draw(left, Appearance::Light);
            draw(right, Appearance::Dark);
        }
    }
    let line = visuals.widgets.noninteractive.bg_stroke;
    painter.rect_stroke(frame, 0.0, line, StrokeKind::Inside);
    let color = if selected {
        visuals.text_color()
    } else {
        visuals.weak_text_color()
    };
    painter.text(
        pos2(rect.center().x, rect.bottom() - 15.0),
        egui::Align2::CENTER_CENTER,
        label,
        TextStyle::Button.resolve(ui.style()),
        color,
    );
}

/// A label and its explanation on the left, the control on the right.
fn row(ui: &mut Ui, label: &str, hint: &str, control: impl FnOnce(&mut Ui)) {
    ui.horizontal(|ui| {
        ui.vertical(|ui| {
            ui.spacing_mut().item_spacing.y = 2.0;
            ui.label(label);
            ui.label(RichText::new(hint).small().weak());
        });
        ui.with_layout(Layout::right_to_left(Align::Center), control);
    });
}

fn sliders(ui: &mut Ui, settings: &mut Settings) {
    let appearance = if ui.visuals().dark_mode {
        Appearance::Dark
    } else {
        Appearance::Light
    };
    for control in CONTROLS {
        row(ui, control.label, control.hint, |ui| {
            let value = ui.label(control.text(settings, appearance));
            // A steady column, so sliders line up whatever the number is.
            let used = value.rect.width();
            ui.add_space((48.0 - used).max(0.0));
            let slider = ui.add(
                Slider::from_get_set(control.range.clone(), |new| {
                    // egui also writes the value back when nobody moved it.
                    if let Some(new) = new
                        && new != control.get(settings, appearance)
                    {
                        control.set(settings, new);
                    }
                    control.get(settings, appearance)
                })
                .step_by(control.step)
                .trailing_fill(true)
                .show_value(false),
            );
            let now = control.get(settings, appearance);
            slider.widget_info(|| WidgetInfo::slider(ui.is_enabled(), now, control.label));
            if control.is_changed(settings) {
                let reset = ui
                    .small_button("Reset")
                    .on_hover_text("Go back to what the theme says");
                let label = format!("Reset {}", control.label.to_lowercase());
                reset.widget_info(|| WidgetInfo::labeled(Kind::Button, true, &label));
                if reset.clicked() {
                    control.reset(settings);
                }
            }
        });
        // More than a label keeps from its own hint, so the pairs stay apart.
        ui.add_space(8.0);
    }
}
