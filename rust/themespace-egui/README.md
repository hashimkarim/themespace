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

Set `modes`, `themes`, `sliders` or `files` to `false` to leave that part of
the panel out. To theme your own widgets, use
`settings.colors(ui.visuals().dark_mode)` with `color32`.

egui draws only fonts an app has loaded, so a theme's font names are not
applied: load the files yourself, using the names in `settings.theme.fonts`.
"Solid menus" makes menus see-through; egui can't blur what's behind them.

Try it: `cargo run -p themespace-egui --example demo`
