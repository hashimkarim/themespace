//! Draws the panel without opening a window, to look at.
//! `cargo test --test pictures -- <folder>`
fn main() {
    #[cfg(target_os = "linux")]
    linux::run();
}

#[cfg(target_os = "linux")]
mod linux {
    use std::{cell::Cell, path::PathBuf, rc::Rc, sync::Arc, time::Duration};

    use gpui_kit::{
        AnyWindowHandle, AppContext as _, Bounds, Context, Entity, HeadlessAppContext, IntoElement,
        ParentElement as _, Pixels, Point, Render, Styled as _, Window, WindowBounds,
        WindowOptions,
        component::{ActiveTheme as _, Root},
        div, point, px, size,
        test::{TestQueryExt as _, TestWindowExt as _},
    };
    use themespace_gpui::{
        AppearancePanel, apply,
        themespace::{Appearance, Mode, Settings, Theme},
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

    struct Picture {
        cx: HeadlessAppContext,
        window: AnyWindowHandle,
        panel: Entity<AppearancePanel>,
        folder: PathBuf,
    }

    impl Picture {
        fn click(&mut self, label: &str) {
            self.click_at(label, |bounds| bounds.center());
        }
        fn click_beside(&mut self, label: &str, right: Pixels) {
            self.click_at(label, |b| point(b.right() + right, b.center().y));
        }
        fn click_at(&mut self, label: &str, at: impl Fn(Bounds<Pixels>) -> Point<Pixels>) {
            self.cx
                .update_window(self.window, |_, window, cx| {
                    window.render_frame(cx);
                    let at = at(window.find_by_label(label).bounds());
                    window.drag(at, at, cx);
                })
                .unwrap();
            self.settle();
        }
        fn settle(&mut self) {
            for _ in 0..4 {
                // Animations run on the test clock.
                self.cx.advance_clock(Duration::from_millis(400));
                self.cx.run_until_parked();
                self.cx
                    .update_window(self.window, |_, window, cx| window.render_frame(cx))
                    .unwrap();
            }
        }
        fn save(&mut self, name: &str) {
            let path = self.folder.join(format!("gpui-{name}.png"));
            let image = self.cx.capture_screenshot(self.window).expect("a picture");
            image.save(&path).unwrap();
            println!("{}", path.display());
        }
    }

    fn open(cx: HeadlessAppContext, folder: PathBuf, mode: Mode) -> Picture {
        let mut cx = cx;
        let slot = Rc::new(Cell::new(None));
        let opening = cx.update(|cx| {
            let mut settings = Settings::default();
            settings.mode = mode;
            settings.choose("afterglow");
            settings.choose_for("tideline", Appearance::Light);
            let sakura = Theme::shipped().iter().find(|t| t.id == "sakura");
            let mut mine = sakura.unwrap().clone();
            mine.id = "mine".to_owned();
            mine.name = "My blossom".to_owned();
            settings.insert(mine, None);
            settings.changes.contrast = Some(120.0);
            apply(settings, cx);
            let options = WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(Bounds {
                    origin: Point::default(),
                    size: size(px(760.), px(1180.)),
                })),
                show: false,
                ..Default::default()
            };
            let slot = slot.clone();
            cx.open_window(options, move |window, cx| {
                let panel = cx.new(|cx| AppearancePanel::new(window, cx));
                slot.set(Some(panel.clone()));
                let page = cx.new(|_| Page(panel));
                cx.new(|cx| Root::new(page, window, cx))
            })
        });
        cx.run_until_parked();
        let window = cx.foreground_executor().block_test(opening).unwrap();
        let mut picture = Picture {
            cx,
            window: window.into(),
            panel: slot.take().unwrap(),
            folder,
        };
        picture.settle();
        picture
    }

    pub fn run() {
        let folder = PathBuf::from(std::env::args().nth(1).expect("a folder"));
        let mut cx = HeadlessAppContext::with_platform(
            gpui_kit::platform::current_platform(true).text_system(),
            // None of gpui-kit's icons, as in an app that ships none.
            Arc::new(()),
            gpui_kit::platform::current_headless_renderer,
        );
        cx.update(gpui_kit::init);
        for (name, mode) in [("dark", Mode::Dark), ("light", Mode::Light)] {
            let mut picture = open(cx, folder.clone(), mode);
            picture.save(name);
            picture.click("More for My blossom");
            picture.save(&format!("{name}-menu"));
            picture.click("Edit");
            picture.save(&format!("{name}-edit"));
            // The swatch is just right of its code.
            picture.click_beside("Accent code", px(22.));
            picture.save(&format!("{name}-color"));
            picture.click_beside("Accent code", px(22.));
            picture.click("Cancel");
            picture.click("Add theme");
            picture.save(&format!("{name}-all"));
            picture.click("Mine");
            picture.save(&format!("{name}-mine"));
            // Nothing listens there.
            picture.panel.update(&mut picture.cx, |panel, _| {
                panel.server = "http://127.0.0.1:1".to_owned();
            });
            picture.click("Explore");
            picture.save(&format!("{name}-explore-failed"));
            cx = picture.cx;
            cx.update_window(picture.window, |_, window, _| window.remove_window())
                .unwrap();
        }
    }
}
