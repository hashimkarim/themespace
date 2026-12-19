use themespace::{CONTROLS, Settings, Theme};

fn remix(id: &str) -> Theme {
    let mut theme = Theme::built_in()[1].clone();
    theme.id = id.to_owned();
    theme.style.contrast = 120.0;
    theme
}

#[test]
fn an_imported_theme_is_kept_and_survives_saving() {
    let mut settings = Settings::default();
    settings.import(&remix("mine").to_json()).unwrap();
    assert_eq!(settings.theme.id, "mine");
    settings.choose("nord");
    let saved = serde_json::to_string(&settings).unwrap();
    let mut settings: Settings = serde_json::from_str(&saved).unwrap();
    settings.choose("mine");
    assert_eq!(settings.theme, remix("mine"));
}

#[test]
fn importing_again_replaces_the_earlier_copy() {
    let mut settings = Settings::default();
    settings.import(&remix("mine").to_json()).unwrap();
    let mut newer = remix("mine");
    newer.name = "Newer".to_owned();
    settings.import(&newer.to_json()).unwrap();
    assert_eq!(settings.imported, [newer]);
}

#[test]
fn a_changed_copy_of_a_built_in_theme_never_replaces_it() {
    let mut settings = Settings::default();
    settings.import(&remix("nord").to_json()).unwrap();
    assert_eq!(settings.theme.id, "nord-imported");
    assert_eq!(settings.themes().filter(|t| t.id == "nord").count(), 1);
    // The same theme, unchanged, is just chosen.
    let mut settings = Settings::default();
    settings.import(&Theme::built_in()[3].to_json()).unwrap();
    assert!(settings.imported.is_empty());
    assert_eq!(settings.theme, Theme::built_in()[3]);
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
    settings.import(&remix("mine").to_json()).unwrap();
    settings.remove("mine");
    assert_eq!(settings, Settings::default());
    settings.remove("comfy");
    assert_eq!(settings, Settings::default());
}

#[test]
fn every_slider_stays_in_its_range_and_can_be_reset() {
    let mut settings = Settings::default();
    for control in CONTROLS {
        let before = control.get(&settings.theme.style);
        control.set(&mut settings.theme.style, 1e9);
        assert_eq!(control.get(&settings.theme.style), *control.range.end());
        control.set(&mut settings.theme.style, -1e9);
        assert_eq!(control.get(&settings.theme.style), *control.range.start());
        assert!(settings.is_changed(), "{}", control.label);
        control.set(&mut settings.theme.style, before);
        assert!(!settings.is_changed(), "{}", control.label);
        // What a panel can choose, a file can hold.
        control.set(&mut settings.theme.style, 1e9);
        Theme::from_json(&settings.theme.to_json()).unwrap();
        settings.choose("comfy");
    }
}
