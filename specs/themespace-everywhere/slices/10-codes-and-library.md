# 10 Theme codes, and a theme library in the panels

**Unlocks:** adding a theme takes five letters instead of a page of JSON, and
the Rust panels offer hundreds of themes laid out like T3 Code's theme
settings. Asked for on 2026-12-19: "try to HEAVILY take inspo from T3 code's
UI", "an import hash", "a MASSIVE assortment of themes … show like 6ish
default ones. your own themes after and have an add a theme button … tabs
like all … mine. explore etc".

## Codes

- Five letters from `BCDFGHJKLMNPQRSTVWXYZ`: no digits and no vowels, so
  nothing looks alike and no words appear. 21⁵ is about 4 million. Case,
  spaces and dashes are ignored on input. Readers accept 5 to 8 letters, so
  codes can grow.
- **Made from the theme.** SHA-256 of the theme's canonical JSON
  (`JSON.stringify(parseTheme(theme))`). The same theme always has the same
  code, and an edited theme has another. If a different theme already has the
  code, the next attempt's hash is used.
- **A code never changes meaning.** It points at a stored copy, so a later
  version of the theme gets its own code.
- **A code isn't a secret.** Four million can be guessed through. Wherever one
  is made for an unpublished theme, the page says anyone with it can open the
  theme.
- Themes shipped with ThemeSpace (starters and catalogue) have fixed codes,
  generated into the Rust crate, so they work offline. Changing a shipped
  theme changes its code: keep the old version readable if it was released.
- Publishing gives a code. A signed-in person can get one for a theme that
  isn't published. Reading one needs no account.

`GET /api/codes/<code>` → `{ code, theme }`, or 404.
`POST /api/codes` with a theme (signed in, same origin) → `{ code }`.
`GET /api/themes?q=<text>` searches names and authors; each entry has `code`.
`/themes/<code>` opens the theme. The CLI takes a code anywhere it takes a
theme.

## The catalogue

`web/data/catalog.json`: the base16 schemes from tinted-theming/schemes (MIT,
credited), converted by `web/scripts/catalog.ts` from a pinned commit. A
scheme with a light and a dark version becomes one theme. Schemes ThemeSpace
already ships are left out, and so are ones whose text can't reach 4.5:1 on
their own background. Each keeps its author.

Today only the Rust libraries and codes use it. The website's Explore page
still shows starters and published themes.

## The panels (egui and GPUI, same behaviour)

Laid out after T3 Code's Appearance settings (MIT):

1. **Appearance**: three picture tiles, System (split), Light, Dark, wearing
   the themes in use.
2. **Theme**: the 6 featured themes, then the person's own. A card has a light
   and a dark circle; a circle uses the theme for that appearance only, the
   card for both. A card's menu: make a copy, copy code, copy as JSON, and
   for your own themes edit and remove.
3. **Create theme**: name and the eight colours for light and dark, with a
   picture. It starts from the themes in use.
4. **Add theme**: a box that takes a code or a theme's JSON, search, and the
   tabs **All** (everything in the library plus yours), **Mine** (yours) and
   **Explore** (published on ThemeSpace).
5. Sliders, each with its own reset. They belong to the app, not the theme:
   until one is moved the theme decides, and afterwards it stays put when the
   theme changes.

A theme with only a light or only a dark version takes that half and leaves
the other as it was (slice 09 used it for both).

`Settings` therefore holds a light theme, a dark theme, the slider changes and
the added themes.

**Network.** The core crate has none unless its `online` feature is on. The
panels turn it on by default; an app can drop the feature, or set
`panel.online = false`. Nothing is requested until someone opens Explore or
enters a code that isn't in the library. Requests never run on the UI thread.
The server address is a field, so tests use a local one.

"Mine" means themes added to this app. Accounts come later (slice 04/07).

## Prove first

A code made on the site resolves there and in Rust to the same theme.

## Verify

- Web: unit tests for codes and catalogue; `test:api` and `test:production`
  for the routes; look at the pages.
- Rust: `cargo test` in both workspaces, with a local server for `online`.
- Pictures of every state: main, All, Mine empty, Explore with results,
  loading and failing, a bad code, the editor; fresh eyes on them.

## Seen and left

Two reviewing agents looked at every picture. Left as they are:

- Explore's cards have no menu until the theme is added; a click uses it, as on
  the other tabs.
- GPUI's colour picker covers the rows below it and wraps one swatch. Both come
  from gpui-kit.
- GPUI has no Spacing slider, because gpui-kit has no app-wide spacing.
- Reset, sliders and hex fields follow each toolkit's own look.
