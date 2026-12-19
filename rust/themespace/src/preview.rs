//! Small pictures of a theme, drawn the same by every toolkit. Their design
//! comes from T3 Code's theme settings (MIT, https://github.com/pingdotgg/t3code).

use crate::{Appearance, Color, Colors};

/// The colour of a round swatch at a point, where the circle touches 0 and 1:
/// the background, with the theme's accents glowing in from the edges.
pub fn circle_at(c: &Colors, appearance: Appearance, x: f64, y: f64) -> Color {
    let dark = appearance == Appearance::Dark;
    let (toward, main, other, middle) = if dark {
        (Color::hex(0x09090b), (0.28, 0.78), (0.82, 0.18), 0.62)
    } else {
        (Color::hex(0xffffff), (0.72, 0.22), (0.18, 0.82), 0.72)
    };
    // 0 at a glow's middle, 1 at the corner farthest from it.
    let distance =
        |(cx, cy): (f64, f64)| (x - cx).hypot(y - cy) / cx.max(1.0 - cx).hypot(cy.max(1.0 - cy));
    let between = |at: f64, (from, a): (f64, f64), (to, b): (f64, f64)| {
        a + (b - a) * ((at - from) / (to - from)).clamp(0.0, 1.0)
    };
    let glow = between(distance(other), (0.0, 0.45), (0.55, 0.0));
    let near = distance(main);
    let light = if near < 0.28 {
        between(near, (0.0, 1.0), (0.28, middle))
    } else {
        between(near, (0.28, middle), (0.58, 0.0))
    };
    c.background
        .mix(toward, 0.2)
        .mix(c.accent2, glow)
        .mix(c.accent, light)
}

/// The fine line around a swatch: its colour and strength.
pub fn circle_edge(appearance: Appearance) -> (Color, f64) {
    match appearance {
        Appearance::Dark => (Color::hex(0xffffff), 0.14),
        Appearance::Light => (Color::hex(0x000000), 0.10),
    }
}

/// One rectangle of a [`wireframe`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Block {
    /// Left, top, width and height, each from 0 to 1 of the picture.
    pub area: [f32; 4],
    pub color: Color,
    pub alpha: f32,
    /// Corner radius, in pixels.
    pub radius: f32,
    pub outlined: bool,
}

/// Lines and outlines in a [`wireframe`]: grey enough for any theme.
pub const LINE: (Color, f32) = (Color::hex(0x7f7f7f), 0.25);

/// A picture of an app wearing the theme, back to front.
pub fn wireframe(c: &Colors) -> Vec<Block> {
    let block = |area, color, radius| Block {
        area,
        color,
        alpha: 1.0,
        radius,
        outlined: false,
    };
    let panel = |area, radius| Block {
        outlined: true,
        ..block(area, c.surface, radius)
    };
    let line = |area| Block {
        alpha: LINE.1,
        ..block(area, LINE.0, 2.0)
    };
    let mut out = vec![
        block([0.0, 0.0, 1.0, 1.0], c.background, 0.0),
        block([0.0, 0.0, 0.22, 1.0], c.surface, 0.0),
        block([0.03, 0.08, 0.16, 0.08], c.elevated, 3.0),
        block([0.03, 0.22, 0.16, 0.07], c.selection, 3.0),
        block([0.03, 0.32, 0.16, 0.07], c.hover, 3.0),
        block([0.03, 0.42, 0.16, 0.07], c.hover, 3.0),
        block([0.48, 0.11, 0.24, 0.09], c.selection, 4.0),
        block([0.27, 0.28, 0.34, 0.045], c.foreground, 2.0),
        block([0.27, 0.38, 0.26, 0.045], c.muted, 2.0),
        panel([0.26, 0.77, 0.68, 0.15], 4.0),
        line([0.29, 0.825, 0.22, 0.04]),
        block([0.86, 0.80, 0.055, 0.09], c.accent, 4.0),
        panel([0.75, 0.08, 0.20, 0.46], 4.0),
    ];
    for (row, color) in [c.success, c.warning, c.error].into_iter().enumerate() {
        let top = 0.15 + row as f32 * 0.13;
        out.push(block([0.775, top, 0.022, 0.04], color, 2.0));
        out.push(line([0.815, top, 0.10, 0.04]));
    }
    out
}
