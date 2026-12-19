# 10 Theme codes, and a theme library in the panels

**Unlocks:** adding a theme takes a short code instead of a page of JSON, and
the Rust panels offer hundreds of themes laid out like T3 Code's theme
settings. Asked for on 2026-12-19: "try to HEAVILY take inspo from T3 code's
UI", "an import hash", "a MASSIVE assortment of themes … show like 6ish
default ones. your own themes after and have an add a theme button … tabs
like all … mine. explore etc".

## Codes

- Letters from `BCDFGHJKLMNPQRSTVWXYZ`: no digits and no vowels, so nothing
  looks alike and no words appear. Shipped themes have 5 letters (`SHJLK`).
  People's themes have 8, shown and copied with a dash that isn't counted
  (`KQMX-HTZR`). Case, spaces and dashes are ignored on input; the API,
  storage and links leave the dash out. Readers accept 5 to 8 letters.
- **A code names a theme; sharing decides who it opens for.** Asked for on
  2026-12-19: "code shouldnt let u see it. sometimes u want to use a code for
  urself". Every theme saved to an account has a code, and keeps it through
  edits and changes of sharing.

| Sharing | Who the code and link open for | On Explore |
|---|---|---|
| **Private** (the start) | Only the owner, signed in. It opens the theme as saved | No |
| **Anyone with the code** | Everyone. It opens the version last shared | No |
| **Public** | Everyone. It opens the version last shared | Yes |

- Sharing again releases the theme as it's saved now. Until then, edits stay
  with the owner.
- Going back to private, or deleting the saved theme, takes it off Explore and
  closes its code and pages to everyone else. Copies already added to an app
  stay there; the page says so.
- A private code and a code nobody has get the same answer, so codes can't be
  used to find out what exists.
- "Anyone with the code" isn't a secret: people pass codes on. Guessing one is
  slow, though. 8 letters make about 38 billion codes, and wrong ones are
  limited to 30 a minute from one address: with 10,000 themes shared, one
  address finds one about every 3 months. 5 letters would take 14 minutes.
- These codes are random, so a code says nothing about a private theme.
- Explore lists the newest version of each public theme, since one code stands
  for them all. Links to older versions keep working while it's public.
- Themes shipped with ThemeSpace (starters and catalogue) have fixed codes made
  from their content, generated into the Rust crate, so they work offline.
  A released code never changes. When a shipped theme is corrected, its code goes
  into `web/data/kept-codes.json` and opens the corrected theme; `npm run
  rust:fixtures` refuses to drop one.

`GET /api/codes/<code>` → `{ code, theme, access, mine }`, or 404. It takes
the site's session or a device's token.
`PUT /api/sharing/<theme ID>` with `{ access }` (`private`, `code` or
`public`; signed in, same origin) → `{ code, access, changed }`. It releases
the saved theme, so save first.
`GET /api/library` gives each theme the same `sharing` fields; `changed` means
edits nobody else sees yet.
`POST /api/themes` still publishes a theme, and makes it public.
`GET /api/themes?q=<text>` searches names and authors; each entry has `code`.
`/themes/<code>` opens the theme. The CLI takes a code anywhere it takes a
theme, and sends its sign-in so your private codes work. The Rust panels have
no sign-in yet, so they open shared codes only.

## Private themes in other sites' apps

Asked for on 2026-12-19. A React panel runs on someone else's site, which must not
get a key to the person's account. So the panel opens a ThemeSpace window instead:

- `/open/<code>?to=<the app's origin>` shows the theme and the app's address, and
  asks the signed-in owner whether that app may have it. Signed out, it offers
  sign-in first and comes back.
- Yes sends `{ type: "themespace:theme", code, theme }` to the window that opened it, with
  `postMessage` addressed to that origin. A page that lies about its address gets
  nothing. No token is made, and nothing else about the account is sent.
- The panel takes a message only from the window it opened and from the server's
  origin, and only for the code it asked for.
- A code that isn't the person's gets the same answer whether or not it exists.

## The catalogue

`web/data/catalog.json`: the base16 schemes from tinted-theming/schemes (MIT,
credited), converted by `web/scripts/catalog.ts` from a pinned commit. A
scheme with a light and a dark version becomes one theme. Schemes ThemeSpace
already ships are left out, and so are ones whose text can't reach 4.5:1 on
their own background. A panel colour that text can't be read on moves toward
the background until it can (2026-12-19; 61 themes, which kept their codes). Each keeps its author.

The website's Explore page lists it after the starters and published themes
(asked for on 2026-12-19), 24 themes at a time, and loads it only there. A
catalogue theme's page is `/themes/preset-<theme ID>`, like a starter's. These
themes name no tools, so the site offers the starters' tools for them.

## The panels (egui and GPUI, same behaviour)

Laid out after T3 Code's Appearance settings (MIT):

1. **Appearance**: three picture tiles, System (split), Light, Dark, wearing
   the themes in use.
2. **Theme**: the 6 featured themes, then the person's own. A card has a light
   and a dark circle; a circle uses the theme for that appearance only, the
   card for both. A card's menu: make a copy, copy code, copy as JSON, and
   for your own themes edit and remove.
3. **Create theme**: name and the eight colours for light and dark, with a
   picture. It starts from the themes in use.
4. **Add theme**: a box that takes a code or a theme's JSON, search, and the
   tabs **All** (everything in the library plus yours), **Mine** (yours) and
   **Explore** (published on ThemeSpace).
5. Sliders, each with its own reset. They belong to the app, not the theme:
   until one is moved the theme decides, and afterwards it stays put when the
   theme changes.

A theme with only a light or only a dark version takes that half and leaves
the other as it was (slice 09 used it for both).

`Settings` therefore holds a light theme, a dark theme, the slider changes and
the added themes.

**Network.** The core crate has none unless its `online` feature is on. The
panels turn it on by default; an app can drop the feature, or set
`panel.online = false`. Nothing is requested until someone opens Explore or
enters a code that isn't in the library. Requests never run on the UI thread.
The server address is a field, so tests use a local one.

"Mine" means themes added to this app. Accounts come later (slice 04/07).

## Prove first

A code made on the site resolves there and in Rust to the same theme.

## Verify

- Web: unit tests for codes and catalogue; `test:api` and `test:production`
  for the routes; look at the pages.
- Rust: `cargo test` in both workspaces, with a local server for `online`.
- Pictures of every state: main, All, Mine empty, Explore with results,
  loading and failing, a bad code, the editor; fresh eyes on them.

## Seen and left

Two reviewing agents looked at every picture. Left as they are:

- Explore's cards have no menu until the theme is added; a click uses it, as on
  the other tabs.
- GPUI's colour picker covers the rows below it and wraps one swatch. Both come
  from gpui-kit.
- GPUI has no Spacing slider, because gpui-kit has no app-wide spacing.
- Reset, sliders and hex fields follow each toolkit's own look.

A fresh look at the website's Explore and theme pages also found these, all
older than this work:

- On phones the Studio's "Integrations" tab is cut off, its header buttons stack
  and the export list is clipped. The footer has no Privacy link.
- A toast can cover controls, and keep a name that has since changed.
- The licence "Unspecified" and the remix icon have no label.
- In dark themes unselected radio buttons are hard to see.
