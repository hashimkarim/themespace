use std::sync::{Arc, Mutex};

use themespace::Error;

/// An answer being fetched on a thread of its own, so drawing never waits.
#[derive(Clone, Debug)]
pub(crate) struct Waiting<T>(Arc<Mutex<Option<Result<T, Error>>>>);

impl<T: Send + 'static> Waiting<T> {
    pub fn start(
        ctx: &egui::Context,
        fetch: impl FnOnce() -> Result<T, Error> + Send + 'static,
    ) -> Self {
        let slot = Arc::new(Mutex::new(None));
        let (fill, ctx) = (slot.clone(), ctx.clone());
        std::thread::spawn(move || {
            let answer = fetch();
            *fill.lock().unwrap() = Some(answer);
            // egui may be asleep until the next click.
            ctx.request_repaint();
        });
        Self(slot)
    }

    /// The answer, once, when it's there.
    pub fn take(&self) -> Option<Result<T, Error>> {
        self.0.lock().unwrap().take()
    }
}
