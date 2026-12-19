# themespace-egui

[ThemeSpace](https://themespace.app) themes for egui, and an appearance panel
you can drop into your settings.

```rust
use themespace_egui::{AppearancePanel, apply, themespace::Settings};

struct App {
    settings: Settings, // save and load it with serde
    panel: AppearancePanel,
}

impl App {
    fn new(ctx: &egui::Context, settings: Settings) -> Self {
        apply(ctx, &settings);
        Self { settings, panel: AppearancePanel::default() }
    }
    fn settings_page(&mut self, ui: &mut egui::Ui) {
        if self.panel.show(ui, &mut self.settings) {
            // Something changed and is already on screen. Save `self.settings`.
        }
    }
}
```

The panel shows six themes and the ones someone added or is using. "Add theme"
opens the rest: every theme that comes with the library, the person's own, and
what's published on themespace.app. It also takes a theme's code or its JSON.

Codes and Explore ask themespace.app, and only when someone uses them. Set
`online` to `false` to turn both off, or build without the crate's `online`
feature to leave the network code out.

Most themes are from
[Tinted Theming](https://github.com/tinted-theming/schemes), and the layout
follows [T3 Code](https://github.com/pingdotgg/t3code). Include the `themespace`
crate's `THIRD_PARTY_NOTICES.md` with your app.

Set `modes`, `themes`, `library` or `sliders` to `false` to leave that part of
the panel out. To theme your own widgets, use
`settings.colors(appearance)` with `color32`.

egui draws only fonts an app has loaded, so a theme's font names are not
applied: load the files yourself, using the names in
`settings.worn(appearance).fonts`.
"Solid menus" makes menus see-through; egui can't blur what's behind them.

Try it: `cargo run -p themespace-egui --example demo`
