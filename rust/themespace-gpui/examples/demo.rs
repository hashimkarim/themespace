//! `cargo run --example demo`. Changes last until it closes.
use gpui_kit::{
    App, AppContext as _, Context, Entity, InteractiveElement as _, IntoElement,
    ParentElement as _, Render, StatefulInteractiveElement as _, Styled as _, Window,
    WindowOptions,
    component::{ActiveTheme as _, Root},
    div, px,
};
use themespace_gpui::{AppearancePanel, apply, follow_system, themespace::Settings};

struct Demo(Entity<AppearancePanel>);

impl Render for Demo {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        div()
            .id("demo")
            .size_full()
            .overflow_y_scroll()
            .p(px(20.))
            .bg(cx.theme().background)
            .child(self.0.clone())
    }
}

fn main() {
    gpui_kit::application().run(|cx: &mut App| {
        gpui_kit::init(cx);
        apply(Settings::default(), cx);
        cx.open_window(WindowOptions::default(), |window, cx| {
            follow_system(window, cx);
            let panel = cx.new(|cx| AppearancePanel::new(window, cx));
            let demo = cx.new(|_| Demo(panel));
            cx.new(|cx| Root::new(demo, window, cx))
        })
        .detach();
    });
}
