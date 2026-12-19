use themespace::{
    Appearance::{Dark, Light},
    CONTROLS, Color, Mode, ROLES, Settings, Tab, Theme, preview, read_code, show_code,
};

fn nord() -> Theme {
    Theme::by_code(Settings::default().code("nord").unwrap())
        .unwrap()
        .clone()
}

fn mine(id: &str) -> Theme {
    let mut theme = nord();
    theme.id = id.to_owned();
    theme.name = "Mine".to_owned();
    theme
}

/// `nord` without its light version.
fn dark_only(id: &str) -> Theme {
    let mut json: serde_json::Value = serde_json::from_str(&mine(id).to_json()).unwrap();
    json["modes"].as_object_mut().unwrap().remove("light");
    Theme::from_json(&json.to_string()).unwrap()
}

#[test]
fn light_and_dark_can_wear_different_themes() {
    let mut settings = Settings::default();
    settings.choose_for("nord", Light);
    assert_eq!(settings.theme(Light).id, "nord");
    assert_eq!(settings.theme(Dark).id, "comfy");
    assert!(settings.uses("nord", Light) && !settings.uses("nord", Dark));
    settings.choose("nord");
    assert_eq!(settings.theme(Dark).id, "nord");
}

#[test]
fn the_main_list_has_the_featured_the_own_and_the_ones_in_use() {
    let mut settings = Settings::default();
    settings.add(mine("mine"), None);
    settings.choose_for("zenburn", Dark);
    let ids: Vec<&str> = settings.main_list().iter().map(|t| t.id.as_str()).collect();
    assert_eq!(ids[6..], ["mine", "zenburn"]);
}

#[test]
fn the_mode_decides_the_appearance() {
    let mut settings = Settings::default();
    assert_eq!(settings.appearance(true), Dark);
    assert_eq!(settings.appearance(false), Light);
    settings.mode = Mode::Light;
    assert_eq!(settings.appearance(true), Light);
}

#[test]
fn a_theme_with_one_appearance_only_takes_that_one() {
    let mut settings = Settings::default();
    settings.add(dark_only("night"), None);
    assert_eq!(settings.theme(Dark).id, "night");
    assert_eq!(settings.theme(Light).id, "comfy");
    settings.choose_for("night", Light);
    assert_eq!(settings.theme(Light).id, "comfy");
}

#[test]
fn settings_survive_saving_and_hand_edits() {
    let mut settings = Settings::default();
    settings.add(mine("mine"), Some("SHJLK".to_owned()));
    CONTROLS[0].set(&mut settings, 18.0);
    let saved = serde_json::to_string(&settings).unwrap();
    let read: Settings = serde_json::from_str(&saved).unwrap();
    assert_eq!(read, settings);
    assert_eq!(read.code("mine"), Some("SHJLK"));

    let mut broken: serde_json::Value = serde_json::from_str(&saved).unwrap();
    broken["light"] = serde_json::from_str(&dark_only("night").to_json()).unwrap();
    broken["changes"]["size"] = 900.into();
    let read: Settings = serde_json::from_value(broken).unwrap();
    assert_eq!(read.theme(Light).id, "comfy");
    read.colors(Light);
    assert_eq!(read.worn(Dark).style.size, 22.0);
}

#[test]
fn adding_never_loses_a_theme() {
    let mut settings = Settings::default();
    // The same theme again is just used.
    settings.add(nord(), None);
    assert!(settings.added().is_empty());
    assert_eq!(settings.theme(Dark).id, "nord");
    // A shipped theme's ID belongs to it.
    assert_eq!(settings.add(mine("nord"), None), "nord-2");
    // A newer copy replaces the older one, here and where it's in use.
    let mut newer = mine("nord-2");
    newer.style.radius = 1.0;
    assert_eq!(settings.add(newer.clone(), None), "nord-2");
    assert_eq!(settings.added().len(), 1);
    assert_eq!(*settings.theme(Light), newer);
    // Someone else's theme that happens to share the ID doesn't.
    let mut other = mine("nord-2");
    other.author = "Ada".to_owned();
    assert_eq!(settings.add(other, None), "nord-2-2");
    assert_eq!(settings.added().len(), 2);
}

#[test]
fn a_refused_file_changes_nothing() {
    let mut settings = Settings::default();
    assert!(settings.import("{}").is_err());
    assert_eq!(settings, Settings::default());
}

#[test]
fn removing_the_theme_in_use_falls_back() {
    let mut settings = Settings::default();
    settings.add(mine("mine"), None);
    settings.choose_for("dracula", Light);
    settings.remove("mine");
    assert_eq!(settings.theme(Dark).id, "comfy");
    assert_eq!(settings.theme(Light).id, "dracula");
    settings.remove("dracula");
    assert_eq!(settings.theme(Light).id, "dracula", "shipped themes stay");
}

#[test]
fn sliders_belong_to_the_app_until_reset() {
    let mut settings = Settings::default();
    for control in CONTROLS {
        let before = control.get(&settings, Dark);
        assert!(!control.is_changed(&settings));
        control.set(&mut settings, 1e9);
        assert_eq!(control.get(&settings, Dark), *control.range.end());
        // What a panel can choose, a file can hold.
        Theme::from_json(&settings.worn(Dark).to_json()).unwrap();
        control.set(&mut settings, -1e9);
        settings.choose("nord");
        assert_eq!(control.get(&settings, Dark), *control.range.start());
        assert_eq!(control.get(&settings, Light), *control.range.start());
        settings.choose("comfy");
        control.reset(&mut settings);
        assert_eq!(control.get(&settings, Dark), before);
    }
    assert_eq!(settings, Settings::default());
}

#[test]
fn every_shipped_theme_has_a_code_that_finds_it() {
    let settings = Settings::default();
    assert!(Theme::shipped().len() > 400);
    assert_eq!(Theme::featured().len(), 6);
    for theme in Theme::shipped() {
        let code = settings.code(&theme.id).expect(&theme.id);
        assert_eq!(Theme::by_code(code), Some(theme));
    }
}

#[test]
fn codes_are_read_however_someone_types_them() {
    for text in ["SHJLK", " shj-lk ", "https://themespace.app/themes/SHJLK/"] {
        assert_eq!(read_code(text).as_deref(), Some("SHJLK"), "{text}");
    }
    assert_eq!(read_code("kqmx-htzr").as_deref(), Some("KQMXHTZR"));
    assert_eq!(show_code("KQMXHTZR"), "KQMX-HTZR");
    assert_eq!(show_code("SHJLK"), "SHJLK");
    for text in ["", "SHJL", "SHJLKBCDF", "SHAJL", "SHJ1K", "{}", "https://"] {
        assert_eq!(read_code(text), None, "{text}");
    }
}

#[test]
fn search_looks_at_names_and_authors() {
    let mut settings = Settings::default();
    settings.add(mine("mine"), None);
    let ids = |tab, query| -> Vec<String> {
        settings
            .search(tab, query)
            .iter()
            .map(|t| t.id.clone())
            .collect()
    };
    assert_eq!(ids(Tab::Mine, ""), ["mine"]);
    assert_eq!(ids(Tab::All, "").len(), Theme::shipped().len() + 1);
    assert_eq!(ids(Tab::All, "MOCHA cat"), ["catppuccin-mocha"]);
    assert!(ids(Tab::All, "Bram de Haan").len() >= 10, "by author");
    assert!(ids(Tab::All, "no such theme").is_empty());
}

#[test]
fn a_new_theme_starts_from_the_ones_in_use() {
    let mut settings = Settings::default();
    settings.choose_for("nord", Light);
    let background = &ROLES[0];
    let mut draft = settings.create();
    let nord = nord().palette(Light).unwrap().background;
    assert_eq!(draft.color(background, Light), Some(nord));
    draft.set_color(background, Dark, Color::hex(0x010203));
    draft.name = " ".to_owned();
    let before = settings.clone();
    assert!(settings.save(draft.clone()).is_err());
    assert_eq!(settings, before);
    draft.name = "Comfy".to_owned();
    assert_eq!(settings.save(draft.clone()).unwrap(), "comfy-2");
    assert_eq!(settings.colors(Dark).background, Color::hex(0x010203));
    assert_eq!(settings.theme(Dark).parent.as_ref().unwrap().name, "Comfy");
    // Two with one name are two themes.
    assert_eq!(settings.save(draft).unwrap(), "comfy-3");
}

#[test]
fn editing_changes_the_theme_where_it_is_used_and_drops_its_code() {
    let mut settings = Settings::default();
    settings.add(mine("mine"), Some("SHJLK".to_owned()));
    assert!(settings.edit("nord").is_none(), "shipped themes are copied");
    let mut draft = settings.edit("mine").unwrap();
    settings.save(draft.clone()).unwrap();
    assert_eq!(settings.code("mine"), Some("SHJLK"), "nothing changed");
    let accent = ROLES.iter().find(|r| r.label == "Accent").unwrap();
    draft.set_color(accent, Dark, Color::hex(0xff0000));
    settings.save(draft).unwrap();
    assert_eq!(settings.colors(Dark).accent, Color::hex(0xff0000));
    assert_eq!(settings.code("mine"), None);
    assert_eq!(settings.added().len(), 1);
}

/// A theme may set the accent's button colour itself; editing the accent must
/// still change the buttons.
#[test]
fn colours_that_go_with_an_edited_one_follow_it() {
    let mut settings = Settings::default();
    let theme = Theme::shipped()
        .iter()
        .find(|t| {
            t.palette(Dark)
                .is_some_and(|p| p.overrides.contains_key("syntaxFunction"))
        })
        .unwrap();
    let mut draft = settings.copy(&theme.id).unwrap();
    let accent = ROLES.iter().find(|r| r.label == "Accent").unwrap();
    let before = theme.colors(Dark).unwrap();
    draft.set_color(accent, Dark, Color::hex(0xff0000));
    settings.save(draft).unwrap();
    let after = settings.colors(Dark);
    assert_ne!(after.syntax_function, before.syntax_function);
    assert_eq!(after.syntax_string, before.syntax_string);
}

#[test]
fn every_followed_colour_is_a_real_one() {
    let names: Vec<String> = Settings::default()
        .colors(Dark)
        .iter()
        .map(|(n, _)| n)
        .collect();
    for role in ROLES {
        for name in role.follows() {
            assert!(names.iter().any(|n| n == name), "{name}");
        }
    }
}

#[test]
fn pictures_wear_the_theme() {
    let colors = nord().colors(Dark).unwrap();
    let glow = preview::circle_at(&colors, Dark, 0.28, 0.78);
    assert_eq!(glow, colors.accent);
    assert_ne!(preview::circle_at(&colors, Dark, 0.5, 0.2), glow);
    for block in preview::wireframe(&colors) {
        let [x, y, w, h] = block.area;
        assert!(x >= 0.0 && y >= 0.0 && x + w <= 1.001 && y + h <= 1.001);
    }
}

/// `js/scripts/fixture.ts` writes the file, so what one library saves the other
/// reads, and both show the same thing.
#[test]
fn the_react_package_and_this_crate_agree() {
    let file: serde_json::Value =
        serde_json::from_str(include_str!("fixtures/settings.json")).unwrap();
    let settings: Settings = serde_json::from_value(file["settings"].clone()).unwrap();
    // 55 and 55.0 are the same number in JSON.
    let written = |settings| serde_json::to_string(settings).unwrap().replace(".0", "");
    let ours: serde_json::Value = serde_json::from_str(&written(&settings)).unwrap();
    assert_eq!(ours, file["settings"]);
    assert_eq!(settings.code("mine"), Some("KQMXHTZR"));
    for (appearance, name) in [(Light, "light"), (Dark, "dark")] {
        let colors: serde_json::Value = settings
            .colors(appearance)
            .iter()
            .map(|(name, color)| (name, serde_json::Value::from(color.to_string())))
            .collect();
        assert_eq!(colors, file["colors"][name], "{name}");
    }
    let controls: Vec<_> = CONTROLS
        .iter()
        .map(|c| {
            serde_json::json!({
                "label": c.label, "hint": c.hint, "unit": c.unit,
                "min": *c.range.start() as i64, "max": *c.range.end() as i64,
                "step": c.step as i64,
            })
        })
        .collect();
    assert_eq!(serde_json::Value::from(controls), file["controls"]);

    let edits = &file["edits"];
    let mut settings = Settings::default();
    let id = settings.import(&edits["theme"].to_string()).unwrap();
    let results = edits["results"].as_array().unwrap();
    assert_eq!(results.len(), ROLES.len());
    for (role, expected) in ROLES.iter().zip(results) {
        assert_eq!(role.label, expected["label"]);
        let mut draft = settings.edit(&id).unwrap();
        draft.set_color(role, Dark, Color::hex(0x123456));
        let theme: serde_json::Value = serde_json::from_str(&draft.theme().to_json()).unwrap();
        assert_eq!(
            theme["modes"]["dark"], expected["palette"],
            "{}",
            role.label
        );
    }
}
