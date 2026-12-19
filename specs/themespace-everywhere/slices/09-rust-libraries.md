# 09 Rust libraries for egui and GPUI

**Unlocks:** native Rust apps get ThemeSpace themes and the same kind of
drop-in appearance panel as web apps (slice 08). The owner asked for these on
2026-12-19, "other than just the web frameworks". It replaces the earlier
"native platforms share the JSON format, not the UI".

## Shape

A Cargo workspace in `rust/` with three crates:

| Crate | Holds | Depends on |
| --- | --- | --- |
| `themespace` | The theme format: read, check, resolve colours, write; the built-in themes; `Appearance` settings an app saves. No UI, no network, no file access. | serde, serde_json |
| `themespace-egui` | `apply(ctx, &settings)` and `AppearancePanel`, an egui widget | `themespace`, `egui` 0.38 |
| `themespace-gpui` | `apply(&settings, cx)` and `AppearancePanel`, a GPUI view | `themespace`, `gpui-kit` 1 |

GPUI support targets **gpui-kit** (gpui-component's theme), because that's
what the owner's GPUI apps use. Plain GPUI has no theme system; those apps can
read colours from `themespace` directly.

## Contract

- **Same colours as the website, to the digit.** `web/lib/theme.ts` owns the
  colour maths. A script writes every built-in theme, its resolved colours in
  both appearances, and several contrast levels to a fixture; the Rust crate
  must match it exactly. The script also writes the built-in themes the crate
  ships. A web test fails when the files are out of date.
- **Same rules as `parseTheme`.** What the website refuses, the crate refuses,
  with the same limits (`docs/theme-format.md`). Unknown fields are dropped.
- **Settings an app saves:** the theme in use, system/light/dark, and the
  themes the person added. It is one serde value; the app decides where it
  goes.
- **The panel:** system/light/dark, the theme list, contrast, glass, radius,
  spacing (egui only: gpui-kit has no app-wide spacing), interface and code
  text size, import (paste theme JSON), export
  (copy theme JSON), and a link to ThemeSpace. It reports changes; the app
  saves them. Each section can be turned off.
- **Fonts:** GPUI uses a named family if it's installed. egui draws only fonts
  the app loads as bytes and panics on an unknown family, so `themespace-egui`
  applies sizes and leaves families to the app.
- **Motion isn't applied** in GPUI; gpui-kit has no setting for it.
- **No accounts.** The account option of slice 08 comes later, if wanted.

## Prove first

The fixture match, before any UI. Then that each crate applies a theme in a
headless render.

## Verify

- `cargo test` in `rust/`: fixtures, refusals, round trip, panel behaviour.
- Pictures without opening windows on the owner's desktop: `egui_kittest` for
  egui and gpui-kit's `test-support` for GPUI. Look at the rendered panel,
  dark and light.
- Each crate has an example app the owner can run.

## Warnings

- Builds are big. Keep the target directory off the nearly full
  `/mnt/shared` and cap the jobs.
- Needs the `contrast`, `glass` and `codeSize` fields from
  `feat/theme-controls`.
- The names `themespace`, `themespace-egui` and `themespace-gpui` were free on
  crates.io on 2026-12-19. Publishing needs the owner's yes.
