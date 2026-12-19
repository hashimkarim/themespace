use std::ops::RangeInclusive;

use crate::{Style, style};

/// One slider of an appearance panel, so every toolkit's panel offers the
/// same choices in the same words.
#[derive(Clone, Debug)]
pub struct Control {
    pub label: &'static str,
    pub hint: &'static str,
    pub unit: &'static str,
    pub range: RangeInclusive<f64>,
    pub step: f64,
    get: fn(&Style) -> f64,
    set: fn(&mut Style, f64),
}

impl Control {
    pub fn get(&self, style: &Style) -> f64 {
        (self.get)(style)
    }

    /// Keeps the value on a step and within the range.
    pub fn set(&self, style: &mut Style, value: f64) {
        let value = (value / self.step).round() * self.step;
        (self.set)(style, value.clamp(*self.range.start(), *self.range.end()));
    }

    /// "100%", "14 px"
    pub fn text(&self, style: &Style) -> String {
        format!("{}{}", self.get(style), self.unit)
    }
}

macro_rules! control {
    ($field:ident, $label:literal, $hint:literal, $unit:literal, $range:expr, $step:literal) => {
        Control {
            label: $label,
            hint: $hint,
            unit: $unit,
            range: $range,
            step: $step,
            get: |s| s.$field,
            set: |s, v| s.$field = v,
        }
    };
}

/// The sliders, in the order to show them.
pub const CONTROLS: [Control; 6] = [
    control!(
        size,
        "Text size",
        "Menus, buttons and labels",
        " px",
        style::SIZE,
        1.0
    ),
    control!(
        code_size,
        "Code size",
        "Code and other fixed-width text",
        " px",
        style::CODE_SIZE,
        1.0
    ),
    control!(
        contrast,
        "Contrast",
        "How strongly text and borders stand out",
        "%",
        style::CONTRAST,
        5.0
    ),
    control!(
        glass,
        "Solid menus",
        "Lower lets what's behind a menu show through",
        "%",
        style::GLASS,
        5.0
    ),
    control!(
        radius,
        "Roundness",
        "Corners of buttons, menus and windows",
        " px",
        style::RADIUS,
        1.0
    ),
    control!(
        spacing,
        "Spacing",
        "Room around and between things",
        " px",
        style::SPACING,
        1.0
    ),
];
