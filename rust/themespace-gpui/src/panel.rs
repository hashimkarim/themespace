use gpui_kit::{
    App, AppContext as _, ClipboardItem, Context, Div, Entity, EventEmitter, FontWeight, Hsla,
    InteractiveElement as _, IntoElement, ParentElement as _, Render, Role as Kind, SharedString,
    StatefulInteractiveElement as _, Styled as _, Subscription, Task, WeakEntity, Window,
    base::TestSupportExt as _,
    component::{
        ActiveTheme as _, Disableable as _, Selectable as _, Sizable as _,
        button::{Button, ButtonVariants as _},
        color_picker::{ColorPicker, ColorPickerEvent, ColorPickerState},
        h_flex,
        input::{Input, InputEvent, InputState},
        menu::{DropdownMenu as _, PopupMenuItem},
        slider::{Slider, SliderEvent, SliderState, SliderValue},
        spinner::Spinner,
        v_flex,
    },
    div,
    prelude::FluentBuilder as _,
    px, relative,
};
#[cfg(feature = "online")]
use themespace::online::{self, Found};
use themespace::{
    Appearance, CONTROLS, Color, Control, Draft, Mode, ROLES, Role, Settings, Tab, Theme,
    read_code, show_code,
};

use crate::{
    apply, hsla,
    picture::{self, CIRCLE, Circles},
    settings,
};

/// Cards shown before "Show more".
const PAGE: usize = 24;

/// Someone changed the appearance. It's already on screen; save
/// [`settings`](crate::settings).
pub struct Changed;

/// The appearance settings for an app: light or dark, the themes, a browser
/// and an editor for more, and the sliders.
pub struct AppearancePanel {
    /// System, light or dark.
    pub modes: bool,
    /// The themes.
    pub themes: bool,
    /// Making, adding, changing and removing themes.
    pub library: bool,
    /// The sliders for size, contrast, menus and roundness.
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
    controls: Vec<(Control, Entity<SliderState>)>,
    search: Entity<InputState>,
    entry: Entity<InputState>,
    name: Entity<InputState>,
    circles: Circles,
    /// A code being looked up.
    lookup: Option<Task<()>>,
    #[cfg(feature = "online")]
    explore: Explore,
    _subscriptions: Vec<Subscription>,
}

#[derive(Clone)]
enum Message {
    Done(SharedString),
    Problem(SharedString),
}

enum Page {
    Main,
    Browse { tab: Tab, shown: usize },
    Edit(Box<Editor>),
}

struct Editor {
    draft: Draft,
    appearance: Appearance,
    /// A picker and a typed code for each of [`ROLES`].
    colors: Vec<(Entity<ColorPickerState>, Entity<InputState>)>,
    _subscriptions: Vec<Subscription>,
}

#[cfg(feature = "online")]
#[derive(Default)]
struct Explore {
    /// The search the results are for.
    loaded: Option<String>,
    found: Vec<Found>,
    problem: Option<SharedString>,
    /// Dropping it drops the search.
    task: Option<Task<()>>,
}

impl EventEmitter<Changed> for AppearancePanel {}

impl AppearancePanel {
    /// Call [`apply`] before making one.
    pub fn new(window: &mut Window, cx: &mut Context<Self>) -> Self {
        let mut subscriptions = vec![cx.on_release(|this, cx| this.circles.clear(cx))];
        let shown = shown(cx);
        let controls = CONTROLS
            .into_iter()
            // gpui-kit has no app-wide spacing to set.
            .filter(|control| control.label != "Spacing")
            .map(|control| {
                let state = cx.new(|cx| {
                    SliderState::new()
                        .min(*control.range.start() as f32)
                        .max(*control.range.end() as f32)
                        .step(control.step as f32)
                        .default_value(control.get(settings(cx), shown) as f32)
                });
                let moved = control.clone();
                subscriptions.push(cx.subscribe(&state, move |this, _, event, cx| {
                    let SliderEvent::Change(SliderValue::Single(value)) = event else {
                        return;
                    };
                    let value = f64::from(*value);
                    this.change(cx, |s| moved.set(s, value));
                }));
                (control, state)
            })
            .collect();
        let mut input = |placeholder: &'static str| {
            cx.new(|cx| InputState::new(window, cx).placeholder(placeholder))
        };
        let search = input("Search names and authors");
        let entry = input("SHJLK, or a theme's JSON");
        let name = input("Name");
        subscriptions.push(cx.subscribe(&search, |this, _, event, cx| {
            if matches!(event, InputEvent::Change) {
                if let Page::Browse { shown, .. } = &mut this.page {
                    *shown = PAGE;
                }
                this.load_explore(true, cx);
                cx.notify();
            }
        }));
        subscriptions.push(cx.subscribe_in(
            &entry,
            window,
            |this, _, event, window, cx| match event {
                InputEvent::Change => {
                    this.message = None;
                    cx.notify();
                }
                InputEvent::PressEnter { .. } => this.add(window, cx),
                _ => {}
            },
        ));
        subscriptions.push(cx.subscribe(&name, |this, name, event, cx| {
            if let (Page::Edit(editor), InputEvent::Change) = (&mut this.page, event) {
                editor.draft.name = name.read(cx).value().to_string();
            }
        }));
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
            controls,
            search,
            entry,
            name,
            circles: Circles::default(),
            lookup: None,
            #[cfg(feature = "online")]
            explore: Explore::default(),
            _subscriptions: subscriptions,
        }
    }

    fn change(&mut self, cx: &mut Context<Self>, edit: impl FnOnce(&mut Settings)) {
        let mut next = settings(cx).clone();
        edit(&mut next);
        if next != *settings(cx) {
            apply(next, cx);
            cx.emit(Changed);
            cx.notify();
        }
    }

    /// Goes to another page. Whatever was said belonged to this one.
    fn open(&mut self, page: Page, cx: &mut Context<Self>) {
        self.page = page;
        self.message = None;
        self.circles.clear(cx);
        cx.notify();
    }

    fn open_browser(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        for input in [&self.search, &self.entry] {
            input.update(cx, |input, cx| input.set_value("", window, cx));
        }
        let (tab, shown) = (Tab::All, PAGE);
        self.open(Page::Browse { tab, shown }, cx);
    }

    fn open_editor(&mut self, draft: Draft, window: &mut Window, cx: &mut Context<Self>) {
        let shown = shown(cx);
        let appearance = match draft.theme().palette(shown) {
            Some(_) => shown,
            None => draft.theme().default_appearance(),
        };
        let mut subscriptions = Vec::new();
        let colors = ROLES
            .iter()
            .map(|role| {
                let color = draft.color(role, appearance).unwrap_or(Color::hex(0));
                let picker =
                    cx.new(|cx| ColorPickerState::new(window, cx).default_value(hsla(color)));
                let code =
                    cx.new(|cx| InputState::new(window, cx).default_value(color.to_string()));
                let field = code.clone();
                subscriptions.push(cx.subscribe_in(
                    &picker,
                    window,
                    move |this, _, event, window, cx| {
                        if let ColorPickerEvent::Change(Some(picked)) = event
                            && let Some(color) = this.recolor(role, solid(*picked), cx)
                        {
                            let text = color.to_string();
                            field.update(cx, |field, cx| field.set_value(text, window, cx));
                        }
                    },
                ));
                let swatch = picker.clone();
                subscriptions.push(cx.subscribe_in(
                    &code,
                    window,
                    move |this, code, event, window, cx| {
                        if let InputEvent::Change = event
                            && let Some(color) = code.read(cx).value().parse().ok()
                            && let Some(color) = this.recolor(role, color, cx)
                        {
                            swatch.update(cx, |s, cx| s.set_value(hsla(color), window, cx));
                        }
                    },
                ));
                (picker, code)
            })
            .collect();
        let name = draft.name.clone();
        self.name
            .update(cx, |input, cx| input.set_value(name, window, cx));
        let editor = Editor {
            draft,
            appearance,
            colors,
            _subscriptions: subscriptions,
        };
        self.open(Page::Edit(Box::new(editor)), cx);
    }

    /// Shows the light or the dark colours in the editor.
    fn edit_appearance(
        &mut self,
        appearance: Appearance,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let Page::Edit(editor) = &mut self.page else {
            return;
        };
        editor.appearance = appearance;
        for (role, (picker, code)) in ROLES.iter().zip(&editor.colors) {
            if let Some(color) = editor.draft.color(role, appearance) {
                picker.update(cx, |state, cx| state.set_value(hsla(color), window, cx));
                code.update(cx, |state, cx| {
                    state.set_value(color.to_string(), window, cx);
                });
            }
        }
        cx.notify();
    }

    /// Gives a role its colour. Nothing comes back when it already had it.
    fn recolor(&mut self, role: &Role, color: Color, cx: &mut Context<Self>) -> Option<Color> {
        let Page::Edit(editor) = &mut self.page else {
            return None;
        };
        if editor.draft.color(role, editor.appearance) == Some(color) {
            return None;
        }
        editor.draft.set_color(role, editor.appearance, color);
        cx.notify();
        Some(color)
    }

    fn save(&mut self, cx: &mut Context<Self>) {
        let Page::Edit(editor) = &self.page else {
            return;
        };
        let mut next = settings(cx).clone();
        match next.save(editor.draft.clone()) {
            Ok(id) => {
                let text = format!("Saved {}.", name_of(&next, &id));
                self.open(Page::Main, cx);
                self.change(cx, |s| *s = next);
                self.message = Some(Message::Done(text.into()));
            }
            Err(error) => self.message = Some(Message::Problem(error.to_string().into())),
        }
        cx.notify();
    }

    /// Adds what was typed: a code, or a theme's JSON.
    fn add(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let text = self.entry.read(cx).value();
        let text = text.trim();
        if text.is_empty() || self.lookup.is_some() {
            return;
        }
        if let Some(code) = read_code(text) {
            return match Theme::by_code(&code) {
                Some(theme) => self.added(theme.clone(), None, cx),
                None => self.look_up(code, window, cx),
            };
        }
        let problem = if text.starts_with('{') {
            match Theme::from_json(text) {
                Ok(theme) => return self.added(theme, None, cx),
                Err(error) => error.to_string(),
            }
        } else {
            "That isn't a theme code or a theme's JSON. Codes are 5 or 8 letters without vowels, like SHJLK or KQMX-HTZR."
                .to_owned()
        };
        self.message = Some(Message::Problem(problem.into()));
        cx.notify();
    }

    /// Uses a theme someone asked for by code or file, and shows it.
    fn added(&mut self, theme: Theme, code: Option<String>, cx: &mut Context<Self>) {
        let mut text = String::new();
        self.change(cx, |s| {
            let id = s.add(theme, code);
            text = format!("Now using {}.", name_of(s, &id));
        });
        if matches!(self.page, Page::Browse { .. }) {
            self.open(Page::Main, cx);
        }
        self.message = Some(Message::Done(text.into()));
        cx.notify();
    }

    #[cfg(feature = "online")]
    fn look_up(&mut self, code: String, _: &mut Window, cx: &mut Context<Self>) {
        if !self.online {
            return self.unknown(&code, cx);
        }
        let server = self.server.clone();
        let asked = cx
            .background_executor()
            .spawn(async move { online::by_code(&server, &code) });
        self.message = None;
        self.lookup = Some(cx.spawn(async move |this, cx| {
            let answer = asked.await;
            // The panel may be gone by now.
            let _ = this.update(cx, |this, cx| {
                this.lookup = None;
                match answer {
                    Ok(found) => this.added(found.theme, Some(found.code), cx),
                    Err(error) => {
                        this.message = Some(Message::Problem(error.to_string().into()));
                        cx.notify();
                    }
                }
            });
        }));
        cx.notify();
    }
    #[cfg(not(feature = "online"))]
    fn look_up(&mut self, code: String, _: &mut Window, cx: &mut Context<Self>) {
        self.unknown(&code, cx);
    }

    fn unknown(&mut self, code: &str, cx: &mut Context<Self>) {
        let text = format!("This app has no theme with the code {}.", show_code(code));
        self.message = Some(Message::Problem(text.into()));
        cx.notify();
    }

    #[cfg(not(feature = "online"))]
    fn load_explore(&mut self, _: bool, _: &mut Context<Self>) {}
    /// Fetches what Explore shows for the search, after typing rests.
    #[cfg(feature = "online")]
    fn load_explore(&mut self, typing: bool, cx: &mut Context<Self>) {
        let on_tab = matches!(
            self.page,
            Page::Browse {
                tab: Tab::Explore,
                ..
            }
        );
        let query = self.search.read(cx).value().trim().to_owned();
        if !on_tab || self.explore.loaded.as_ref() == Some(&query) {
            return;
        }
        let server = self.server.clone();
        self.explore.problem = None;
        self.explore.task = Some(cx.spawn(async move |this, cx| {
            if typing {
                let rest = std::time::Duration::from_millis(350);
                cx.background_executor().timer(rest).await;
            }
            let asked = query.clone();
            let answer = cx
                .background_executor()
                .spawn(async move { online::explore(&server, &asked) })
                .await;
            let _ = this.update(cx, |this, cx| {
                match answer {
                    Ok(found) => {
                        this.explore.found = found;
                        this.explore.loaded = Some(query);
                    }
                    Err(error) => {
                        this.explore.found.clear();
                        this.explore.loaded = None;
                        this.explore.problem = Some(error.to_string().into());
                    }
                }
                this.explore.task = None;
                cx.notify();
            });
        }));
        cx.notify();
    }

    fn is_online(&self) -> bool {
        #[cfg(feature = "online")]
        return self.online;
        #[cfg(not(feature = "online"))]
        false
    }

    /// The themes a tab shows, with the codes of ones that aren't here yet.
    fn list(&self, tab: Tab, cx: &App) -> Vec<(Theme, Option<String>)> {
        #[cfg(feature = "online")]
        if tab == Tab::Explore {
            let found = self.explore.found.iter();
            return found
                .map(|f| (f.theme.clone(), Some(f.code.clone())))
                .collect();
        }
        let query = self.search.read(cx).value();
        let found = settings(cx).search(tab, &query);
        found.into_iter().map(|t| (t.clone(), None)).collect()
    }

    /// Uses a card's theme, for one appearance or every one it has.
    fn choose(
        &mut self,
        theme: &Theme,
        code: &Option<String>,
        only: Option<Appearance>,
        cx: &mut Context<Self>,
    ) {
        self.message = None;
        self.change(cx, |s| {
            let id = match code {
                Some(code) => s.insert(theme.clone(), Some(code.clone())),
                None => theme.id.clone(),
            };
            match only {
                Some(appearance) => s.choose_for(&id, appearance),
                None => s.choose(&id),
            }
        });
        cx.notify();
    }

    fn cards(
        &mut self,
        list: &[(Theme, Option<String>)],
        browsing: bool,
        cx: &mut Context<Self>,
    ) -> impl IntoElement + use<> {
        let cards: Vec<_> = list
            .iter()
            .map(|(theme, code)| self.card(theme, code.clone(), browsing, cx))
            .collect();
        div().grid().grid_cols(3).gap_2().children(cards)
    }

    fn card(
        &mut self,
        theme: &Theme,
        code: Option<String>,
        browsing: bool,
        cx: &mut Context<Self>,
    ) -> impl IntoElement + use<> {
        let id = |part: &str| SharedString::from(format!("theme-{}{part}", theme.id));
        let used = |appearance, cx: &App| settings(cx).uses(&theme.id, appearance);
        let both = used(Appearance::Light, cx) && used(Appearance::Dark, cx);
        let circles: Vec<_> = [Appearance::Light, Appearance::Dark]
            .into_iter()
            .filter_map(|appearance| {
                let image = self.circles.get(theme, appearance)?;
                let word = word(appearance);
                let selected = used(appearance, cx);
                let (theme, code) = (theme.clone(), code.clone());
                let hovered = cx.theme().muted_foreground;
                Some(
                    div()
                        .id(id(&format!("-{word}")))
                        .role(Kind::Button)
                        .aria_label(format!("Use {} for {word}", theme.name))
                        .aria_selected(selected)
                        .tab_index(0)
                        .relative()
                        .flex()
                        .items_center()
                        .justify_center()
                        .size(px(CIRCLE + 12.))
                        .rounded_full()
                        .border_2()
                        .border_color(gpui_kit::transparent_black())
                        .when(!selected, |d| d.hover(|d| d.border_color(hovered)))
                        .focus_visible(|d| d.border_color(hovered))
                        .cursor_pointer()
                        .child(picture::circle_image(image))
                        .when(selected, |d| {
                            // Its own border would be drawn over the badge.
                            d.child(picture::ring(cx))
                                .child(picture::badge(appearance, cx))
                        })
                        .on_click(cx.listener(move |this, _, _, cx| {
                            // The card under it would use both.
                            cx.stop_propagation();
                            this.choose(&theme, &code, Some(appearance), cx);
                        }))
                        .test_support(),
                )
            })
            .collect();
        let menu = self.library && code.is_none();
        let name = v_flex()
            .flex_1()
            .min_w_0()
            .child(
                div()
                    .text_sm()
                    .font_weight(FontWeight::MEDIUM)
                    .truncate()
                    .child(theme.name.clone()),
            )
            .when(browsing, |d| {
                d.child(
                    div()
                        .text_xs()
                        .text_color(cx.theme().muted_foreground)
                        .truncate()
                        .child(format!("By {}", theme.author)),
                )
            });
        let focus = cx.theme().ring;
        let card = v_flex()
            .id(id(""))
            .role(Kind::Button)
            .aria_label(theme.name.clone())
            .aria_selected(both)
            .tab_index(0)
            .min_w_0()
            .pt_3()
            .pb_2()
            .px_3()
            .gap_2()
            .rounded(cx.theme().radius_lg)
            .border_1()
            .border_color(cx.theme().border)
            .bg(cx.theme().secondary.opacity(0.4))
            .hover(|d| d.bg(cx.theme().secondary))
            .focus_visible(|d| d.border_color(focus))
            .cursor_pointer()
            .child(h_flex().justify_center().gap_2().children(circles))
            .child(
                h_flex()
                    .min_h(px(28.))
                    .gap_1()
                    .child(name)
                    .when(menu, |d| d.child(self.menu(theme, cx))),
            );
        let theme = theme.clone();
        card.on_click(cx.listener(move |this, _, _, cx| this.choose(&theme, &code, None, cx)))
            .test_support()
    }

    fn menu(&self, theme: &Theme, cx: &mut Context<Self>) -> impl IntoElement + use<> {
        let panel = cx.weak_entity();
        let own = settings(cx).added().iter().any(|a| a.theme.id == theme.id);
        let code = settings(cx).code(&theme.id).map(show_code);
        let shown = theme.clone();
        let menu = Button::new(SharedString::from(format!("theme-{}-menu", theme.id)))
            .icon(picture::dots())
            .accessibility_label(format!("More for {}", theme.name))
            .ghost()
            .xsmall()
            .dropdown_menu(move |menu, _, _| {
                let item = |label: SharedString, act: Act| {
                    let (panel, theme) = (panel.clone(), shown.clone());
                    PopupMenuItem::new(label).on_click(move |_, window, cx| {
                        act(&panel, &theme, window, cx);
                    })
                };
                menu.when(own, |m| m.item(item("Edit".into(), edit)))
                    .item(item("Make a copy".into(), copy))
                    .when_some(code.clone(), |m, code| {
                        m.item(item(format!("Copy code {code}").into(), copy_code))
                    })
                    .item(item("Copy as JSON".into(), copy_json))
                    .when(own, |m| m.item(item("Remove".into(), remove)))
            });
        // Opening the menu isn't choosing the theme.
        div()
            .id(SharedString::from(format!("theme-{}-more", theme.id)))
            .on_click(|_, _, cx| cx.stop_propagation())
            .child(menu)
    }

    fn say(&self, cx: &App) -> Option<impl IntoElement + use<>> {
        let (text, color) = match self.message.clone()? {
            Message::Done(text) => (text, cx.theme().foreground),
            Message::Problem(text) => (text, cx.theme().danger),
        };
        Some(
            div()
                .id("themespace-message")
                .role(Kind::Status)
                .aria_label(text.clone())
                .text_sm()
                .text_color(color)
                .child(text)
                .test_support(),
        )
    }

    fn main(&mut self, window: &mut Window, cx: &mut Context<Self>) -> Div {
        let mut page = v_flex().gap_5();
        if self.modes {
            page = page.child(
                v_flex()
                    .gap_2()
                    .child(heading("Appearance"))
                    .child(self.mode_tiles(cx)),
            );
        }
        if self.themes {
            let list: Vec<_> = settings(cx)
                .main_list()
                .into_iter()
                .map(|t| (t.clone(), None))
                .collect();
            let buttons = h_flex()
                .gap_2()
                .child(
                    Button::new("themespace-create")
                        .label("Create theme")
                        .outline()
                        .small()
                        .on_click(cx.listener(|this, _, window, cx| {
                            let draft = settings(cx).create();
                            this.open_editor(draft, window, cx);
                        })),
                )
                .child(
                    Button::new("themespace-browse")
                        .label("Add theme")
                        .outline()
                        .small()
                        .on_click(cx.listener(|this, _, window, cx| {
                            this.open_browser(window, cx);
                        })),
                );
            page = page.child(
                v_flex()
                    .gap_2()
                    .child(
                        h_flex()
                            .justify_between()
                            .child(heading("Theme"))
                            .when(self.library, |d| d.child(buttons)),
                    )
                    .children(self.say(cx))
                    .child(self.cards(&list, false, cx)),
            );
        }
        if self.sliders {
            page = page.child(
                v_flex()
                    .gap_3()
                    .child(heading("Interface"))
                    .children(self.slider_rows(window, cx)),
            );
        }
        page
    }

    /// System, light and dark, each a picture of the themes chosen for it.
    fn mode_tiles(&self, cx: &mut Context<Self>) -> impl IntoElement + use<> {
        let now = settings(cx);
        let mode = now.mode;
        let [light, dark] = [Appearance::Light, Appearance::Dark].map(|a| now.colors(a));
        const WIDTH: f32 = 208.;
        const HEIGHT: f32 = 124.;
        let half = |colors, right: bool| {
            let picture = picture::wireframe(colors, WIDTH, HEIGHT);
            div()
                .flex_none()
                .w(px(WIDTH / 2.))
                .h(px(HEIGHT))
                .overflow_hidden()
                .child(picture.when(right, |p| p.ml(px(-WIDTH / 2.))))
        };
        let tiles = [
            (Mode::System, "System", "themespace-system"),
            (Mode::Light, "Light", "themespace-light"),
            (Mode::Dark, "Dark", "themespace-dark"),
        ]
        .map(|(value, label, id)| {
            let selected = mode == value;
            let picture = match value {
                Mode::System => h_flex().child(half(&light, false)).child(half(&dark, true)),
                Mode::Light => picture::wireframe(&light, WIDTH, HEIGHT),
                Mode::Dark => picture::wireframe(&dark, WIDTH, HEIGHT),
            };
            let (edge, focus) = (cx.theme().border, cx.theme().ring);
            v_flex()
                .id(id)
                .role(Kind::RadioButton)
                .aria_label(label)
                .aria_selected(selected)
                .tab_index(0)
                .items_center()
                .gap_1p5()
                .p_2()
                .rounded(cx.theme().radius_lg)
                .border_2()
                .border_color(if selected { focus } else { edge })
                .bg(cx.theme().secondary.opacity(0.4))
                .hover(|d| d.bg(cx.theme().secondary))
                .focus_visible(|d| d.border_color(focus))
                .cursor_pointer()
                .child(
                    div()
                        .border_1()
                        .border_color(edge)
                        .rounded(px(4.))
                        .overflow_hidden()
                        .child(picture),
                )
                .child(
                    div()
                        .text_sm()
                        .when(!selected, |d| d.text_color(cx.theme().muted_foreground))
                        .child(label),
                )
                .on_click(cx.listener(move |this, _, _, cx| this.change(cx, |s| s.mode = value)))
                .test_support()
        });
        div().grid().grid_cols(3).gap_2().children(tiles)
    }

    fn slider_rows(&self, window: &mut Window, cx: &mut Context<Self>) -> Vec<Div> {
        let shown = shown(cx);
        let mut rows = Vec::new();
        for (control, state) in &self.controls {
            // The theme moves the sliders too, not only the pointer.
            let value = control.get(settings(cx), shown) as f32;
            if state.read(cx).value() != SliderValue::Single(value) {
                state.update(cx, |state, cx| state.set_value(value, window, cx));
            }
            let reset = control.is_changed(settings(cx)).then(|| {
                let control = control.clone();
                let label = format!("Reset {}", control.label.to_lowercase());
                Button::new(SharedString::from(label.clone()))
                    .label("Reset")
                    .accessibility_label(label)
                    .ghost()
                    .xsmall()
                    .on_click(
                        cx.listener(move |this, _, _, cx| this.change(cx, |s| control.reset(s))),
                    )
            });
            let controls = h_flex()
                .gap_3()
                .children(reset)
                .child(
                    Slider::new(state)
                        .accessibility_label(control.label)
                        .w(px(140.)),
                )
                .child(
                    div()
                        .w(px(48.))
                        .text_sm()
                        .text_right()
                        .child(control.text(settings(cx), shown)),
                );
            rows.push(row(control.label, control.hint, controls, cx));
        }
        rows
    }

    fn browse(&mut self, tab: Tab, shown: usize, cx: &mut Context<Self>) -> Div {
        let empty = self.entry.read(cx).value().trim().is_empty();
        let waiting = self.lookup.is_some();
        let tabs = Tab::EVERY
            .into_iter()
            .filter(|tab| *tab != Tab::Explore || self.is_online())
            .map(|other| {
                Button::new(SharedString::from(
                    format!("themespace-{other:?}").to_lowercase(),
                ))
                .label(other.label())
                .ghost()
                .small()
                .selected(tab == other)
                .on_click(cx.listener(move |this, _, _, cx| {
                    this.page = Page::Browse {
                        tab: other,
                        shown: PAGE,
                    };
                    this.message = None;
                    this.load_explore(false, cx);
                    cx.notify();
                }))
            })
            .collect::<Vec<_>>();
        let list = self.list(tab, cx);
        let left = list.len().saturating_sub(shown);
        let cards = self.cards(&list[..shown.min(list.len())], true, cx);
        v_flex()
            .gap_3()
            .child(
                h_flex()
                    .gap_3()
                    .child(
                        Button::new("themespace-back")
                            .label("Back")
                            .outline()
                            .small()
                            .on_click(cx.listener(|this, _, _, cx| this.open(Page::Main, cx))),
                    )
                    .child(heading("Add a theme")),
            )
            .child(
                h_flex()
                    .gap_2()
                    .child(div().text_sm().child("Code"))
                    .child(
                        Input::new(&self.entry)
                            .aria_label("Code")
                            .small()
                            .disabled(waiting)
                            .w(px(230.)),
                    )
                    .child(
                        Button::new("themespace-add")
                            .label("Add")
                            .outline()
                            .small()
                            .disabled(empty || waiting)
                            .on_click(cx.listener(|this, _, window, cx| this.add(window, cx))),
                    )
                    .when(waiting, |d| {
                        d.child(Spinner::new().icon(picture::loader()).small())
                            .child(div().text_sm().child("Looking it up…"))
                    }),
            )
            .children(self.say(cx))
            .child(
                h_flex()
                    .justify_between()
                    .child(h_flex().gap_1().children(tabs))
                    .child(
                        Input::new(&self.search)
                            .aria_label("Search themes")
                            .small()
                            .w(px(230.)),
                    ),
            )
            .when(list.is_empty(), |d| d.child(self.nothing(tab, cx)))
            .when(!list.is_empty(), |d| d.child(cards))
            .when(left > 0, |d| {
                d.child(
                    h_flex().child(
                        Button::new("themespace-more")
                            .label(format!("Show more ({left} left)"))
                            .outline()
                            .small()
                            .on_click(cx.listener(|this, _, _, cx| {
                                if let Page::Browse { shown, .. } = &mut this.page {
                                    *shown += PAGE * 2;
                                }
                                cx.notify();
                            })),
                    ),
                )
            })
    }

    /// Why there are no cards.
    fn nothing(&self, tab: Tab, cx: &mut Context<Self>) -> Div {
        let space = v_flex().items_center().gap_2().py_8().text_sm();
        #[cfg(feature = "online")]
        if tab == Tab::Explore {
            if let Some(problem) = self.explore.problem.clone() {
                let text = div()
                    .id("themespace-problem")
                    .role(Kind::Status)
                    .aria_label(problem.clone())
                    .child(problem)
                    .test_support();
                return space.child(text).child(
                    Button::new("themespace-retry")
                        .label("Try again")
                        .outline()
                        .small()
                        .on_click(cx.listener(|this, _, _, cx| this.load_explore(false, cx))),
                );
            }
            if self.explore.task.is_some() {
                return space
                    .child(Spinner::new().icon(picture::loader()))
                    .child("Loading themes from ThemeSpace…");
            }
        }
        let (title, hint) = match tab {
            _ if !self.search.read(cx).value().trim().is_empty() => {
                ("No themes found", "Try another name or author.")
            }
            Tab::Mine => (
                "No themes of your own yet",
                "Add one with its code, or go back and create one.",
            ),
            _ => (
                "Nothing published yet",
                "Publish the first on themespace.app.",
            ),
        };
        space
            .child(heading(title))
            .child(div().text_color(cx.theme().muted_foreground).child(hint))
    }

    fn edit(&self, editor: &Editor, cx: &mut Context<Self>) -> Div {
        let title = if editor.draft.is_edit() {
            "Edit theme"
        } else {
            "Create a theme"
        };
        let halves = [
            (Appearance::Light, "Light", "themespace-edit-light"),
            (Appearance::Dark, "Dark", "themespace-edit-dark"),
        ]
        .into_iter()
        // A theme with one half has nothing to switch to.
        .filter(|_| {
            let theme = editor.draft.theme();
            theme.palette(Appearance::Light).is_some() && theme.palette(Appearance::Dark).is_some()
        })
        .map(|(appearance, label, id)| {
            Button::new(id)
                .label(label)
                .ghost()
                .small()
                .selected(editor.appearance == appearance)
                .on_click(cx.listener(move |this, _, window, cx| {
                    this.edit_appearance(appearance, window, cx);
                }))
        })
        .collect::<Vec<_>>();
        let rows = ROLES
            .iter()
            .zip(&editor.colors)
            .map(|(role, (picker, code))| {
                h_flex()
                    .gap_2()
                    .child(div().flex_1().text_sm().child(role.label))
                    .child(
                        Input::new(code)
                            .aria_label(format!("{} code", role.label))
                            .small()
                            .w(px(96.)),
                    )
                    .child(
                        // A background's own colour would blend into the page.
                        div()
                            .border_1()
                            .border_color(cx.theme().muted_foreground)
                            .rounded(cx.theme().radius + px(1.))
                            .child(
                                ColorPicker::new(picker)
                                    .accessibility_label(format!("{} colour", role.label))
                                    .small(),
                            ),
                    )
            });
        let colors = editor.draft.theme().colors(editor.appearance);
        v_flex()
            .gap_3()
            .child(
                h_flex().justify_between().child(heading(title)).child(
                    h_flex()
                        .gap_2()
                        .child(
                            Button::new("themespace-cancel")
                                .label("Cancel")
                                .outline()
                                .small()
                                .on_click(cx.listener(|this, _, _, cx| this.open(Page::Main, cx))),
                        )
                        .child(
                            Button::new("themespace-save")
                                .label("Save theme")
                                .primary()
                                .small()
                                .on_click(cx.listener(|this, _, _, cx| this.save(cx))),
                        ),
                ),
            )
            .children(self.say(cx))
            .child(
                h_flex()
                    .gap_2()
                    .child(div().text_sm().child("Name"))
                    .child(
                        Input::new(&self.name)
                            .aria_label("Name")
                            .small()
                            .w(px(260.)),
                    )
                    .child(div().flex_1())
                    .children(halves),
            )
            .child(
                h_flex()
                    .flex_wrap()
                    .items_start()
                    .gap_5()
                    .children(colors.map(|colors| {
                        div()
                            .border_1()
                            .border_color(cx.theme().border)
                            .child(picture::wireframe(&colors, 440., 270.))
                    }))
                    .child(v_flex().flex_1().min_w(px(220.)).gap_1().children(rows)),
            )
    }
}

impl Render for AppearancePanel {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        // Taken out while it's drawn, because drawing needs the panel too.
        let page = std::mem::replace(&mut self.page, Page::Main);
        let drawn = match &page {
            Page::Main => self.main(window, cx),
            Page::Browse { tab, shown } => self.browse(*tab, *shown, cx),
            Page::Edit(editor) => self.edit(editor, cx),
        };
        self.page = page;
        drawn.w(relative(1.)).text_color(cx.theme().foreground)
    }
}

/// Something a card's menu does.
type Act = fn(&WeakEntity<AppearancePanel>, &Theme, &mut Window, &mut App);

fn edit(panel: &WeakEntity<AppearancePanel>, theme: &Theme, window: &mut Window, cx: &mut App) {
    if let Some(draft) = settings(cx).edit(&theme.id) {
        let _ = panel.update(cx, |this, cx| this.open_editor(draft, window, cx));
    }
}

fn copy(panel: &WeakEntity<AppearancePanel>, theme: &Theme, window: &mut Window, cx: &mut App) {
    if let Some(draft) = settings(cx).copy(&theme.id) {
        let _ = panel.update(cx, |this, cx| this.open_editor(draft, window, cx));
    }
}

fn copy_code(panel: &WeakEntity<AppearancePanel>, theme: &Theme, _: &mut Window, cx: &mut App) {
    if let Some(code) = settings(cx).code(&theme.id).map(show_code) {
        let text = format!("Copied {code}, the code for {}.", theme.name);
        cx.write_to_clipboard(ClipboardItem::new_string(code));
        tell(panel, text, cx);
    }
}

fn copy_json(panel: &WeakEntity<AppearancePanel>, theme: &Theme, _: &mut Window, cx: &mut App) {
    cx.write_to_clipboard(ClipboardItem::new_string(theme.to_json()));
    tell(panel, format!("Copied {} as JSON.", theme.name), cx);
}

fn remove(panel: &WeakEntity<AppearancePanel>, theme: &Theme, _: &mut Window, cx: &mut App) {
    let _ = panel.update(cx, |this, cx| this.change(cx, |s| s.remove(&theme.id)));
    tell(panel, format!("Removed {}.", theme.name), cx);
}

fn tell(panel: &WeakEntity<AppearancePanel>, text: String, cx: &mut App) {
    let _ = panel.update(cx, |this, cx| {
        this.message = Some(Message::Done(text.into()));
        cx.notify();
    });
}

fn name_of<'a>(settings: &'a Settings, id: &str) -> &'a str {
    settings.find(id).map_or("", |t| &t.name)
}

fn word(appearance: Appearance) -> &'static str {
    match appearance {
        Appearance::Light => "light",
        Appearance::Dark => "dark",
    }
}

/// The appearance on screen.
fn shown(cx: &App) -> Appearance {
    if cx.theme().is_dark() {
        Appearance::Dark
    } else {
        Appearance::Light
    }
}

/// Themes hold no transparency, so a picked one is left out.
fn solid(color: Hsla) -> Color {
    let c = color.to_rgb();
    let channel = |v: f32| (v * 255.0).round() as u8;
    Color {
        r: channel(c.r),
        g: channel(c.g),
        b: channel(c.b),
    }
}

fn heading(text: &'static str) -> Div {
    div().text_sm().font_weight(FontWeight::MEDIUM).child(text)
}

/// A label and its explanation on the left, the control on the right.
fn row(label: &'static str, hint: &'static str, control: impl IntoElement, cx: &App) -> Div {
    h_flex()
        .gap_3()
        .justify_between()
        .child(
            v_flex().child(div().text_sm().child(label)).child(
                div()
                    .text_xs()
                    .text_color(cx.theme().muted_foreground)
                    .child(hint),
            ),
        )
        .child(control)
}
