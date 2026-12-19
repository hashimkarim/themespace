//! `cargo run -p themespace-egui --example demo`
use eframe::egui;
use themespace_egui::{AppearancePanel, apply, themespace::Settings};

#[derive(Default)]
struct Demo {
    settings: Settings,
    panel: AppearancePanel,
}

impl Demo {
    fn new(cc: &eframe::CreationContext<'_>) -> Self {
        let settings: Settings = cc
            .storage
            .and_then(|s| serde_json::from_str(&s.get_string("appearance")?).ok())
            .unwrap_or_default();
        apply(&cc.egui_ctx, &settings);
        Self {
            settings,
            ..Self::default()
        }
    }
}

impl eframe::App for Demo {
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        egui::CentralPanel::default().show(ui, |ui| {
            egui::ScrollArea::vertical().show(ui, |ui| {
                // eframe calls `save` below by itself, so the answer isn't needed.
                self.panel.show(ui, &mut self.settings);
            });
        });
    }
    fn save(&mut self, storage: &mut dyn eframe::Storage) {
        storage.set_string("appearance", serde_json::to_string(&self.settings).unwrap());
    }
}

fn main() -> eframe::Result {
    eframe::run_native(
        "ThemeSpace demo",
        eframe::NativeOptions::default(),
        Box::new(|cc| Ok(Box::new(Demo::new(cc)))),
    )
}
