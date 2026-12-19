//! Small pictures of a theme, drawn the same by every toolkit. Their design
//! comes from T3 Code's theme settings (MIT, https://github.com/pingdotgg/t3code).

use crate::{Appearance, Color, Colors};

/// A round swatch `size` pixels wide, as straight (not premultiplied) RGBA
/// rows: the background with its accents glowing in from the edges.
pub fn circle(colors: &Colors, appearance: Appearance, size: usize) -> Vec<u8> {
    let dark = appearance == Appearance::Dark;
    let base = colors.background.mix(
        if dark {
            Color::hex(0x09090b)
        } else {
            Color::hex(0xffffff)
        },
        0.2,
    );
    let (main, other, middle) = if dark {
        ((0.28, 0.78), (0.82, 0.18), 0.62)
    } else {
        ((0.72, 0.22), (0.18, 0.82), 0.72)
    };
    let (edge, edge_alpha) = if dark {
        (Color::hex(0xffffff), 0.14)
    } else {
        (Color::hex(0x000000), 0.10)
    };
    let far = |(x, y): (f64, f64)| x.max(1.0 - x).hypot(y.max(1.0 - y));
    // Strength at a distance, from stops.
    let fade = |at: f64, stops: &[(f64, f64)]| {
        for pair in stops.windows(2) {
            let ((from, a), (to, b)) = (pair[0], pair[1]);
            if at <= to {
                return a + (b - a) * ((at - from) / (to - from)).clamp(0.0, 1.0);
            }
        }
        0.0
    };
    let mut out = Vec::with_capacity(size * size * 4);
    let width = size as f64;
    let radius = width / 2.0;
    for row in 0..size {
        for column in 0..size {
            let (x, y) = (column as f64 + 0.5, row as f64 + 0.5);
            let from_middle = (x - radius).hypot(y - radius);
            let distance =
                |(cx, cy): (f64, f64)| (x / width - cx).hypot(y / width - cy) / far((cx, cy));
            let glow = fade(distance(other), &[(0.0, 0.45), (0.55, 0.0)]);
            let light = fade(distance(main), &[(0.0, 1.0), (0.28, middle), (0.58, 0.0)]);
            let mut color = base.mix(colors.accent2, glow).mix(colors.accent, light);
            let line = (from_middle - (radius - 1.5)).clamp(0.0, 1.0);
            color = color.mix(edge, line * edge_alpha);
            let inside = (radius - from_middle + 0.5).clamp(0.0, 1.0);
            out.extend([color.r, color.g, color.b, (inside * 255.0).round() as u8]);
        }
    }
    out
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
        line([0.27, 0.28, 0.34, 0.05]),
        line([0.27, 0.38, 0.26, 0.05]),
        panel([0.26, 0.77, 0.68, 0.15], 4.0),
        line([0.29, 0.825, 0.22, 0.04]),
        block([0.86, 0.80, 0.055, 0.09], c.accent, 4.0),
        panel([0.75, 0.08, 0.20, 0.46], 4.0),
    ];
    for (row, color) in [c.success, c.accent, c.warning].into_iter().enumerate() {
        let top = 0.15 + row as f32 * 0.13;
        out.push(block([0.775, top, 0.022, 0.04], color, 2.0));
        out.push(line([0.815, top, 0.10, 0.04]));
    }
    out
}
