//! The pictures on tiles and cards.
use std::{collections::HashMap, sync::Arc};

use gpui_kit::{
    App, Div, IntoElement, ParentElement as _, RenderImage, Styled as _,
    component::{ActiveTheme as _, Icon, Sizable as _},
    div, img, px, relative,
};
use image::{Frame, RgbaImage};
use themespace::{Appearance, Color, Colors, Theme, preview};

use crate::hsla;

pub(crate) const CIRCLE: f32 = 56.0;

/// Round swatches, kept because GPUI draws them from pixels.
#[derive(Default)]
pub(crate) struct Circles(HashMap<(Appearance, [u32; 3]), Arc<RenderImage>>);

impl Circles {
    pub fn get(&mut self, theme: &Theme, appearance: Appearance) -> Option<Arc<RenderImage>> {
        let colors = theme.colors(appearance)?;
        let key = [colors.background, colors.accent, colors.accent2].map(Color::to_u32);
        let image = self
            .0
            .entry((appearance, key))
            .or_insert_with(|| Arc::new(circle(&colors, appearance)));
        Some(image.clone())
    }

    /// Frees them, here and on the graphics card.
    pub fn clear(&mut self, cx: &mut App) {
        for (_, image) in self.0.drain() {
            cx.drop_image(image, None);
        }
    }
}

fn circle(colors: &Colors, appearance: Appearance) -> RenderImage {
    // Twice the size, so it stays sharp on dense screens.
    let size = CIRCLE as u32 * 2;
    let radius = f64::from(size) / 2.0;
    let (edge, strength) = preview::circle_edge(appearance);
    let pixels = RgbaImage::from_fn(size, size, |column, row| {
        let (x, y) = (f64::from(column) + 0.5, f64::from(row) + 0.5);
        let from_middle = (x - radius).hypot(y - radius);
        let line = (from_middle - (radius - 2.0)).clamp(0.0, 1.0) * strength;
        let at = |v| v / f64::from(size);
        let color = preview::circle_at(colors, appearance, at(x), at(y)).mix(edge, line);
        let inside = (radius - from_middle + 0.5).clamp(0.0, 1.0);
        // GPUI takes blue first.
        image::Rgba([color.b, color.g, color.r, (inside * 255.0).round() as u8])
    });
    RenderImage::new(vec![Frame::new(pixels)])
}

pub(crate) fn circle_image(image: Arc<RenderImage>) -> impl IntoElement {
    img(image).size(px(CIRCLE))
}

/// An app wearing the colours, filling the `width` by `height` it's given.
pub(crate) fn wireframe(colors: &Colors, width: f32, height: f32) -> Div {
    let line = hsla(preview::LINE.0).opacity(preview::LINE.1);
    div()
        .relative()
        .flex_none()
        .w(px(width))
        .h(px(height))
        .overflow_hidden()
        .children(preview::wireframe(colors).into_iter().map(|block| {
            let [x, y, w, h] = block.area;
            let shape = div()
                .absolute()
                .left(relative(x))
                .top(relative(y))
                .w(relative(w))
                .h(relative(h))
                .rounded(px(block.radius))
                .bg(hsla(block.color).opacity(block.alpha));
            match block.outlined {
                true => shape.border_1().border_color(line),
                false => shape,
            }
        }))
}

/// Around a circle in use.
pub(crate) fn ring(cx: &App) -> Div {
    div()
        .absolute()
        .inset(px(-2.))
        .rounded_full()
        .border_2()
        .border_color(cx.theme().ring)
}

// Drawn from here, because an app may not ship gpui-kit's icons.
pub(crate) fn dots() -> Icon {
    Icon::default().data(br#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>"#)
}

pub(crate) fn loader() -> Icon {
    Icon::default().data(br#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-6.2-8.6"/></svg>"#)
}

/// The little sun or moon on a circle in use.
pub(crate) fn badge(appearance: Appearance, cx: &App) -> impl IntoElement {
    let shape: &[u8] = match appearance {
        Appearance::Light => br#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>"#,
        Appearance::Dark => br#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>"#,
    };
    div()
        .absolute()
        .right_0()
        .bottom_0()
        .size(px(19.))
        .flex()
        .items_center()
        .justify_center()
        .rounded_full()
        .border_1()
        .border_color(cx.theme().border)
        .bg(cx.theme().background)
        .text_color(cx.theme().foreground)
        .child(Icon::default().data(shape).with_size(px(12.)))
}
