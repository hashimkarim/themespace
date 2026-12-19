//! Draws the panel without opening a window, to look at.
//! `cargo test --test pictures -- <folder>`
fn main() {
    #[cfg(target_os = "linux")]
    linux::run();
}

#[cfg(target_os = "linux")]
mod linux {
    use std::{path::PathBuf, sync::Arc, time::Duration};

    use gpui_kit::{
        AppContext as _, Bounds, Context, Entity, HeadlessAppContext, IntoElement,
        ParentElement as _, Point, Render, Styled as _, Window, WindowBounds, WindowOptions,
        component::{ActiveTheme as _, Root},
        div, px, size,
        test::TestWindowExt as _,
    };
    use themespace_gpui::{
        AppearancePanel, apply,
        themespace::{Mode, Settings},
    };

    struct Page(Entity<AppearancePanel>);
    impl Render for Page {
        fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
            div()
                .size_full()
                .p(px(20.))
                .bg(cx.theme().background)
                .child(self.0.clone())
        }
    }

    pub fn run() {
        let folder = PathBuf::from(std::env::args().nth(1).expect("a folder"));
        let mut cx = HeadlessAppContext::with_platform(
            gpui_kit::platform::current_platform(true).text_system(),
            Arc::new(gpui_kit::assets::AllAssets),
            gpui_kit::platform::current_headless_renderer,
        );
        cx.update(gpui_kit::init);
        for (name, mode, theme) in [
            ("dark", Mode::Dark, "comfy"),
            ("light", Mode::Light, "rose-pine"),
        ] {
            let opening = cx.update(|cx| {
                let mut settings = Settings {
                    mode,
                    ..Settings::default()
                };
                settings.choose(theme);
                apply(settings, cx);
                let options = WindowOptions {
                    window_bounds: Some(WindowBounds::Windowed(Bounds {
                        origin: Point::default(),
                        size: size(px(760.), px(1080.)),
                    })),
                    show: false,
                    ..Default::default()
                };
                cx.open_window(options, |window, cx| {
                    let panel = cx.new(|cx| AppearancePanel::new(window, cx));
                    let page = cx.new(|_| Page(panel));
                    cx.new(|cx| Root::new(page, window, cx))
                })
            });
            cx.run_until_parked();
            let window = cx.foreground_executor().block_test(opening).unwrap();
            for _ in 0..4 {
                // Animations run on the test clock.
                cx.advance_clock(Duration::from_millis(400));
                cx.run_until_parked();
                cx.update_window(window.into(), |_, window, cx| window.render_frame(cx))
                    .unwrap();
            }
            let path = folder.join(format!("gpui-{name}.png"));
            let image = cx.capture_screenshot(window.into()).expect("a picture");
            image.save(&path).unwrap();
            println!("{}", path.display());
            cx.update_window(window.into(), |_, window, _| window.remove_window())
                .unwrap();
        }
    }
}
