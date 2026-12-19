use std::ops::RangeInclusive;

use serde::{Deserialize, Serialize};

use crate::{Appearance, Settings, Style, style};

/// One slider of an appearance panel, so every toolkit's panel offers the
/// same choices in the same words.
#[derive(Clone, Debug)]
pub struct Control {
    pub label: &'static str,
    pub hint: &'static str,
    pub unit: &'static str,
    pub range: RangeInclusive<f64>,
    pub step: f64,
    of_style: fn(&Style) -> f64,
    change: fn(&mut StyleChanges) -> &mut Option<f64>,
}

impl Control {
    /// The value in use: the person's, or else the theme's.
    pub fn get(&self, settings: &Settings, appearance: Appearance) -> f64 {
        (self.of_style)(&settings.worn(appearance).style)
    }

    /// Keeps the value on a step and within the range.
    pub fn set(&self, settings: &mut Settings, value: f64) {
        let value = (value / self.step).round() * self.step;
        *(self.change)(&mut settings.changes) =
            Some(value.clamp(*self.range.start(), *self.range.end()));
    }

    /// Whether the person moved it.
    pub fn is_changed(&self, settings: &Settings) -> bool {
        (self.change)(&mut settings.changes.clone()).is_some()
    }

    /// Goes back to what the theme says.
    pub fn reset(&self, settings: &mut Settings) {
        *(self.change)(&mut settings.changes) = None;
    }

    /// "100%", "14 px"
    pub fn text(&self, settings: &Settings, appearance: Appearance) -> String {
        format!("{}{}", self.get(settings, appearance), self.unit)
    }
}

macro_rules! controls {
    ($($field:ident, $label:literal, $hint:literal, $unit:literal, $range:ident, $step:literal;)*) => {
        /// What the sliders changed. Anything left alone follows the theme.
        #[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
        #[serde(default)]
        pub struct StyleChanges {
            $(
                #[doc = $hint]
                #[serde(skip_serializing_if = "Option::is_none")]
                pub $field: Option<f64>,
            )*
        }

        impl StyleChanges {
            pub(crate) fn apply(&self, style: &mut Style) {
                $(if let Some(value) = self.$field.filter(|v| v.is_finite()) {
                    style.$field = value.clamp(*style::$range.start(), *style::$range.end());
                })*
            }
        }

        /// The sliders, in the order to show them.
        pub const CONTROLS: [Control; 6] = [$(Control {
            label: $label,
            hint: $hint,
            unit: $unit,
            range: style::$range,
            step: $step,
            of_style: |s| s.$field,
            change: |c| &mut c.$field,
        },)*];
    };
}

controls! {
    size, "Text size", "Menus, buttons and labels", " px", SIZE, 1.0;
    code_size, "Code size", "Code and other fixed-width text", " px", CODE_SIZE, 1.0;
    contrast, "Contrast", "How strongly text and borders stand out", "%", CONTRAST, 5.0;
    glass, "Menu opacity", "Lower lets what's behind a menu show through", "%", GLASS, 5.0;
    radius, "Roundness", "Corners of buttons, menus and windows", " px", RADIUS, 1.0;
    spacing, "Spacing", "Room around and between things", " px", SPACING, 1.0;
}
