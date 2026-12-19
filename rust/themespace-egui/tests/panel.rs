use egui::TextStyle;
use egui_kittest::{Harness, kittest::Queryable as _};
use themespace_egui::{
    AppearancePanel, apply, color32,
    themespace::{
        Appearance::{self, Dark, Light},
        CONTROLS, Mode, Settings, Theme,
    },
};

#[derive(Default)]
struct App {
    settings: Settings,
    panel: AppearancePanel,
    saves: usize,
    started: bool,
    drawn: egui::Color32,
}

fn harness(mode: Mode, height: f32) -> Harness<'static, App> {
    let mut app = App::default();
    app.settings.mode = mode;
    // Nothing in a test may reach the real ThemeSpace.
    #[cfg(feature = "online")]
    {
        app.panel.server = "http://127.0.0.1:1".to_owned();
    }
    Harness::builder()
        .with_size(egui::vec2(760.0, height))
        .build_ui_state(
            |ui, app: &mut App| {
                if !app.started {
                    apply(ui.ctx(), &app.settings);
                    app.started = true;
                }
                egui::CentralPanel::default().show(ui, |ui| {
                    app.drawn = ui.visuals().panel_fill;
                    if app.panel.show(ui, &mut app.settings) {
                        app.saves += 1;
                    }
                });
            },
            app,
        )
}

fn shipped(id: &str) -> &'static Theme {
    Theme::shipped().iter().find(|t| t.id == id).unwrap()
}

fn fill(h: &Harness<'_, App>) -> egui::Color32 {
    h.ctx.global_style().visuals.panel_fill
}

fn background(theme: &Theme, appearance: Appearance) -> egui::Color32 {
    color32(theme.colors(appearance).unwrap().background)
}

fn click(h: &mut Harness<'_, App>, label: &str) {
    h.get_by_label(label).click();
    h.run();
}

fn type_in(h: &mut Harness<'_, App>, label: &str, text: &str) {
    h.get_by_label(label).focus();
    h.run();
    h.key_press_modifiers(egui::Modifiers::COMMAND, egui::Key::A);
    h.key_press(egui::Key::Backspace);
    h.event(egui::Event::Paste(text.to_owned()));
    h.run();
}

#[test]
fn picking_a_theme_changes_the_app_and_asks_to_save_once() {
    let mut h = harness(Mode::Dark, 1200.0);
    h.run();
    assert_eq!(h.state().saves, 0, "drawing alone never saves");
    click(&mut h, "Matcha");
    assert!(h.state().settings.uses("matcha", Light));
    assert!(h.state().settings.uses("matcha", Dark));
    assert_eq!(h.state().saves, 1);
    assert_eq!(fill(&h), background(shipped("matcha"), Dark));
}

#[test]
fn a_circle_picks_for_light_or_dark_only() {
    let mut h = harness(Mode::Dark, 1200.0);
    h.run();
    click(&mut h, "Use Matcha for light");
    assert_eq!(fill(&h), background(shipped("comfy"), Dark));
    click(&mut h, "Light");
    assert_eq!(h.state().settings.mode, Mode::Light);
    assert_eq!(fill(&h), background(shipped("matcha"), Light));
}

/// egui hands out its style when a frame starts, so a theme applied during one
/// shows in the next. Nobody should have to move the mouse to see it.
#[test]
fn a_theme_applied_by_the_app_is_drawn_without_waiting_for_input() {
    let mut h = harness(Mode::Dark, 1200.0);
    h.run();
    h.state_mut().settings.choose("nord");
    h.state_mut().started = false;
    h.run();
    assert_eq!(h.state().drawn, background(shipped("nord"), Dark));
}

#[test]
fn sizes_and_glass_reach_the_style() {
    let mut settings = Settings::default();
    settings.changes.size = Some(18.0);
    settings.changes.code_size = Some(11.0);
    settings.changes.glass = Some(40.0);
    let ctx = egui::Context::default();
    apply(&ctx, &settings);
    let style = ctx.style_of(egui::Theme::Dark);
    assert_eq!(style.text_styles[&TextStyle::Body].size, 18.0);
    assert_eq!(style.text_styles[&TextStyle::Monospace].size, 11.0);
    assert_eq!(style.visuals.window_fill.a(), 102);
    assert_eq!(style.visuals.panel_fill.a(), 255, "only menus and windows");
    settings.changes.glass = None;
    apply(&ctx, &settings);
    assert_eq!(ctx.style_of(egui::Theme::Dark).visuals.window_fill.a(), 255);
}

#[test]
fn a_moved_slider_can_be_put_back() {
    let mut h = harness(Mode::Dark, 1200.0);
    CONTROLS[0].set(&mut h.state_mut().settings, 18.0);
    h.run();
    click(&mut h, "Reset text size");
    assert_eq!(h.state().settings, {
        let mut plain = Settings::default();
        plain.mode = Mode::Dark;
        plain
    });
    assert!(h.query_by_label("Reset text size").is_none());
}

#[test]
fn the_browser_searches_every_shipped_theme() {
    let mut h = harness(Mode::Dark, 1600.0);
    h.run();
    assert!(h.query_by_label("Zenburn").is_none());
    click(&mut h, "Add theme");
    type_in(&mut h, "Search themes", "zenb");
    click(&mut h, "Zenburn");
    assert!(h.state().settings.uses("zenburn", Dark));
    assert!(h.state().settings.uses("comfy", Light), "it is dark only");
    click(&mut h, "Back");
    h.get_by_label("Zenburn");
}

#[test]
fn a_code_or_json_adds_a_theme_and_a_wrong_one_is_explained() {
    let mut h = harness(Mode::Dark, 1600.0);
    h.run();
    click(&mut h, "Add theme");
    let add = |h: &mut Harness<'_, App>, text: &str| {
        type_in(h, "Code", text);
        click(h, "Add");
    };
    add(&mut h, "hello");
    h.get_by_label(
        "That isn't a theme code or a theme's JSON. Codes are 5 or 8 letters without vowels, like SHJLK or KQMX-HTZR.",
    );
    click(&mut h, "Mine");
    assert!(h.query_by_label_contains("isn't a theme code").is_none());
    add(&mut h, "{}");
    h.get_by_label("Unsupported theme version. Choose a ThemeSpace version 1 JSON file.");
    assert_eq!(h.state().settings.added(), []);
    assert_eq!(h.state().saves, 0, "{:?}", h.state().settings.changes);
    let code = h.state().settings.code("dracula").unwrap().to_owned();
    add(&mut h, &code.to_lowercase());
    h.get_by_label("Now using Dracula.");
    assert!(h.state().settings.uses("dracula", Dark));
    click(&mut h, "Add theme");
    let mut mine = shipped("nord").clone();
    mine.id = "mine".to_owned();
    mine.name = "My own".to_owned();
    add(&mut h, &mine.to_json());
    h.get_by_label("Now using My own.");
    assert_eq!(h.state().settings.added()[0].theme, mine);
    click(&mut h, "More for My own");
    click(&mut h, "Remove");
    assert!(h.state().settings.added().is_empty());
}

#[test]
fn a_theme_can_be_made_and_changed() {
    let mut h = harness(Mode::Dark, 1200.0);
    h.run();
    click(&mut h, "Create theme");
    type_in(&mut h, "Name", "");
    click(&mut h, "Save theme");
    h.get_by_label("Give the theme a name.");
    assert_eq!(h.state().saves, 0);
    type_in(&mut h, "Name", "Ember");
    type_in(&mut h, "Background code", "#102030");
    click(&mut h, "Save theme");
    h.get_by_label("Saved Ember.");
    assert_eq!(fill(&h), egui::Color32::from_rgb(0x10, 0x20, 0x30));
    click(&mut h, "More for Ember");
    click(&mut h, "Edit");
    type_in(&mut h, "Background code", "#405060");
    click(&mut h, "Cancel");
    assert_eq!(fill(&h), egui::Color32::from_rgb(0x10, 0x20, 0x30));
}

#[test]
fn parts_can_be_left_out() {
    let mut h = harness(Mode::Dark, 1200.0);
    h.state_mut().panel.library = false;
    h.run();
    assert!(h.query_by_label("Add theme").is_none());
    assert!(h.query_by_label("More for Matcha").is_none());
    h.get_by_label("Matcha");
    h.state_mut().panel.themes = false;
    h.run();
    assert!(h.query_by_label("Matcha").is_none());
    h.get_by_label("System");
}

#[cfg(feature = "online")]
mod online {
    use std::{
        io::{BufRead as _, BufReader, Write as _},
        net::TcpListener,
        sync::{Arc, Mutex},
        thread,
        time::Duration,
    };

    use super::*;

    /// A stand-in for themespace.app that knows one published theme.
    pub fn server() -> (String, Arc<Mutex<Vec<String>>>) {
        let mut theme = shipped("nord").clone();
        theme.id = "shared".to_owned();
        theme.name = "Shared one".to_owned();
        theme.author = "Ada".to_owned();
        let entry = format!(r#"{{"code":"BBBBBBBC","theme":{}}}"#, theme.to_json());
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let asked = Arc::new(Mutex::new(Vec::new()));
        let log = asked.clone();
        thread::spawn(move || {
            for stream in listener.incoming() {
                let mut stream = stream.unwrap();
                let mut lines = BufReader::new(stream.try_clone().unwrap()).lines();
                let first = lines.next().unwrap().unwrap();
                while !lines.next().unwrap().unwrap().is_empty() {}
                let path = first.split(' ').nth(1).unwrap().to_owned();
                let (status, body) = match path.as_str() {
                    "/api/codes/BBBBBBBC" => (200, entry.clone()),
                    "/api/themes" => (200, format!(r#"{{"themes":[{entry}]}}"#)),
                    path if path.starts_with("/api/themes?") => {
                        (200, r#"{"themes":[]}"#.to_owned())
                    }
                    _ => (404, "{}".to_owned()),
                };
                log.lock().unwrap().push(path);
                write!(
                    stream,
                    "HTTP/1.1 {status} x\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                )
                .unwrap();
            }
        });
        (address, asked)
    }

    /// Draws until the words are on screen; answers come from another thread.
    pub fn wait_for(h: &mut Harness<'_, App>, label: &str) {
        for _ in 0..200 {
            h.run_steps(2);
            if h.query_by_label(label).is_some() {
                return;
            }
            thread::sleep(Duration::from_millis(25));
        }
        panic!("never saw {label:?}");
    }

    fn press(h: &mut Harness<'_, App>, label: &str) {
        h.get_by_label(label).click();
        h.run_steps(3);
    }

    #[test]
    fn explore_adds_a_published_theme_with_its_code() {
        let (address, asked) = server();
        let mut h = harness(Mode::Dark, 1200.0);
        h.state_mut().panel.server = address;
        h.run();
        press(&mut h, "Add theme");
        assert!(asked.lock().unwrap().is_empty(), "nothing is asked early");
        press(&mut h, "Explore");
        wait_for(&mut h, "Shared one");
        press(&mut h, "Use Shared one for dark");
        let settings = &h.state().settings;
        assert!(settings.uses("shared", Dark) && !settings.uses("shared", Light));
        assert_eq!(settings.code("shared"), Some("BBBBBBBC"));
        h.get_by_label("Search themes").focus();
        h.run_steps(2);
        h.event(egui::Event::Text("zz".to_owned()));
        h.run_steps(2);
        wait_for(&mut h, "No themes found");
        assert_eq!(*asked.lock().unwrap(), ["/api/themes", "/api/themes?q=zz"]);
    }

    #[test]
    fn a_code_is_looked_up_and_a_missing_one_explained() {
        let (address, asked) = server();
        let mut h = harness(Mode::Dark, 1200.0);
        h.state_mut().panel.server = address;
        h.run();
        press(&mut h, "Add theme");
        let mut add = |code: &str, then: &str| {
            h.get_by_label("Code").focus();
            h.run_steps(2);
            h.key_press_modifiers(egui::Modifiers::COMMAND, egui::Key::A);
            h.event(egui::Event::Paste(code.to_owned()));
            h.run_steps(2);
            press(&mut h, "Add");
            wait_for(&mut h, then);
        };
        add(
            "BBBB-BBBD",
            "No theme has the code BBBB-BBBD, or it's private.",
        );
        add("bbbb-bbbc", "Now using Shared one.");
        assert!(h.state().settings.uses("shared", Light));
        assert_eq!(
            *asked.lock().unwrap(),
            ["/api/codes/BBBBBBBD", "/api/codes/BBBBBBBC"]
        );
    }

    #[test]
    fn explore_says_when_it_cannot_connect() {
        let mut h = harness(Mode::Dark, 1200.0);
        h.run();
        press(&mut h, "Add theme");
        press(&mut h, "Explore");
        wait_for(
            &mut h,
            "Couldn't reach ThemeSpace. Check your connection and try again.",
        );
        h.get_by_label("Try again");
    }

    #[test]
    fn an_app_can_stay_offline() {
        let mut h = harness(Mode::Dark, 1200.0);
        h.state_mut().panel.online = false;
        h.run();
        press(&mut h, "Add theme");
        assert!(h.query_by_label("Explore").is_none());
    }
}

/// `SHOTS=<folder> cargo test -p themespace-egui pictures -- --ignored`
#[test]
#[ignore = "writes pictures to look at"]
fn pictures() {
    let dir = std::path::PathBuf::from(std::env::var("SHOTS").expect("set SHOTS"));
    let save = |h: &mut Harness<'_, App>, name: &str| {
        let shot = h.render().expect("render");
        shot.save(dir.join(format!("egui-{name}.png"))).unwrap();
    };
    let start = |mode| {
        let mut h = harness(mode, 1180.0);
        let settings = &mut h.state_mut().settings;
        settings.choose("afterglow");
        settings.choose_for("tideline", Light);
        let mut mine = shipped("sakura").clone();
        mine.id = "mine".to_owned();
        mine.name = "My blossom".to_owned();
        settings.insert(mine, None);
        CONTROLS[2].set(settings, 120.0);
        h.state_mut().started = false;
        h.run();
        h
    };
    for (name, mode) in [("dark", Mode::Dark), ("light", Mode::Light)] {
        let mut h = start(mode);
        save(&mut h, name);
        click(&mut h, "Add theme");
        save(&mut h, &format!("{name}-all"));
        click(&mut h, "Mine");
        type_in(&mut h, "Code", "hello");
        click(&mut h, "Add");
        save(&mut h, &format!("{name}-mine"));
        click(&mut h, "Back");
        click(&mut h, "Create theme");
        save(&mut h, &format!("{name}-create"));
    }
    let mut h = harness(Mode::Dark, 700.0);
    h.run();
    click(&mut h, "More for Matcha");
    save(&mut h, "menu");
    click(&mut h, "Make a copy");
    click(&mut h, "Cancel");
    click(&mut h, "Add theme");
    click(&mut h, "Mine");
    save(&mut h, "mine-empty");
    #[cfg(feature = "online")]
    {
        // It takes the connection and never answers.
        let silent = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let address = silent.local_addr().unwrap();
        h.state_mut().panel.server = format!("http://{address}");
        h.get_by_label("Explore").click();
        h.run_steps(2);
        save(&mut h, "explore-loading");
        drop(silent);
        online::wait_for(&mut h, "Try again");
        save(&mut h, "explore-failed");
        h.state_mut().panel.server = online::server().0;
        h.get_by_label("Try again").click();
        online::wait_for(&mut h, "Shared one");
        save(&mut h, "explore");
    }
}
