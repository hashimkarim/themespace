# themespace

Reads [ThemeSpace](https://themespace.app) themes and works out every colour
they define. It has no UI and makes no network requests. For a ready-made
appearance panel, use `themespace-egui` or `themespace-gpui`.

```rust
use themespace::{Appearance, Settings, Theme};

// A theme exported from ThemeSpace, or one of the built-in ones.
let nord = Theme::built_in().iter().find(|t| t.id == "nord").unwrap();
let colors = nord.colors(Appearance::Dark).unwrap();
assert_eq!(colors.background.to_string(), "#2e3440");

// What someone chose in your app: save it with serde.
let settings = Settings::default();
let saved = serde_json::to_string(&settings).unwrap();
assert_eq!(serde_json::from_str::<Settings>(&saved).unwrap(), settings);
```

`Theme::from_json` refuses what the website refuses, with a message you can
show. Theme files can come from anyone, so load them through it.

The website's `web/lib/theme.ts` owns the format and the colour maths. The
files in `data/` and `tests/fixtures/` are written from it by
`npm run rust:fixtures` in `web/`; don't edit them.
