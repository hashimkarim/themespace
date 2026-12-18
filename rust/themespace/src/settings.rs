use serde::{Deserialize, Serialize};

use crate::{Appearance, Colors, Theme};

/// Which appearance to use.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    /// Follow the computer.
    #[default]
    System,
    Light,
    Dark,
}

/// What a person chose in an app. Save it with serde, wherever the app keeps
/// its own settings.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Settings {
    pub mode: Mode,
    pub theme: Theme,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            mode: Mode::System,
            theme: Theme::built_in()[0].clone(),
        }
    }
}

impl Settings {
    /// The appearance to show. A theme with only one shows that one.
    pub fn appearance(&self, system_is_dark: bool) -> Appearance {
        let wanted = match self.mode {
            Mode::Dark => Appearance::Dark,
            Mode::Light => Appearance::Light,
            Mode::System if system_is_dark => Appearance::Dark,
            Mode::System => Appearance::Light,
        };
        match self.theme.palette(wanted) {
            Some(_) => wanted,
            None => self.theme.default_appearance(),
        }
    }

    /// The colours to show.
    pub fn colors(&self, system_is_dark: bool) -> Colors {
        self.theme
            .colors(self.appearance(system_is_dark))
            .expect("a theme always has its default appearance")
    }
}
