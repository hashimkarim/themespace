# The theme panel for React

Asked for on 2026-12-19: "we still gotta work on the typescript react libraries
UI". Read as: React components an app drops into its settings page, doing what
the egui and GPUI panels do, in the same words and layout. Slice 08's web
component can wrap the same core later.

## The package

`js/`, published later as `@themespace/react`:

| Import | Holds |
|---|---|
| `@themespace/react/core` | Everything without React: settings, the theme store, looking up codes, CSS variables |
| `@themespace/react` | `ThemeSpaceProvider`, `useThemeSpace`, `AppearancePanel` |
| `@themespace/react/styles.css` | The panel's styles |

React 18 or later is a peer dependency. There are no others, so it fits beside
any UI kit. Theme rules (reading files, colours, codes, variable names) are
imported from `web/lib` and bundled, as the CLI does: one implementation.

## Behaviour

- **The panel does what slice 10 says under "The panels".** Same sections,
  roles, sliders, tabs and messages. Like Rust's, it has switches for `modes`,
  `themes`, `library`, `sliders` and `online`, and a `server` address.
- **Settings are the same JSON as Rust's `Settings`**, so they can move between
  an app's web and native versions and sync later (slice 07). One file both
  test suites read proves it. Settings that can't be read become the defaults,
  one part at a time.
- **An app wears the theme through variables on `<html>`**: `--ts-*` as in the
  CSS export, and the shadcn/ui names as in the shadcn export. Plus
  `data-theme`, a `dark` class and `color-scheme`.
- **It's saved in `localStorage`** under a key the app can change or turn off,
  and follows changes in other tabs and the computer's light/dark setting.
- **No flash on load:** `themeScript()` returns a small script for `<head>` that
  puts the last variables back before anything is drawn. It works with server
  rendering.
- **Nothing is requested** until someone opens Explore or enters a code that
  isn't built in. The 425 catalogue themes are a separate file, loaded when
  someone opens "Add theme".
- **Other sites may read** `GET /api/themes` and `GET /api/codes/<code>`
  (`Access-Control-Allow-Origin: *`). Browsers don't send or accept cookies with
  that, so a private theme stays unreadable from another site.
- **A published theme's card says "Add"** until it's added. The Rust panels don't
  say so yet.
- **Private codes:** when a code opens nothing, the panel offers to get it from
  ThemeSpace, where its owner can hand over that one theme. How is in slice 10. It
  needs a browser page (`http` or `https`), so it isn't offered in other shells.
- Signing in to see all your saved themes comes later.

## Accessibility

Everything works from the keyboard, with a visible focus ring. Cards, circles
and tiles are buttons that say what they do and whether they're on. Messages
are announced. Motion respects the system setting.

## Verify

- `cd js && npm run check`: types, unit tests and the build. The production image
  runs it too.
- `npm run look -- <folder>`: the built panel driven in Chromium, with pictures.
- The website's API tests check the cross-origin header, and that a private
  code still refuses.
- Pictures of every state in light, dark and phone widths, beside the GPUI
  panel's, with fresh eyes on them.
