# ThemeSpace Companion

A browser extension that shows websites in your ThemeSpace themes, picks up a
website's colors as a theme, and syncs with [themespace.app](https://themespace.app).

- **Chrome Web Store:** https://chromewebstore.google.com/detail/bkhigolhjhhjfohjplegkgiaeplnigbk
- **Firefox Add-ons:** https://addons.mozilla.org/en-US/firefox/addon/themespace-companion/

- **Preview** any theme on the current tab: community themes, themes you picked
  up, or your **studio draft**, which follows the ThemeSpace editor live as you
  edit.
- **Always use here** pins a theme to a site, so it loads on every visit.
- **Every site** gives one theme to the whole web. Pinned sites keep their own,
  and you can leave any site alone.
- **Day & night** takes turns between two themes, with the system or by the
  clock. Use it anywhere a theme goes.
- **Pick up this site's theme** reads the page's own colors into a ThemeSpace
  theme. Save it, preview it elsewhere, or open it in ThemeSpace to refine and
  publish.

## Principles

**Scan and apply share one color map.** A scan assigns site colors to theme
roles (page, surface, text, muted text, link, button fill, border) and records
them as anchors. Applying a theme moves each site color relative to its
nearest anchor, so the anchor lands exactly on the theme's role color and
nearby shades keep their offset. Applying a site's own scan back to it is the
identity: the e2e test checks that the page is pixel-identical.

**Read the site once.** The engine keeps the untouched page's scan and each
element's original colors. Switching themes, scanning while themed, and CSS
transitions never feed themed colors back in as the site's own.

**Unexplained colors keep their hue.** A color far from every anchor, such
as an alert or a brand band, keeps its hue. When the appearance flips, it moves
only if it's on the wrong side: backgrounds go dark in dark themes and text goes
light. Text always keeps the contrast it had on the site, up to 4.5:1, against
its new background.

**Apply in two tiers.** If the site uses design tokens ThemeSpace knows,
meaning its own `--ts-*` export or shadcn names, the extension rewrites those
tokens in the format the site wrote them (hex, oklch, or bare HSL). That's
exact and keeps hover states. Colors the tokens don't cover are recolored
through computed styles with recorded inline overrides. New content is followed
with a `MutationObserver`, images are never touched, and revert is exact.

**Fonts are separate from colors.** A font pack names a family for body text,
headings, controls, and code. Use one alone, or attach it to a theme, which
keeps its own copy. Families come from the fonts shipped with the extension, so
they load under any site's policy and never contact a font host. A page loads
only the scripts its text uses.

**Your own fonts stay yours.** Font files you add are kept in this browser and
shown only on your pages; installed fonts are used by name. Themes and packs
remember just the name, from characters no export format can misread. Installed
fonts are listed only from the extension's own page, so a website is never the
one asking.

**Custom mode lives on the page.** A popup closes on the first click outside it,
so editing happens in a floating panel that stays through scrolling, clicks, and
reloads. Its shadow root is closed, it ignores untrusted events, and scanning
and theming skip it. Editing a preset that isn't yours makes your own copy.

**The picker measures instead of guessing.** For the element you point at, it
replays theming with each theme value changed in turn and reports the one that
moves that color. When none does, it says so.

**Overrides are rules, not free text.** Each is a selector, a known property, and
a checked value, so the CSS it writes can style but never load anything. Theming
writes inline styles, which outrank any stylesheet, so it steps aside for every
property an override sets. Overrides belong to one site, so they stay out of
themes and sync, and travel only in a backup.

**Sync can't lose an edit.** Every preset has a revision, and a save only lands
on the revision the device last saw. Changes on both sides wait for you to
choose. Scans join only once you customize them.

**One endpoint accepts the extension.** Drafts and publishing stay same-origin:
a bridge script on themespace.app relays the editor's live draft and hands over
picked-up themes, and you publish with the site's own signed-in UI. Only the
private preset library takes requests from an extension origin, with your
session, a named account, and a header no other site can send.

**One resolver decides what a page shows.** A preview wins until the tab moves
on, then the site's pin, then the theme for every site unless the site is an
exception. Day & night is settled to a theme only as it's shown, so it works in
all three. A site's own light/dark switch is respected until the next turn.

**Pages start in the theme's colors.** A tiny script paints the canvas before
the site does, from colors saved ahead. The engine removes it before reading the
page, and it removes itself if the engine never comes.

**Least privilege.** One-off previews and scans use `activeTab`. Access to a
site is requested only when you pin a theme to it, and only for that site.
Access to every site is requested only when you turn that on.
Scans stay on your device until you choose to open them in ThemeSpace.

## Develop

```bash
npm ci
npm run build        # release builds: dist/chrome and dist/firefox
npm run build:dev    # also syncs with local ThemeSpace servers and enables test hooks
npm run watch        # dev build + watch src/static and auto-reload unpacked Chrome extension
npm test             # scan/apply core
npm run e2e          # real Chromium with the extension loaded (needs Chromium)
npm run e2e:studio -- http://localhost:5173   # against a running ThemeSpace dev server
npm run e2e:sync -- http://localhost:5173     # signed-in preset sync against a dev server
npm run e2e:real     # apply, revert, and scan on public sites (test-only broad access)
```

- **Chromium:** go to `chrome://extensions`, turn on Developer mode, and use
  Load unpacked on `dist/chrome`.
- **Firefox:** go to `about:debugging`, This Firefox, and use Load Temporary
  Add-on on `dist/firefox/manifest.json`. Firefox treats host access as
  optional, so grant it for themespace.app in the add-on's permissions for
  sync to work.

To use a local ThemeSpace, make a development build, choose Change in the
popup footer, and enter the dev server address. Release builds only talk to
themespace.app. The shared theme model and palette code are bundled from
`../web/lib`, not copied.

## Limits

- Hover and focus states on sites without known tokens keep their original
  colors, because inline overrides replace the resting state only.
- Colors inside images, background images and gradients, canvases, and
  cross-origin frames are left alone, as are backgrounds drawn by
  `::before` and `::after`.
- Closed shadow roots can't be recolored.
- Pinned sites show their own colors for a moment while the page loads,
  because the engine starts once the page is ready.
