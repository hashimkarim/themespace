//! The website writes these fixtures, so this is the proof that a theme looks
//! the same here as it does there.
use serde_json::Value;
use themespace::{Appearance, Mode, Settings, Theme};

fn fixture(text: &str) -> Vec<Value> {
    serde_json::from_str(text).unwrap()
}

#[test]
fn colours_match_the_website() {
    let cases = fixture(include_str!("fixtures/colors.json"));
    assert!(!cases.is_empty());
    for case in cases {
        let mut theme = Theme::built_in()
            .iter()
            .find(|t| case["id"] == t.id)
            .unwrap()
            .clone();
        theme.style.contrast = case["contrast"].as_f64().unwrap();
        let appearance = match case["appearance"].as_str() {
            Some("dark") => Appearance::Dark,
            _ => Appearance::Light,
        };
        let ours: Value = theme
            .colors(appearance)
            .unwrap()
            .iter()
            .map(|(name, color)| (name, Value::from(color.to_string())))
            .collect();
        assert_eq!(
            ours, case["colors"],
            "{} {} at {}",
            case["id"], case["appearance"], case["contrast"]
        );
    }
}

#[test]
fn files_are_read_and_refused_like_the_website() {
    for case in fixture(include_str!("fixtures/parse.json")) {
        let ours = Theme::from_json(&case["input"].to_string());
        match ours {
            Ok(theme) => {
                let written: Value = serde_json::from_str(&theme.to_json()).unwrap();
                assert_eq!(written, case["theme"], "{}", case["name"]);
            }
            Err(error) => assert_eq!(error.to_string(), case["error"], "{}", case["name"]),
        }
    }
}

#[test]
fn text_that_is_not_json_is_refused() {
    assert_eq!(
        Theme::from_json("{").unwrap_err().to_string(),
        "That file isn't valid JSON."
    );
}

#[test]
fn a_mode_the_theme_lacks_falls_back_to_the_one_it_has() {
    let mut json: Value = serde_json::from_str(&Theme::built_in()[0].to_json()).unwrap();
    json["modes"].as_object_mut().unwrap().remove("light");
    let mut settings = Settings {
        mode: Mode::Light,
        theme: Theme::from_json(&json.to_string()).unwrap(),
        ..Settings::default()
    };
    assert_eq!(settings.appearance(false), Appearance::Dark);
    settings.theme = Theme::built_in()[0].clone();
    assert_eq!(settings.appearance(true), Appearance::Light);
    settings.mode = Mode::System;
    assert_eq!(settings.appearance(true), Appearance::Dark);
}
