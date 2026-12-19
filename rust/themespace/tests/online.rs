use std::{
    io::{BufRead as _, BufReader, Write as _},
    net::TcpListener,
    thread,
};

use themespace::{Settings, Theme, online};

/// A server that gives each answer once and returns what it was asked.
fn server(answers: Vec<(u16, String)>) -> (String, thread::JoinHandle<Vec<String>>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = format!("http://{}", listener.local_addr().unwrap());
    let asked = thread::spawn(move || {
        answers
            .into_iter()
            .map(|(status, body)| {
                let (mut stream, _) = listener.accept().unwrap();
                let mut lines = BufReader::new(stream.try_clone().unwrap()).lines();
                let first = lines.next().unwrap().unwrap();
                while !lines.next().unwrap().unwrap().is_empty() {}
                write!(
                    stream,
                    "HTTP/1.1 {status} x\r\nContent-Length: {}\r\nConnection: close\r\nLocation: http://127.0.0.1:1/\r\n\r\n{body}",
                    body.len()
                )
                .unwrap();
                first.split(' ').nth(1).unwrap().to_owned()
            })
            .collect()
    });
    (address, asked)
}

fn entry(theme: &Theme) -> String {
    format!(r#"{{"code":"SHJLK","theme":{}}}"#, theme.to_json())
}

#[test]
fn a_code_brings_its_theme() {
    let nord = Theme::by_code(Settings::default().code("nord").unwrap()).unwrap();
    let (address, asked) = server(vec![
        (200, entry(nord)),
        (404, r#"{"error":"no"}"#.to_owned()),
        (503, "{}".to_owned()),
        (302, String::new()),
        (200, "<html>".to_owned()),
    ]);
    let found = online::by_code(&address, "shj-lk").unwrap();
    assert_eq!((found.theme, found.code.as_str()), (nord.clone(), "SHJLK"));
    let refused = || online::by_code(&address, "SHJLK").unwrap_err().to_string();
    assert_eq!(refused(), "No theme has the code SHJLK, or it's private.");
    assert!(refused().contains("couldn't answer"));
    assert!(
        refused().contains("couldn't answer"),
        "never follows a redirect"
    );
    assert!(refused().contains("can't read"));
    assert!(online::by_code(&address, "not a code").is_err());
    assert_eq!(
        asked.join().unwrap(),
        ["/api/codes/SHJLK"; 5],
        "nothing sent for a bad code"
    );
    assert!(refused().contains("Couldn't reach"));
}

#[test]
fn explore_skips_what_it_cannot_read() {
    let nord = &Theme::built_in()[10];
    let list = format!(
        r#"{{"themes":[{{"code":"SHJLK","theme":{{}}}},{}]}}"#,
        entry(nord)
    );
    let (address, asked) = server(vec![(200, list.clone()), (200, list)]);
    let found = online::explore(&address, "").unwrap();
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].theme, *nord);
    online::explore(&address, " ros\u{e9} & co ").unwrap();
    assert_eq!(
        asked.join().unwrap(),
        ["/api/themes", "/api/themes?q=ros%C3%A9%20%26%20co"]
    );
}
