# themespace-gpui

[ThemeSpace](https://themespace.app) themes for GPUI apps built with
[gpui-kit](https://gpui-kit.com) 1, and an appearance panel you can drop into
your settings.

```rust,no_run
use gpui_kit::{App, AppContext as _, Entity, Window};
use themespace_gpui::{AppearancePanel, Changed, themespace::Settings};

fn start(saved: Option<Settings>, cx: &mut App) {
    gpui_kit::init(cx);
    themespace_gpui::apply(saved.unwrap_or_default(), cx);
}

// Once for each window, so "System" follows the computer:
//     themespace_gpui::follow_system(window, cx);

fn panel(window: &mut Window, cx: &mut App) -> Entity<AppearancePanel> {
    let panel = cx.new(|cx| AppearancePanel::new(window, cx));
    cx.subscribe(&panel, |_, _: &Changed, cx| {
        // It's already on screen. Save this with serde:
        let _settings = themespace_gpui::settings(cx);
    })
    .detach();
    panel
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
the panel out. Every gpui-kit component picks up the theme by itself; read
`cx.theme()` for your own elements.

A theme's fonts are used when they're installed, and the app's own otherwise.
gpui-kit has no app-wide spacing or single transition time, so a theme's
spacing and motion aren't applied. "Solid menus" makes menus see-through; what's
behind them isn't blurred.

To use a GPUI app without gpui-kit, take the colours from the `themespace`
crate directly.

Try it, from this folder: `cargo run --example demo`
