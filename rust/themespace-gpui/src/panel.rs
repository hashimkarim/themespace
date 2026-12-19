use gpui_kit::{
    AppContext as _, ClipboardItem, Context, Entity, EventEmitter, FontWeight, Hsla, IntoElement,
    ParentElement as _, Render, SharedString, Styled as _, Subscription, Window,
    component::{
        ActiveTheme as _, Disableable as _, Selectable as _, Sizable as _,
        button::{Button, ButtonVariants as _},
        h_flex,
        input::{InputEvent, Textarea, TextareaState},
        link::Link,
        separator::Separator,
        slider::{Slider, SliderEvent, SliderState, SliderValue},
        v_flex,
    },
    div,
    prelude::FluentBuilder as _,
    px,
};
use themespace::{CONTROLS, Control, Mode, Settings, Theme};

use crate::{apply, hsla, settings};

/// Someone changed the appearance. It's already on screen; save
/// [`settings`](crate::settings).
pub struct Changed;

/// The appearance settings for an app: light or dark, the theme, its sizes and
/// contrast, and import and export.
pub struct AppearancePanel {
    /// System, light or dark.
    pub modes: bool,
    /// The list of themes.
    pub themes: bool,
    /// The sliders for size, contrast, menus and roundness.
    pub sliders: bool,
    /// Adding a theme from ThemeSpace and copying the one in use.
    pub files: bool,
    controls: Vec<(Control, Entity<SliderState>)>,
    import: Entity<TextareaState>,
    message: Option<(bool, SharedString)>,
    _subscriptions: Vec<Subscription>,
}

impl EventEmitter<Changed> for AppearancePanel {}

impl AppearancePanel {
    /// Call [`apply`] before making one.
    pub fn new(window: &mut Window, cx: &mut Context<Self>) -> Self {
        let mut subscriptions = Vec::new();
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
                        .default_value(control.get(&settings(cx).theme.style) as f32)
                });
                let moved = control.clone();
                subscriptions.push(cx.subscribe(&state, move |this, _, event, cx| {
                    let SliderEvent::Change(SliderValue::Single(value)) = event else {
                        return;
                    };
                    let value = f64::from(*value);
                    this.change(cx, |s| moved.set(&mut s.theme.style, value));
                }));
                (control, state)
            })
            .collect();
        let import = cx.new(|cx| {
            TextareaState::new(window, cx).placeholder("Paste a theme's JSON from ThemeSpace")
        });
        subscriptions.push(cx.subscribe(&import, |this, _, event, cx| {
            if matches!(event, InputEvent::Change) {
                this.message = None;
                cx.notify();
            }
        }));
        Self {
            modes: true,
            themes: true,
            sliders: true,
            files: true,
            controls,
            import,
            message: None,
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

    fn add(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let text = self.import.read(cx).value();
        let mut next = settings(cx).clone();
        self.message = Some(match next.import(&text) {
            Ok(()) => {
                let name = next.theme.name.clone();
                self.change(cx, |s| *s = next);
                self.import
                    .update(cx, |input, cx| input.set_value("", window, cx));
                (true, format!("Added {name}.").into())
            }
            Err(error) => (false, error.to_string().into()),
        });
        cx.notify();
    }

    fn themes(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let now = settings(cx);
        let dark = cx.theme().is_dark();
        // Any theme in use is in the list, even one an app set by itself.
        let mut list: Vec<Theme> = now.themes().cloned().collect();
        if !list.iter().any(|t| t.id == now.theme.id) {
            list.push(now.theme.clone());
        }
        let chosen = now.theme.id.clone();
        h_flex().flex_wrap().gap_2().children(
            list.into_iter()
                .map(|theme| {
                    let selected = theme.id == chosen;
                    let id = theme.id.clone();
                    v_flex()
                        .w(px(132.))
                        .gap_1()
                        .child(
                            Button::new(SharedString::from(format!("theme-{}", theme.id)))
                                .ghost()
                                .accessibility_label(theme.name.clone())
                                .selected(selected)
                                .w(px(132.))
                                .h(px(68.))
                                .p_0()
                                .child(picture(&theme, dark, selected, cx))
                                .on_click(cx.listener(move |this, _, _, cx| {
                                    this.change(cx, |s| {
                                        if s.theme.id != id {
                                            s.choose(&id);
                                        }
                                    });
                                })),
                        )
                        .child(
                            div()
                                .text_xs()
                                .truncate()
                                .when(!selected, |d| d.text_color(cx.theme().muted_foreground))
                                .child(theme.name),
                        )
                })
                .collect::<Vec<_>>(),
        )
    }

    fn sliders(&self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let style = settings(cx).theme.style;
        let mut rows = Vec::new();
        for (control, state) in &self.controls {
            // The theme moves the sliders too, not only the pointer.
            let value = control.get(&style) as f32;
            if state.read(cx).value() != SliderValue::Single(value) {
                state.update(cx, |state, cx| state.set_value(value, window, cx));
            }
            rows.push(row(
                control.label,
                control.hint,
                h_flex()
                    .gap_3()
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
                            .child(control.text(&style)),
                    ),
                cx,
            ));
        }
        v_flex().gap_3().children(rows).child(
            h_flex().child(
                Button::new("themespace-reset")
                    .label("Reset this theme")
                    .small()
                    .disabled(!settings(cx).is_changed())
                    .on_click(cx.listener(|this, _, _, cx| {
                        this.change(cx, |s| {
                            let id = s.theme.id.clone();
                            s.choose(&id);
                        });
                    })),
            ),
        )
    }

    fn files(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let now = settings(cx);
        let imported = now.imported.iter().any(|t| t.id == now.theme.id);
        let empty = self.import.read(cx).value().trim().is_empty();
        v_flex()
            .gap_2()
            .child(
                h_flex()
                    .gap_2()
                    .child(heading("Your themes"))
                    .child(div().flex_1())
                    .child(
                        Link::new("themespace-open")
                            .href("https://themespace.app")
                            .text_sm()
                            .child("Open ThemeSpace"),
                    )
                    .when(imported, |row| {
                        row.child(
                            Button::new("themespace-remove")
                                .label("Remove this theme")
                                .small()
                                .on_click(cx.listener(|this, _, _, cx| {
                                    let theme = settings(cx).theme.clone();
                                    this.message =
                                        Some((true, format!("Removed {}.", theme.name).into()));
                                    this.change(cx, |s| s.remove(&theme.id));
                                })),
                        )
                    })
                    .child(
                        Button::new("themespace-copy")
                            .label("Copy this theme")
                            .small()
                            .on_click(cx.listener(|this, _, _, cx| {
                                let theme = settings(cx).theme.clone();
                                cx.write_to_clipboard(ClipboardItem::new_string(theme.to_json()));
                                this.message =
                                    Some((true, format!("Copied {}.", theme.name).into()));
                                cx.notify();
                            })),
                    ),
            )
            .child(
                Textarea::new(&self.import)
                    .aria_label("Theme JSON")
                    .h(px(84.)),
            )
            .child(
                h_flex()
                    .gap_2()
                    .child(
                        Button::new("themespace-add")
                            .label("Add theme")
                            .small()
                            .disabled(empty)
                            .on_click(cx.listener(|this, _, window, cx| this.add(window, cx))),
                    )
                    .children(self.message.clone().map(|(ok, text)| {
                        div()
                            .text_sm()
                            .when(!ok, |d| d.text_color(cx.theme().danger))
                            .child(text)
                    })),
            )
    }
}

impl Render for AppearancePanel {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let mode = settings(cx).mode;
        let mut parts = Vec::new();
        if self.modes {
            let buttons = [
                (Mode::System, "System", "themespace-system"),
                (Mode::Light, "Light", "themespace-light"),
                (Mode::Dark, "Dark", "themespace-dark"),
            ]
            .map(|(value, label, id)| {
                Button::new(id)
                    .label(label)
                    .small()
                    .ghost()
                    .selected(mode == value)
                    .on_click(
                        cx.listener(move |this, _, _, cx| this.change(cx, |s| s.mode = value)),
                    )
            });
            parts.push(
                row(
                    "Appearance",
                    "Follow your computer, or pick one",
                    h_flex().gap_1().children(buttons),
                    cx,
                )
                .into_any_element(),
            );
        }
        if self.themes {
            parts.push(
                v_flex()
                    .gap_2()
                    .child(heading("Theme"))
                    .child(self.themes(cx))
                    .into_any_element(),
            );
        }
        if self.sliders {
            parts.push(self.sliders(window, cx).into_any_element());
        }
        if self.files {
            parts.push(self.files(cx).into_any_element());
        }
        let mut panel = v_flex().w_full().gap_4().text_color(cx.theme().foreground);
        for (i, part) in parts.into_iter().enumerate() {
            panel = panel
                .when(i > 0, |p| p.child(Separator::horizontal()))
                .child(part);
        }
        panel
    }
}

fn heading(text: &'static str) -> gpui_kit::Div {
    div().text_sm().font_weight(FontWeight::MEDIUM).child(text)
}

/// A label and its explanation on the left, the control on the right.
fn row(
    label: &'static str,
    hint: &'static str,
    control: impl IntoElement,
    cx: &gpui_kit::App,
) -> gpui_kit::Div {
    h_flex()
        .gap_3()
        .justify_between()
        .child(
            v_flex().child(heading(label)).child(
                div()
                    .text_xs()
                    .text_color(cx.theme().muted_foreground)
                    .child(hint),
            ),
        )
        .child(control)
}

/// A small picture of an app wearing the theme.
fn picture(theme: &Theme, dark: bool, selected: bool, cx: &gpui_kit::App) -> impl IntoElement {
    let c = Settings {
        theme: theme.clone(),
        ..Settings::default()
    }
    .colors(dark);
    let radius = px(theme.style.radius.min(10.) as f32);
    let bar = |width: f32, color: Hsla| div().w(px(width)).h(px(5.)).rounded(px(2.5)).bg(color);
    let edge = if selected {
        cx.theme().ring
    } else {
        cx.theme().border
    };
    h_flex()
        .size_full()
        .items_stretch()
        .overflow_hidden()
        .rounded(radius)
        .bg(hsla(c.background))
        .border_color(edge)
        .map(|d| if selected { d.border_2() } else { d.border_1() })
        .child(
            v_flex()
                .w(px(34.))
                .p(px(8.))
                .gap(px(7.))
                .rounded_l(radius)
                .bg(hsla(c.surface))
                .child(bar(18., hsla(c.accent)))
                .child(bar(14., hsla(c.muted)))
                .child(bar(18., hsla(c.muted))),
        )
        .child(
            v_flex()
                .p(px(10.))
                .gap(px(7.))
                .child(bar(54., hsla(c.foreground)))
                .child(bar(72., hsla(c.muted)))
                .child(
                    h_flex().gap(px(6.)).children(
                        [c.accent, c.success, c.warning, c.error]
                            .map(|color| div().size(px(11.)).rounded_full().bg(hsla(color))),
                    ),
                ),
        )
}
