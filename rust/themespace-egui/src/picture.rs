//! The pictures on tiles and cards.
use std::f32::consts::{FRAC_PI_4, TAU};

use egui::{Color32, CornerRadius, Mesh, Painter, Pos2, Rect, Stroke, StrokeKind, Ui, Vec2, vec2};
use themespace::{Appearance, Colors, Theme, preview};

use crate::color32;

pub(crate) const CIRCLE: f32 = 56.0;

pub(crate) fn circle(painter: &Painter, rect: Rect, theme: &Theme, appearance: Appearance) {
    let Some(colors) = theme.colors(appearance) else {
        return;
    };
    const RINGS: u32 = 10;
    const STEPS: u32 = 40;
    let radius = rect.width() / 2.0;
    let at = |way: Vec2| {
        let [x, y] = [way.x, way.y].map(|v| f64::from(v) / 2.0 + 0.5);
        color32(preview::circle_at(&colors, appearance, x, y))
    };
    let mut mesh = Mesh::default();
    mesh.colored_vertex(rect.center(), at(Vec2::ZERO));
    // One ring past the edge fades out, so the edge is smooth.
    for ring in 1..=RINGS + 1 {
        let share = (ring.min(RINGS) as f32) / RINGS as f32;
        for step in 0..STEPS {
            let way = Vec2::angled(step as f32 / STEPS as f32 * TAU) * share;
            let (reach, color) = match ring > RINGS {
                true => (radius + 0.5, Color32::TRANSPARENT),
                false => ((radius - 0.5) * share, at(way)),
            };
            mesh.colored_vertex(rect.center() + way.normalized() * reach, color);
            let next = (step + 1) % STEPS;
            let outer = 1 + (ring - 1) * STEPS;
            if ring == 1 {
                mesh.add_triangle(0, outer + step, outer + next);
            } else {
                let inner = outer - STEPS;
                mesh.add_triangle(inner + step, outer + step, outer + next);
                mesh.add_triangle(inner + step, outer + next, inner + next);
            }
        }
    }
    painter.add(mesh);
    let (edge, strength) = preview::circle_edge(appearance);
    let line = color32(edge).gamma_multiply(strength as f32);
    painter.circle_stroke(rect.center(), radius - 0.5, Stroke::new(1.0, line));
}

/// An app wearing the colours. `clip` cuts it for the split System picture.
pub(crate) fn wireframe(painter: &Painter, rect: Rect, clip: Rect, colors: &Colors) {
    let painter = painter.with_clip_rect(clip.intersect(painter.clip_rect()));
    for block in preview::wireframe(colors) {
        let [x, y, w, h] = block.area;
        let min = rect.min + vec2(x, y) * rect.size();
        let area = Rect::from_min_size(min, vec2(w, h) * rect.size());
        let corners = CornerRadius::same(block.radius as u8);
        let fill = color32(block.color).gamma_multiply(block.alpha);
        painter.rect_filled(area, corners, fill);
        if block.outlined {
            let line = color32(preview::LINE.0).gamma_multiply(preview::LINE.1);
            painter.rect_stroke(area, corners, Stroke::new(1.0, line), StrokeKind::Inside);
        }
    }
}

/// The little sun or moon on a circle in use.
pub(crate) fn badge(painter: &Painter, center: Pos2, appearance: Appearance, ui: &Ui) {
    let visuals = ui.visuals();
    let (back, front) = (visuals.panel_fill, visuals.text_color());
    let edge = visuals.widgets.noninteractive.bg_stroke;
    painter.circle(center, 9.0, back, edge);
    match appearance {
        Appearance::Light => {
            painter.circle_filled(center, 2.6, front);
            for i in 0..8 {
                let way = Vec2::angled(i as f32 * FRAC_PI_4);
                let ray = [center + way * 4.2, center + way * 5.8];
                painter.line_segment(ray, Stroke::new(1.2, front));
            }
        }
        Appearance::Dark => {
            painter.circle_filled(center, 4.8, front);
            painter.circle_filled(center + vec2(2.4, -2.0), 3.9, back);
        }
    }
}
