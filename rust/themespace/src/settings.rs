use serde::{Deserialize, Serialize};

use crate::{Appearance, Colors, Error, Theme};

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
    /// The theme in use, with any changes made to its style.
    pub theme: Theme,
    /// Themes added to the built-in ones.
    #[serde(default)]
    pub imported: Vec<Theme>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            mode: Mode::System,
            theme: Theme::built_in()[0].clone(),
            imported: Vec::new(),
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

    /// Every theme there is to choose from.
    pub fn themes(&self) -> impl Iterator<Item = &Theme> {
        Theme::built_in().iter().chain(&self.imported)
    }

    /// Switches to the theme with this ID, if there is one.
    pub fn choose(&mut self, id: &str) {
        let found = self.themes().find(|t| t.id == id).cloned();
        if let Some(theme) = found {
            self.theme = theme;
        }
    }

    /// Reads a theme file, keeps it and switches to it. A file with the ID of
    /// an imported theme replaces that one; built-in themes are never replaced.
    pub fn import(&mut self, json: &str) -> Result<(), Error> {
        let mut theme = Theme::from_json(json)?;
        if let Some(built_in) = Theme::built_in().iter().find(|t| t.id == theme.id) {
            if *built_in == theme {
                self.theme = theme;
                return Ok(());
            }
            theme.id += "-imported";
        }
        match self.imported.iter_mut().find(|t| t.id == theme.id) {
            Some(old) => *old = theme.clone(),
            None => self.imported.push(theme.clone()),
        }
        self.theme = theme;
        Ok(())
    }

    /// Removes an imported theme. If it was in use, the first built-in one
    /// takes its place.
    pub fn remove(&mut self, id: &str) {
        self.imported.retain(|t| t.id != id);
        if self.theme.id == id && !self.themes().any(|t| t.id == id) {
            self.theme = Theme::built_in()[0].clone();
        }
    }

    /// Whether the theme's style was changed since it was chosen.
    pub fn is_changed(&self) -> bool {
        self.themes()
            .any(|t| t.id == self.theme.id && t.style != self.theme.style)
    }
}
