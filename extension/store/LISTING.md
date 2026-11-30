# ThemeSpace Companion — Store Submission Kit

Everything needed to publish **ThemeSpace Companion** to both the **Chrome Web Store** and **Firefox Add-ons (AMO)**.

## Build artifacts

Generate all store packages in one command:

```bash
cd extension
npm run pack:store
```

Outputs in `extension/dist/store/`:
- `themespace-companion-chrome.zip` — upload to **Chrome Web Store** (and optionally Microsoft Edge Add-ons)
- `themespace-companion-firefox.zip` — upload to **Firefox Add-ons (AMO)**
- `themespace-companion-source.zip` — upload as the **Source Code** archive on AMO

Visual assets in `extension/store/assets/` (regenerate anytime with `npm run store:assets`):
- `1-recolor-sites.png` (1280×800)
- `2-live-studio-sync.png` (1280×800)
- `3-pick-up-theme.png` (1280×800)
- `4-integrations-connected.png` (1280×800)
- `promo-440x280.png` (440×280 — Chrome Web Store small promo tile)
- Icon: `extension/static/icons/icon-128.png` (128×128)

---

## Shared Listing Copy

- **Name:** `ThemeSpace Companion`
- **Summary / Short description (106 chars, max 132):**
  `See websites in your ThemeSpace themes, pick up a site's colors as a theme, and sync with themespace.app.`
- **Category:** Appearance / Productivity / Developer Tools (`Accessibility` or `Lifestyle` / `Appearance` on AMO)
- **Homepage URL:** `https://themespace.app`
- **Support / Issues URL:** `https://github.com/hashimkarim/themespace/issues`
- **Privacy Policy URL:** `https://themespace.app/privacy`

### Detailed Description

```text
ThemeSpace Companion brings your ThemeSpace palettes to the websites you visit—and lets you pick up colors from any site you love.

What you can do:
• Preview any theme on any website: try community themes, starter palettes, themes you've picked up, or your live ThemeSpace Studio draft on the current tab.
• Live Studio sync: edit a color in themespace.app and watch previewed tabs update in real time.
• Always use here: pin a theme to a specific website so it loads automatically on every visit. Site access is requested only for that site and returned automatically when you unpin.
• Customize on the page: an editor that stays open while you scroll and click. Change any color live, pick an element to see which theme value decides it, or override just that element.
• Fonts: 167 typefaces with live previews, font packs you can use alone or attach to a theme, all shipped with the extension.
• Sync if you want it: keep the themes and font packs you customize in your ThemeSpace account. Off until you turn it on.
• Pick up any website's colors: scan a page's palette (backgrounds, surfaces, text, links, buttons, and borders) into a reusable ThemeSpace theme. Save it locally, rename it inline, preview it on other websites, copy CSS variables, export JSON, or click "Open in ThemeSpace" to refine and publish it.
• Sites manager & quick controls: manage all pinned websites in the Sites tab, search your themes, hold Peek to compare with the original page, see the active theme color right on the toolbar badge, back up/restore your local library, or trigger quick actions via right-click context menus and Alt+Shift+T / Alt+Shift+P shortcuts.
• Clean & reversible: rewrites design tokens (--ts-* and shadcn variables) when available, preserves images and contrast, and reverts to the page's exact original colors in one click.

Privacy first:
• No analytics, ads, tracking, or telemetry.
• One-off previews and scans use activeTab only when you click the extension.
• Your themes stay in local browser storage unless you choose "Open in ThemeSpace" or turn on sync. Pinned sites and per-site overrides are never sent.
```

---

## Chrome Web Store — Dashboard Form Answers

Portal: https://chrome.google.com/webstore/devconsole (one-time $5 registration fee)

### Privacy Practices tab

- **Single purpose description:**
  `Recolor websites with ThemeSpace themes, scan a website's color palette into a ThemeSpace theme, and sync drafts and themes with themespace.app.`
- **Permission justifications:**
  - **`activeTab`**: `Required to read the current page's computed colors when the user clicks "Pick up this site's theme" and to apply or revert a theme preview on the active tab on demand.`
  - **`scripting`**: `Required to inject the recoloring/scanning content script into the active tab on click, and to register per-site content scripts only for sites the user explicitly pins.`
  - **`storage`**: `Required to store the user's picked-up themes, pinned site assignments, and cached live Studio draft locally in the browser.`
  - **`contextMenus`**: `Required to add right-click menu shortcuts ("Toggle ThemeSpace on this page" and "Pick up this site's theme") so users can apply or scan themes without opening the popup.`
  - **`host_permissions` (`https://themespace.app/*`)**: `Required to fetch public community themes, check the user's optional signed-in ThemeSpace session and saved draft, sync the presets a signed-in user chooses to sync, and run the window message bridge on themespace.app for live Studio preview and theme import.`
  - **`optional_host_permissions` (`https://*/*`, `http://*/*`)**: `Requested at runtime for a single site's origin only when the user explicitly toggles "Always use this theme here" to pin a theme across reloads, or for all sites only when the user explicitly turns on "Every site". Permission is removed automatically once nothing pinned or site-wide needs it.`
  - **`alarms`**: `Required to switch between the user's chosen day and night themes at the hours they set.`
- **Remote code:** `No, I am not using remote code.` (All JS/CSS is bundled inside the extension package.)
- **Data usage disclosures:**
  - Check **Website content** and **Web history**: with preset sync on, a theme the user made from a site can carry that site's colors and name to their own ThemeSpace account. Sync is off by default, nothing is sold or shared with third parties, and authentication cookies stay between the user's browser and `themespace.app`.
  - Certify all three Limited Use statements.
- **Privacy Policy URL:** `https://themespace.app/privacy`

---

## Firefox Add-ons (AMO) — Submission Answers

Portal: https://addons.mozilla.org/developers/addon/submit/distribution (Free)

- **Distribution:** Choose **On this site** (listed on AMO with automatic updates) — or **On your own** if you also want a signed `.xpi` for direct download on `themespace.app`.
- **Upload file:** `extension/dist/store/themespace-companion-firefox.zip`
- **Does your add-on require source code submission?** **Yes** — upload `extension/dist/store/themespace-companion-source.zip`.
- **Notes to Reviewer (copy-paste):**

```text
ThemeSpace Companion is bundled from TypeScript with esbuild.

Build environment:
- Node.js 22.13+ (tested on Node 24) and npm
- OS: Linux / macOS / Windows

Exact commands to reproduce dist/firefox/ from the attached source archive:
  cd extension
  npm ci
  npm run build

Output directory to compare:
  extension/dist/firefox/

Notes:
- Shared pure-TypeScript theme schema and palette utilities are imported from web/lib/ (included in the source archive).
- Release builds only communicate with https://themespace.app (no localhost permissions or test hooks).
- Data collection: required none; optional websiteContent and browsingActivity, requested only when the user turns on preset sync (an edited scan can hold a site's colors and name). Sent only to themespace.app, to the user's own account.
- Typefaces in fonts/ are unmodified open-licensed WOFF2 files copied from web/public/typefaces/ (in the source archive).
```
