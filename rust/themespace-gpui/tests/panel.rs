use std::{cell::Cell, rc::Rc};

use gpui_kit::{
    AnyWindowHandle, AppContext as _, Bounds, ClipboardItem, Entity, Point, TestAppContext,
    WindowBounds, WindowOptions,
    component::{ActiveTheme as _, Root, ThemeMode},
    px, size,
    test::{TestQueryExt as _, TestWindowExt as _},
};
use themespace_gpui::{
    AppearancePanel, Changed, apply, hsla, settings, theme_config,
    themespace::{
        Appearance::{self, Dark, Light},
        Mode, Settings, Theme,
    },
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
        let mut settings = Settings::default();
        settings.mode = mode;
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
            let panel = cx.new(|cx| {
                #[allow(unused_mut)]
                let mut panel = AppearancePanel::new(window, cx);
                // Nothing in a test may reach the real ThemeSpace.
                #[cfg(feature = "online")]
                {
                    panel.server = "http://127.0.0.1:1".to_owned();
                }
                panel
            });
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
    /// Clicks whatever is announced with this name.
    fn click(&self, label: &str, cx: &mut TestAppContext) {
        cx.update_window(self.window, |_, window, cx| {
            window.render_frame(cx);
            let at = window.find_by_label(label).bounds().center();
            window.drag(at, at, cx);
        })
        .unwrap();
        cx.run_until_parked();
    }
    fn shows(&self, label: &str, cx: &mut TestAppContext) -> bool {
        cx.update_window(self.window, |_, window, cx| {
            window.render_frame(cx);
            window.try_find_by_label(label).is_some()
        })
        .unwrap()
    }
    fn press(&self, keys: &str, cx: &mut TestAppContext) {
        cx.update_window(self.window, |_, window, cx| window.press(keys, cx))
            .unwrap();
        cx.run_until_parked();
    }
    /// Replaces what a field holds.
    fn fill(&self, label: &str, text: &str, cx: &mut TestAppContext) {
        self.click(label, cx);
        self.press("secondary-a", cx);
        self.press("backspace", cx);
        cx.write_to_clipboard(ClipboardItem::new_string(text.to_owned()));
        self.press("secondary-v", cx);
    }
}

fn shipped(id: &str) -> &'static Theme {
    Theme::shipped().iter().find(|t| t.id == id).unwrap()
}

fn background(id: &str, appearance: Appearance) -> gpui_kit::Hsla {
    hsla(shipped(id).colors(appearance).unwrap().background)
}

#[gpui_kit::test]
fn picking_a_theme_changes_the_app_and_asks_to_save_once(cx: &mut TestAppContext) {
    let app = open(Mode::Dark, cx);
    assert_eq!(app.saves.get(), 0, "drawing alone never saves");
    app.click("Matcha", cx);
    assert_eq!(app.saves.get(), 1);
    cx.update(|cx| {
        assert!(settings(cx).uses("matcha", Light) && settings(cx).uses("matcha", Dark));
        let matcha = shipped("matcha").colors(Dark).unwrap();
        assert_eq!(cx.theme().background, hsla(matcha.background));
        assert_eq!(cx.theme().button_primary, hsla(matcha.accent_fill));
    });
    // Choosing it again is not a change.
    app.click("Matcha", cx);
    assert_eq!(app.saves.get(), 1);
}

#[gpui_kit::test]
fn a_circle_picks_for_light_or_dark_only(cx: &mut TestAppContext) {
    let app = open(Mode::Dark, cx);
    app.click("Use Matcha for light", cx);
    cx.update(|cx| assert_eq!(cx.theme().background, background("comfy", Dark)));
    app.click("Light", cx);
    cx.update(|cx| {
        assert_eq!(cx.theme().mode, ThemeMode::Light);
        assert_eq!(cx.theme().background, background("matcha", Light));
    });
}

#[gpui_kit::test]
fn the_keyboard_picks_a_theme(cx: &mut TestAppContext) {
    let app = open(Mode::Dark, cx);
    // System, Light.
    app.press("tab", cx);
    app.press("tab", cx);
    app.press("enter", cx);
    cx.update(|cx| assert_eq!(settings(cx).mode, Mode::Light));
}

#[gpui_kit::test]
fn the_browser_searches_every_shipped_theme(cx: &mut TestAppContext) {
    let app = open(Mode::Dark, cx);
    assert!(!app.shows("Zenburn", cx));
    app.click("Add theme", cx);
    app.fill("Search themes", "zenb", cx);
    app.click("Zenburn", cx);
    cx.update(|cx| {
        assert!(settings(cx).uses("zenburn", Dark));
        assert!(settings(cx).uses("comfy", Light), "it is dark only");
    });
    app.click("Back", cx);
    assert!(app.shows("Zenburn", cx));
}

#[gpui_kit::test]
fn a_code_or_json_adds_a_theme_and_a_wrong_one_is_explained(cx: &mut TestAppContext) {
    let app = open(Mode::Dark, cx);
    app.click("Add theme", cx);
    let add = |text: &str, then: &str, cx: &mut TestAppContext| {
        app.fill("Code", text, cx);
        app.click("Add", cx);
        assert!(app.shows(then, cx), "never saw {then:?}");
    };
    let wrong = "That isn't a theme code or a theme's JSON. Codes are 5 or 8 letters without vowels, like SHJLK or KQMX-HTZR.";
    add("hello", wrong, cx);
    app.click("Mine", cx);
    assert!(!app.shows(wrong, cx), "it was about the other tab");
    let refused = "Unsupported theme version. Choose a ThemeSpace version 1 JSON file.";
    add("{}", refused, cx);
    assert_eq!(app.saves.get(), 0, "a refused theme changes nothing");
    let code = cx.update(|cx| settings(cx).code("dracula").unwrap().to_lowercase());
    add(&code, "Now using Dracula.", cx);
    cx.update(|cx| assert!(settings(cx).uses("dracula", Dark)));
    app.click("Add theme", cx);
    let mut mine = shipped("nord").clone();
    mine.id = "mine".to_owned();
    mine.name = "My own".to_owned();
    add(&mine.to_json(), "Now using My own.", cx);
    cx.update(|cx| assert_eq!(settings(cx).added()[0].theme, mine));
    let saves = app.saves.get();
    app.click("More for My own", cx);
    assert_eq!(app.saves.get(), saves, "opening the menu chooses nothing");
    app.click("Remove", cx);
    cx.update(|cx| assert!(settings(cx).added().is_empty()));
    assert!(!app.shows("My own", cx));
}

#[gpui_kit::test]
fn a_theme_can_be_made_and_changed(cx: &mut TestAppContext) {
    let app = open(Mode::Dark, cx);
    app.click("Create theme", cx);
    app.fill("Name", "", cx);
    app.click("Save theme", cx);
    assert!(app.shows("Give the theme a name.", cx));
    assert_eq!(app.saves.get(), 0);
    app.fill("Name", "Ember", cx);
    app.fill("Background code", "#102030", cx);
    app.click("Save theme", cx);
    assert!(app.shows("Saved Ember.", cx));
    let made = hsla(themespace_gpui::themespace::Color::hex(0x10_20_30));
    cx.update(|cx| assert_eq!(cx.theme().background, made));
    app.click("More for Ember", cx);
    app.click("Edit", cx);
    app.fill("Background code", "#405060", cx);
    app.click("Cancel", cx);
    cx.update(|cx| assert_eq!(cx.theme().background, made));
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
        assert_eq!(settings(cx).changes.size, Some(22.0));
        assert_eq!(cx.theme().font_size, px(22.));
    });
    assert!(app.saves.get() > 0);
    app.click("Reset text size", cx);
    cx.update(|cx| assert_eq!(cx.theme().font_size, px(14.)));
}

#[gpui_kit::test]
fn parts_can_be_left_out(cx: &mut TestAppContext) {
    let app = open(Mode::Dark, cx);
    app.panel.update(cx, |panel, cx| {
        panel.library = false;
        cx.notify();
    });
    assert!(!app.shows("Add theme", cx) && !app.shows("More for Matcha", cx));
    assert!(app.shows("Matcha", cx));
    app.panel.update(cx, |panel, cx| {
        panel.themes = false;
        cx.notify();
    });
    assert!(!app.shows("Matcha", cx));
    assert!(app.shows("System", cx));
}

#[gpui_kit::test]
fn sizes_and_glass_reach_the_kit(cx: &mut TestAppContext) {
    open(Mode::Dark, cx);
    cx.update(|cx| {
        let mut next = settings(cx).clone();
        next.changes.size = Some(18.0);
        next.changes.code_size = Some(11.0);
        next.changes.glass = Some(40.0);
        apply(next, cx);
        assert_eq!(cx.theme().font_size, px(18.));
        assert_eq!(cx.theme().mono_font_size, px(11.));
        assert!((cx.theme().popover.a - 0.4).abs() < 0.01);
        assert_eq!(cx.theme().background.a, 1.0, "only menus and dialogs");
    });
}

#[test]
fn fonts_are_used_only_when_installed() {
    let mut theme = Theme::shipped()[0].clone();
    theme.fonts.body = Some("Inter".to_owned());
    let font = |installed: &[String]| {
        theme_config(&theme, Appearance::Dark, installed)
            .font_family
            .map(|f| f.to_string())
    };
    assert_eq!(font(&[]), None);
    assert_eq!(font(&["Inter".to_owned()]).as_deref(), Some("Inter"));
}

#[cfg(feature = "online")]
mod online {
    use std::{
        io::{BufRead as _, BufReader, Write as _},
        net::TcpListener,
        thread,
        time::Duration,
    };

    use super::*;

    /// A stand-in for themespace.app that answers once for each path, in order.
    fn server(answers: &'static [(&str, bool)]) -> (String, thread::JoinHandle<()>) {
        let mut theme = shipped("nord").clone();
        theme.id = "shared".to_owned();
        theme.name = "Shared one".to_owned();
        let entry = format!(r#"{{"code":"BBBBBBBC","theme":{}}}"#, theme.to_json());
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let answering = thread::spawn(move || {
            for (expected, known) in answers {
                let (mut stream, _) = listener.accept().unwrap();
                let mut lines = BufReader::new(stream.try_clone().unwrap()).lines();
                let first = lines.next().unwrap().unwrap();
                while !lines.next().unwrap().unwrap().is_empty() {}
                assert_eq!(first.split(' ').nth(1), Some(*expected));
                let found = if *known { entry.as_str() } else { "" };
                let (status, body) = match expected.starts_with("/api/themes") {
                    true => (200, format!(r#"{{"themes":[{found}]}}"#)),
                    false if *known => (200, entry.clone()),
                    false => (404, "{}".to_owned()),
                };
                write!(
                    stream,
                    "HTTP/1.1 {status} x\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                )
                .unwrap();
            }
        });
        (address, answering)
    }

    fn connect(app: &App, address: String, cx: &mut TestAppContext) {
        app.panel.update(cx, |panel, _| panel.server = address);
    }

    #[gpui_kit::test]
    fn explore_adds_a_published_theme_with_its_code(cx: &mut TestAppContext) {
        let (address, answering) = server(&[("/api/themes", true), ("/api/themes?q=zz", false)]);
        let app = open(Mode::Dark, cx);
        connect(&app, address, cx);
        app.click("Add theme", cx);
        app.click("Explore", cx);
        app.click("Use Shared one for dark", cx);
        cx.update(|cx| {
            let settings = settings(cx);
            assert!(settings.uses("shared", Dark) && !settings.uses("shared", Light));
            assert_eq!(settings.code("shared"), Some("BBBBBBBC"));
        });
        app.click("Search themes", cx);
        // Two letters, one question: it waits for typing to rest.
        app.press("z", cx);
        app.press("z", cx);
        cx.executor().advance_clock(Duration::from_millis(400));
        cx.run_until_parked();
        assert!(!app.shows("Shared one", cx));
        answering.join().unwrap();
    }

    #[gpui_kit::test]
    fn a_code_is_looked_up_and_a_missing_one_explained(cx: &mut TestAppContext) {
        let (address, answering) = server(&[
            ("/api/codes/BBBBBBBD", false),
            ("/api/codes/BBBBBBBC", true),
        ]);
        let app = open(Mode::Dark, cx);
        connect(&app, address, cx);
        app.click("Add theme", cx);
        app.fill("Code", "BBBB-BBBD", cx);
        app.press("enter", cx);
        assert!(app.shows("No theme has the code BBBB-BBBD, or it's private.", cx));
        app.fill("Code", "bbbb-bbbc", cx);
        app.click("Add", cx);
        assert!(app.shows("Now using Shared one.", cx));
        cx.update(|cx| assert!(settings(cx).uses("shared", Light)));
        answering.join().unwrap();
    }

    #[gpui_kit::test]
    fn explore_says_when_it_cannot_connect(cx: &mut TestAppContext) {
        let app = open(Mode::Dark, cx);
        app.click("Add theme", cx);
        app.click("Explore", cx);
        let problem = "Couldn't reach ThemeSpace. Check your connection and try again.";
        assert!(app.shows(problem, cx));
        assert!(app.shows("Try again", cx));
    }

    #[gpui_kit::test]
    fn an_app_can_stay_offline(cx: &mut TestAppContext) {
        let app = open(Mode::Dark, cx);
        app.panel.update(cx, |panel, _| panel.online = false);
        app.click("Add theme", cx);
        assert!(!app.shows("Explore", cx));
    }
}
