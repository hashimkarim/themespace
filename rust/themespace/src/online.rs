//! Themes from [ThemeSpace](https://themespace.app). These calls wait for an
//! answer, so make them away from the thread that draws. They send only what
//! was typed: a code or a search.

use std::time::Duration;

use serde_json::Value;

use crate::{Error, Theme, read_code, show_code};

/// Where themes come from unless an app says otherwise.
pub const SERVER: &str = "https://themespace.app";

/// A theme and the code that stands for it.
#[derive(Clone, Debug, PartialEq)]
pub struct Found {
    pub theme: Theme,
    pub code: String,
}

/// The theme a code stands for.
pub fn by_code(server: &str, code: &str) -> Result<Found, Error> {
    let code = read_code(code).ok_or_else(|| Error("That isn't a theme code.".to_owned()))?;
    match get(server, &format!("/api/codes/{code}"), &[])? {
        Some(answer) => found(&answer).ok_or_else(unreadable),
        None => Err(Error(format!(
            "No theme has the code {}, or it's private.",
            show_code(&code)
        ))),
    }
}

/// The newest published themes that match a search, or the newest of all.
pub fn explore(server: &str, query: &str) -> Result<Vec<Found>, Error> {
    let query = query.trim();
    let wanted = [("q", query)];
    let wanted = if query.is_empty() { &[][..] } else { &wanted };
    let answer = get(server, "/api/themes", wanted)?.ok_or_else(unreadable)?;
    let list = answer["themes"].as_array().ok_or_else(unreadable)?;
    // One this version can't read doesn't hide the rest.
    Ok(list.iter().filter_map(found).collect())
}

fn found(entry: &Value) -> Option<Found> {
    Some(Found {
        theme: serde_json::from_value(entry["theme"].clone()).ok()?,
        code: read_code(entry["code"].as_str()?)?,
    })
}

fn unreadable() -> Error {
    Error("ThemeSpace sent something this app can't read. Try updating it.".to_owned())
}

fn get(server: &str, path: &str, query: &[(&str, &str)]) -> Result<Option<Value>, Error> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(15)))
        .max_redirects(0)
        .user_agent(concat!("themespace-rust/", env!("CARGO_PKG_VERSION")))
        .build()
        .into();
    let answer = agent
        .get(format!("{}{path}", server.trim_end_matches('/')))
        .query_pairs(query.iter().copied())
        .call();
    match answer {
        Ok(mut response) if response.status().is_success() => {
            let text = response.body_mut().read_to_string().map_err(|_| {
                Error("The connection to ThemeSpace was lost. Try again.".to_owned())
            })?;
            serde_json::from_str(&text)
                .map(Some)
                .map_err(|_| unreadable())
        }
        Err(ureq::Error::StatusCode(404)) => Ok(None),
        Err(ureq::Error::StatusCode(_)) | Ok(_) => Err(Error(
            "ThemeSpace couldn't answer just now. Try again in a minute.".to_owned(),
        )),
        Err(_) => Err(Error(
            "Couldn't reach ThemeSpace. Check your connection and try again.".to_owned(),
        )),
    }
}
