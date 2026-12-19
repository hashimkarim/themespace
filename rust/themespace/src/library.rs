use std::{
    collections::{BTreeMap, HashMap},
    sync::LazyLock,
};

use crate::{Settings, Theme};

/// The letters of a theme code: no digits and no vowels, so nothing looks
/// alike and no words appear.
const LETTERS: &str = "BCDFGHJKLMNPQRSTVWXYZ";

/// A theme code as someone typed it, such as `shj-lk`, or `None` when it can't
/// be one. It also takes a link to a theme that ends in its code.
pub fn read_code(text: &str) -> Option<String> {
    let text = text.trim();
    let last = match text.split_once("://") {
        Some((_, rest)) => rest.trim_end_matches('/').rsplit('/').next()?,
        None => text,
    };
    let code: String = last
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .map(|c| c.to_ascii_uppercase())
        .collect();
    ((5..=8).contains(&code.len()) && code.chars().all(|c| LETTERS.contains(c))).then_some(code)
}

/// A code as people see and copy it: `KQMX-HTZR`. Shipped themes' shorter codes
/// have no dash.
pub fn show_code(code: &str) -> String {
    match code.split_at_checked(4) {
        Some((start, end)) if code.len() == 8 => format!("{start}-{end}"),
        _ => code.to_owned(),
    }
}

/// Every theme, and how many of them are ThemeSpace's own starters.
static SHIPPED: LazyLock<(Vec<Theme>, usize)> = LazyLock::new(|| {
    let read = |text| serde_json::from_str::<Vec<Theme>>(text).expect("generated file");
    let mut themes = read(include_str!("../data/themes.json"));
    let starters = themes.len();
    themes.extend(read(include_str!("../data/catalog.json")));
    (themes, starters)
});

static BY_ID: LazyLock<HashMap<&str, &Theme>> =
    LazyLock::new(|| SHIPPED.0.iter().map(|t| (t.id.as_str(), t)).collect());

static BY_CODE: LazyLock<BTreeMap<String, String>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../data/codes.json")).expect("generated file")
});

impl Theme {
    /// Every theme that comes with the library, ThemeSpace's own first.
    pub fn shipped() -> &'static [Theme] {
        &SHIPPED.0
    }

    /// ThemeSpace's own themes.
    pub fn built_in() -> &'static [Theme] {
        &SHIPPED.0[..SHIPPED.1]
    }

    /// The few to show before someone asks for more.
    pub fn featured() -> &'static [Theme] {
        &SHIPPED.0[..6]
    }

    pub(crate) fn shipped_by_id(id: &str) -> Option<&'static Theme> {
        BY_ID.get(id).copied()
    }

    /// The shipped theme with this code. Others need [`online`](crate::online).
    pub fn by_code(code: &str) -> Option<&'static Theme> {
        Self::shipped_by_id(BY_CODE.get(&read_code(code)?)?)
    }
}

/// The lists of a theme browser.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Tab {
    /// Every theme in the app.
    #[default]
    All,
    /// The ones this person made or added.
    Mine,
    /// Published on ThemeSpace.
    Explore,
}

impl Tab {
    pub const EVERY: [Tab; 3] = [Tab::All, Tab::Mine, Tab::Explore];

    pub fn label(self) -> &'static str {
        match self {
            Tab::All => "All",
            Tab::Mine => "Mine",
            Tab::Explore => "Explore",
        }
    }
}

/// Whether a theme's name or author holds every word of the search.
pub(crate) fn matches(theme: &Theme, query: &str) -> bool {
    let text = format!("{} {}", theme.name, theme.author).to_lowercase();
    query
        .to_lowercase()
        .split_whitespace()
        .all(|word| text.contains(word))
}

impl Settings {
    /// The themes in this app that match a search: the starters, the person's
    /// own, then the rest. `Explore` has none, because those are online.
    pub fn search(&self, tab: Tab, query: &str) -> Vec<&Theme> {
        let mine = self.added().iter().map(|a| &a.theme);
        let (starters, rest) = SHIPPED.0.split_at(SHIPPED.1);
        let list: Vec<&Theme> = match tab {
            Tab::All => starters.iter().chain(mine).chain(rest).collect(),
            Tab::Mine => mine.collect(),
            Tab::Explore => Vec::new(),
        };
        list.into_iter().filter(|t| matches(t, query)).collect()
    }

    /// The code that stands for a theme, if it's known.
    pub fn code(&self, id: &str) -> Option<&str> {
        if let Some(added) = self.added().iter().find(|a| a.theme.id == id) {
            return added.code.as_deref();
        }
        BY_CODE
            .iter()
            .find(|(_, theme)| *theme == id)
            .map(|(code, _)| code.as_str())
    }
}
