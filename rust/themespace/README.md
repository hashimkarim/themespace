# themespace

Reads [ThemeSpace](https://themespace.app) themes and works out every colour
they define. Hundreds of themes come with it. It has no UI; for a ready-made
appearance panel, use `themespace-egui` or `themespace-gpui`.

```rust
use themespace::{Appearance, Settings, Theme};

// What someone chose in your app: save it with serde.
let mut settings = Settings::default();
settings.choose("nord");
settings.choose_for("rose-pine", Appearance::Light);
let colors = settings.colors(Appearance::Dark);
assert_eq!(colors.background.to_string(), "#2e3440");

// Every theme has a short code to share. Case and dashes don't matter.
let code = settings.code("nord").unwrap();
assert_eq!(Theme::by_code(code).unwrap().name, "Nord");

let saved = serde_json::to_string(&settings).unwrap();
assert_eq!(serde_json::from_str::<Settings>(&saved).unwrap(), settings);
```

`Theme::from_json` refuses what the website refuses, with a message you can
show. Theme files can come from anyone, so load them through it.

A theme with a light and a dark half is used for both. A dark-only one leaves
the light choice alone.

## Themes from the website

Without the `online` feature the library makes no network requests, and knows
only the codes of the themes it ships. With it, `online::by_code` and
`online::explore` ask themespace.app. They block, so call them off the UI
thread.

## Where the themes come from

The website's `web/lib/theme.ts` owns the format and the colour maths. The
files in `data/` and `tests/fixtures/` are written from it by
`npm run rust:fixtures` in `web/`; don't edit them.

Most themes are schemes from
[Tinted Theming](https://github.com/tinted-theming/schemes), under the MIT
license. The theme pictures follow [T3 Code](https://github.com/pingdotgg/t3code)'s,
also MIT. Include `THIRD_PARTY_NOTICES.md` with your app.
