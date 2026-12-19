#![doc = include_str!("../README.md")]

mod config;
mod panel;
mod picture;

use std::rc::Rc;

use gpui_kit::{
    App, Global, Hsla, Window, WindowAppearance,
    component::{Theme as KitTheme, ThemeMode},
    rgb,
};
use themespace::{Appearance, Color, Settings};

pub use config::theme_config;
pub use panel::{AppearancePanel, Changed};
pub use themespace;

struct Current {
    settings: Settings,
    system_is_dark: bool,
}
impl Global for Current {}

pub fn hsla(color: Color) -> Hsla {
    rgb(color.to_u32()).into()
}

/// What the app is using now. Call [`apply`] first.
pub fn settings(cx: &App) -> &Settings {
    &cx.global::<Current>().settings
}

/// Puts a theme on the whole app. Call it once after `gpui_kit::init`, and
/// again if the app changes the settings itself. The panel does it for you.
pub fn apply(settings: Settings, cx: &mut App) {
    let system_is_dark = match cx.try_global::<Current>() {
        Some(current) => current.system_is_dark,
        None => is_dark(cx.window_appearance()),
    };
    set(
        Current {
            settings,
            system_is_dark,
        },
        cx,
    );
}

/// Keeps "System" in step with the computer. Call it once for each window.
pub fn follow_system(window: &mut Window, cx: &mut App) {
    fn sync(window: &mut Window, cx: &mut App) {
        let system_is_dark = is_dark(window.appearance());
        let current = cx.global::<Current>();
        if current.system_is_dark != system_is_dark {
            let settings = current.settings.clone();
            set(
                Current {
                    settings,
                    system_is_dark,
                },
                cx,
            );
        }
    }
    sync(window, cx);
    window.observe_window_appearance(sync).detach();
}

fn is_dark(appearance: WindowAppearance) -> bool {
    matches!(
        appearance,
        WindowAppearance::Dark | WindowAppearance::VibrantDark
    )
}

fn set(current: Current, cx: &mut App) {
    let appearance = current.settings.appearance(current.system_is_dark);
    let installed = cx.text_system().all_font_names();
    let config = |appearance| {
        Rc::new(theme_config(
            &current.settings.worn(appearance),
            appearance,
            &installed,
        ))
    };
    let (light, dark) = (config(Appearance::Light), config(Appearance::Dark));
    cx.set_global(current);
    KitTheme::update(cx, |kit| {
        kit.light_theme = light;
        kit.dark_theme = dark;
    });
    let mode = match appearance {
        Appearance::Dark => ThemeMode::Dark,
        Appearance::Light => ThemeMode::Light,
    };
    KitTheme::change(mode, None, cx);
}
