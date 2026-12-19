use std::{cell::Cell, rc::Rc};

use gpui_kit::{
    AnyWindowHandle, AppContext as _, Bounds, ClipboardItem, Entity, Point, SharedString,
    TestAppContext, WindowBounds, WindowOptions,
    component::{ActiveTheme as _, Root, ThemeMode},
    px, size,
    test::TestWindowExt as _,
};
use themespace_gpui::{
    AppearancePanel, Changed, apply, hsla, settings, theme_config,
    themespace::{Appearance, Mode, Settings, Theme},
};

struct App {
    window: AnyWindowHandle,
    panel: Entity<AppearancePanel>,
    saves: Rc<Cell<usize>>,
}

fn open(mode: Mode, cx: &mut TestAppContext) -> App {
    let slot = Rc::new(Cell::new(None));
    let saves = Rc::new(Cell::new(0));
    let opening = cx.update(|cx| {
        gpui_kit::init(cx);
        let settings = Settings {
            mode,
            ..Settings::default()
        };
        apply(settings, cx);
        let options = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(Bounds {
                origin: Point::default(),
                size: size(px(760.), px(1200.)),
            })),
            ..Default::default()
        };
        let (slot, saves) = (slot.clone(), saves.clone());
        cx.open_window(options, move |window, cx| {
            let panel = cx.new(|cx| AppearancePanel::new(window, cx));
            cx.subscribe(&panel, move |_, _: &Changed, _| saves.set(saves.get() + 1))
                .detach();
            slot.set(Some(panel.clone()));
            cx.new(|cx| Root::new(panel, window, cx))
        })
    });
    cx.run_until_parked();
    let window = cx.foreground_executor().block_test(opening).unwrap();
    App {
        window: window.into(),
        panel: slot.take().unwrap(),
        saves,
    }
}

impl App {
    fn click(&self, id: &str, cx: &mut TestAppContext) {
        let id = SharedString::from(id.to_owned());
        cx.update_window(self.window, |_, window, cx| {
            window.render_frame(cx);
            window.click(id, cx);
        })
        .unwrap();
        cx.run_until_parked();
    }
    fn shows(&self, id: &str, cx: &mut TestAppContext) -> bool {
        let id = SharedString::from(id.to_owned());
        cx.update_window(self.window, |_, window, cx| {
            window.render_frame(cx);
            window.try_find(id).is_some()
        })
        .unwrap()
    }
}

fn built_in(id: &str) -> &'static Theme {
    Theme::built_in().iter().find(|t| t.id == id).unwrap()
}

#[gpui_kit::test]
fn picking_a_theme_changes_the_app_and_asks_to_save_once(cx: &mut TestAppContext) {
    let app = open(Mode::Dark, cx);
    assert_eq!(app.saves.get(), 0, "drawing alone never saves");
    app.click("theme-nord", cx);
    assert_eq!(app.saves.get(), 1);
    cx.update(|cx| {
        assert_eq!(settings(cx).theme, *built_in("nord"));
        let nord = built_in("nord").colors(Appearance::Dark).unwrap();
        assert_eq!(cx.theme().background, hsla(nord.background));
        assert_eq!(cx.theme().button_primary, hsla(nord.accent_fill));
        assert_eq!(cx.theme().radius, px(6.));
    });
    // Choosing it again is not a change.
    app.click("theme-nord", cx);
    assert_eq!(app.saves.get(), 1);
}

#[gpui_kit::test]
fn light_and_dark_switch_the_colours(cx: &mut TestAppContext) {
    let app = open(Mode::Dark, cx);
    app.click("themespace-light", cx);
    cx.update(|cx| {
        let light = settings(cx).theme.colors(Appearance::Light).unwrap();
        assert_eq!(cx.theme().mode, ThemeMode::Light);
        assert_eq!(cx.theme().background, hsla(light.background));
    });
}

#[gpui_kit::test]
fn a_pasted_theme_is_added_and_can_be_removed(cx: &mut TestAppContext) {
    let app = open(Mode::Dark, cx);
    let mut mine = built_in("nord").clone();
    mine.id = "mine".to_owned();
    let paste = |text: String, cx: &mut TestAppContext| {
        cx.write_to_clipboard(ClipboardItem::new_string(text));
        cx.update_window(app.window, |_, window, cx| {
            window.render_frame(cx);
            window.click("input-state", cx);
            window.press("secondary-a", cx);
            window.press("secondary-v", cx);
        })
        .unwrap();
        cx.run_until_parked();
        app.click("themespace-add", cx);
    };
    paste("{}".to_owned(), cx);
    assert_eq!(app.saves.get(), 0, "a refused theme changes nothing");
    paste(mine.to_json(), cx);
    cx.update(|cx| assert_eq!(settings(cx).imported, [mine.clone()]));
    assert!(app.shows("theme-mine", cx));
    app.click("themespace-remove", cx);
    cx.update(|cx| assert!(settings(cx).imported.is_empty()));
    assert!(!app.shows("theme-mine", cx));
}

#[gpui_kit::test]
fn dragging_a_slider_changes_the_app_and_reset_puts_it_back(cx: &mut TestAppContext) {
    let app = open(Mode::Dark, cx);
    cx.update_window(app.window, |_, window, cx| {
        window.render_frame(cx);
        let text_size = window.find_all("slider-bar-container")[0].bounds();
        window.drag(text_size.center(), text_size.top_right(), cx);
    })
    .unwrap();
    cx.run_until_parked();
    cx.update(|cx| {
        assert_eq!(settings(cx).theme.style.size, 22.0);
        assert_eq!(cx.theme().font_size, px(22.));
    });
    assert!(app.saves.get() > 0);
    app.click("themespace-reset", cx);
    cx.update(|cx| assert_eq!(cx.theme().font_size, px(14.)));
}

#[gpui_kit::test]
fn parts_can_be_left_out(cx: &mut TestAppContext) {
    let app = open(Mode::Dark, cx);
    app.panel.update(cx, |panel, cx| {
        panel.themes = false;
        panel.files = false;
        cx.notify();
    });
    assert!(!app.shows("theme-nord", cx));
    assert!(!app.shows("themespace-add", cx));
    assert!(app.shows("themespace-system", cx));
}

#[gpui_kit::test]
fn sizes_and_glass_reach_the_kit(cx: &mut TestAppContext) {
    open(Mode::Dark, cx);
    cx.update(|cx| {
        let mut next = settings(cx).clone();
        next.theme.style.size = 18.0;
        next.theme.style.code_size = 11.0;
        next.theme.style.glass = 40.0;
        apply(next, cx);
        assert_eq!(cx.theme().font_size, px(18.));
        assert_eq!(cx.theme().mono_font_size, px(11.));
        assert!((cx.theme().popover.a - 0.4).abs() < 0.01);
        assert_eq!(cx.theme().background.a, 1.0, "only menus and dialogs");
    });
}

#[test]
fn fonts_are_used_only_when_installed() {
    let mut theme = Theme::built_in()[0].clone();
    theme.fonts.body = Some("Inter".to_owned());
    let font = |installed: &[String]| {
        theme_config(&theme, Appearance::Dark, installed)
            .font_family
            .map(|f| f.to_string())
    };
    assert_eq!(font(&[]), None);
    assert_eq!(font(&["Inter".to_owned()]).as_deref(), Some("Inter"));
}
