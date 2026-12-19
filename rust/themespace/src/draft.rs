use crate::{Added, Appearance, Color, Error, Palette, Parent, Settings, Theme, parse};

/// One of the colours a theme chooses, for an editor to list.
#[derive(Clone, Copy, Debug)]
pub struct Role {
    pub label: &'static str,
    get: fn(&Palette) -> Color,
    set: fn(&mut Palette, Color),
    /// Colours worked out from this one unless a theme sets them itself.
    follow: &'static [&'static str],
}

impl Role {
    /// The names of colours that change along with this one.
    pub fn follows(&self) -> &'static [&'static str] {
        self.follow
    }
}

macro_rules! role {
    ($field:ident, $label:literal, $($follow:literal),*) => {
        Role {
            label: $label,
            get: |p| p.$field,
            set: |p, c| p.$field = c,
            follow: &[$($follow),*],
        }
    };
}

/// The colours a theme chooses, in the order to show them.
pub const ROLES: [Role; 8] = [
    role!(
        background,
        "Background",
        "elevated",
        "border",
        "hover",
        "selection",
        "ansi0"
    ),
    role!(surface, "Panels", "input"),
    role!(foreground, "Text", "selectionForeground", "ansi7"),
    role!(muted, "Quiet text", "syntaxComment", "ansi8"),
    role!(
        accent,
        "Accent",
        "accentFill",
        "accentForeground",
        "focus",
        "selection",
        "syntaxKeyword",
        "syntaxFunction",
        "chart1",
        "ansi4",
        "ansi12"
    ),
    role!(
        success,
        "Success",
        "accent2",
        "accent2Foreground",
        "chart2",
        "ansi2",
        "ansi10"
    ),
    role!(
        warning,
        "Warning",
        "accent3",
        "accent3Foreground",
        "syntaxString",
        "chart3",
        "ansi3",
        "ansi11"
    ),
    role!(error, "Error", "chart4", "ansi1", "ansi9"),
];

/// A theme being made or edited. Nothing changes until it's saved with
/// [`Settings::save`].
#[derive(Clone, Debug, PartialEq)]
pub struct Draft {
    pub name: String,
    theme: Theme,
    edits: bool,
}

impl Draft {
    /// Whether it changes a theme the person already has.
    pub fn is_edit(&self) -> bool {
        self.edits
    }

    /// The theme as it is so far, to draw a picture of.
    pub fn theme(&self) -> &Theme {
        &self.theme
    }

    pub fn color(&self, role: &Role, appearance: Appearance) -> Option<Color> {
        self.theme.palette(appearance).map(role.get)
    }

    /// Changes a colour, and lets the ones that go with it follow.
    pub fn set_color(&mut self, role: &Role, appearance: Appearance, color: Color) {
        let Some(mut palette) = self.theme.palette(appearance).cloned() else {
            return;
        };
        if (role.get)(&palette) == color {
            return;
        }
        (role.set)(&mut palette, color);
        for name in role.follow {
            palette.overrides.remove(*name);
        }
        self.theme.set_palette(appearance, palette);
    }
}

impl Settings {
    /// A new theme that starts with the colours in use.
    pub fn create(&self) -> Draft {
        let light = self.theme(Appearance::Light);
        let mut theme = self.theme(Appearance::Dark).clone();
        if let Some(palette) = light.palette(Appearance::Light) {
            theme.set_palette(Appearance::Light, palette.clone());
        }
        own(theme, "My theme".to_owned())
    }

    /// A copy of a theme, to change.
    pub fn copy(&self, id: &str) -> Option<Draft> {
        let theme = self.find(id)?.clone();
        let name = format!("{} copy", theme.name);
        Some(own(theme, name))
    }

    /// One of the person's own themes, to change.
    pub fn edit(&self, id: &str) -> Option<Draft> {
        let theme = &self.added().iter().find(|a| a.theme.id == id)?.theme;
        Some(Draft {
            name: theme.name.clone(),
            theme: theme.clone(),
            edits: true,
        })
    }

    /// Keeps a draft. A new theme is used at once; an edited one changes
    /// wherever it's in use. Returns its ID.
    pub fn save(&mut self, draft: Draft) -> Result<String, Error> {
        let Draft {
            name,
            mut theme,
            edits,
        } = draft;
        if name.trim().is_empty() {
            return Err(Error("Give the theme a name.".to_owned()));
        }
        theme.name = name;
        if !edits {
            theme.id = parse::slugify(&theme.name);
        }
        // The same rules as any theme file, so it can always be shared.
        let theme = Theme::from_json(&theme.to_json())?;
        if !edits {
            return Ok(self.add_new(theme));
        }
        let id = theme.id.clone();
        let code = match self.added().iter().find(|a| a.theme.id == id) {
            Some(old) if old.theme == theme => old.code.clone(),
            _ => None,
        };
        self.keep(Added { theme, code });
        Ok(id)
    }

    /// Unlike `add`, never takes the place of one with the same name.
    fn add_new(&mut self, mut theme: Theme) -> String {
        let wanted = theme.id.clone();
        let mut n = 1;
        while self.find(&theme.id).is_some() {
            n += 1;
            theme.id = format!("{wanted}-{n}");
        }
        self.add(theme, None)
    }
}

/// A theme of the person's own, crediting the one it came from.
fn own(mut theme: Theme, name: String) -> Draft {
    theme.parent = Some(Parent {
        id: theme.id.clone(),
        name: theme.name.clone(),
        author: theme.author.clone(),
        version: None,
    });
    theme.author = "You".to_owned();
    theme.license = "Unspecified".to_owned();
    theme.description = String::new();
    Draft {
        name,
        theme,
        edits: false,
    }
}
