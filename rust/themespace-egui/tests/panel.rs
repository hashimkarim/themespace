use egui::TextStyle;
use egui_kittest::{Harness, kittest::Queryable as _};
use themespace_egui::{
    AppearancePanel, apply, color32,
    themespace::{Appearance, Mode, Settings, Theme},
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

fn built_in(id: &str) -> &'static Theme {
    Theme::built_in().iter().find(|t| t.id == id).unwrap()
}

#[test]
fn picking_a_theme_changes_the_app_and_asks_to_save_once() {
    let mut h = harness(Mode::Dark, 1200.0);
    h.run();
    assert_eq!(h.state().saves, 0, "drawing alone never saves");
    h.get_by_label("Nord").click();
    h.run();
    assert_eq!(h.state().settings.theme, *built_in("nord"));
    assert_eq!(h.state().saves, 1);
    let nord = built_in("nord").colors(Appearance::Dark).unwrap();
    assert_eq!(
        h.ctx.global_style().visuals.panel_fill,
        color32(nord.background)
    );
}

#[test]
fn light_and_dark_switch_the_colours() {
    let mut h = harness(Mode::Dark, 1200.0);
    h.run();
    h.get_by_label("Light").click();
    h.run();
    let light = h.state().settings.theme.colors(Appearance::Light).unwrap();
    assert_eq!(h.state().settings.mode, Mode::Light);
    assert_eq!(
        h.ctx.global_style().visuals.panel_fill,
        color32(light.background)
    );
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
    let nord = built_in("nord").colors(Appearance::Dark).unwrap();
    assert_eq!(h.state().drawn, color32(nord.background));
}

#[test]
fn a_theme_with_one_appearance_is_used_for_both() {
    let mut json: serde_json::Value = serde_json::from_str(&built_in("nord").to_json()).unwrap();
    json["modes"].as_object_mut().unwrap().remove("light");
    let settings = Settings {
        mode: Mode::Light,
        theme: Theme::from_json(&json.to_string()).unwrap(),
        ..Settings::default()
    };
    let ctx = egui::Context::default();
    apply(&ctx, &settings);
    let dark = settings.theme.colors(Appearance::Dark).unwrap();
    let light_slot = ctx.style_of(egui::Theme::Light);
    assert_eq!(light_slot.visuals.panel_fill, color32(dark.background));
    assert!(light_slot.visuals.dark_mode);
}

#[test]
fn sizes_and_glass_reach_the_style() {
    let mut settings = Settings::default();
    settings.theme.style.size = 18.0;
    settings.theme.style.code_size = 11.0;
    settings.theme.style.glass = 40.0;
    let ctx = egui::Context::default();
    apply(&ctx, &settings);
    let style = ctx.style_of(egui::Theme::Dark);
    assert_eq!(style.text_styles[&TextStyle::Body].size, 18.0);
    assert_eq!(style.text_styles[&TextStyle::Monospace].size, 11.0);
    assert_eq!(style.visuals.window_fill.a(), 102);
    assert_eq!(style.visuals.panel_fill.a(), 255, "only menus and windows");
    settings.theme.style.glass = 100.0;
    apply(&ctx, &settings);
    assert_eq!(ctx.style_of(egui::Theme::Dark).visuals.window_fill.a(), 255);
}

#[test]
fn a_pasted_theme_is_added_and_a_bad_one_explained() {
    let mut h = harness(Mode::Dark, 1200.0);
    h.run();
    let paste = |h: &mut Harness<'_, App>, text: &str| {
        let field = h.get_by_role(egui::Role::MultilineTextInput);
        field.focus();
        h.run();
        h.event(egui::Event::Paste(text.to_owned()));
        h.run();
        h.get_by_label("Add theme").click();
        h.run();
    };
    paste(&mut h, "{}");
    h.get_by_label("Unsupported theme version. Choose a ThemeSpace version 1 JSON file.");
    assert_eq!(h.state().saves, 0);
    h.get_by_role(egui::Role::MultilineTextInput).focus();
    h.key_press_modifiers(egui::Modifiers::COMMAND, egui::Key::A);
    let mut mine = built_in("nord").clone();
    mine.id = "mine".to_owned();
    mine.name = "My own".to_owned();
    paste(&mut h, &mine.to_json());
    h.get_by_label("Added My own.");
    h.get_by_label("My own");
    assert_eq!(h.state().settings.imported, [mine]);
    h.get_by_label("Remove this theme").click();
    h.run();
    assert_eq!(h.state().settings.imported, []);
    assert!(h.query_by_label("Remove this theme").is_none());
}

#[test]
fn parts_can_be_left_out() {
    let mut h = harness(Mode::Dark, 1200.0);
    h.state_mut().panel.themes = false;
    h.state_mut().panel.files = false;
    h.run();
    assert!(h.query_by_label("Nord").is_none());
    assert!(h.query_by_label("Add theme").is_none());
    h.get_by_label("System");
}

/// `SHOTS=<folder> cargo test -p themespace-egui pictures -- --ignored`
#[test]
#[ignore = "writes pictures to look at"]
fn pictures() {
    let dir = std::path::PathBuf::from(std::env::var("SHOTS").expect("set SHOTS"));
    for (name, mode, theme) in [
        ("dark", Mode::Dark, "comfy"),
        ("light", Mode::Light, "rose-pine"),
    ] {
        let mut h = harness(mode, 1180.0);
        h.state_mut().settings.choose(theme);
        h.state_mut().started = false;
        h.run();
        let shot = h.render().expect("render");
        shot.save(dir.join(format!("egui-{name}.png"))).unwrap();
    }
}
