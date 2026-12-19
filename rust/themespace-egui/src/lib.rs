#![doc = include_str!("../README.md")]

mod panel;
mod style;

pub use panel::AppearancePanel;
pub use style::{apply, color32, style_for};
pub use themespace;
