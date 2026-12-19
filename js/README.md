# @themespace/react

A theme panel for React apps. People pick a theme for light and for dark, adjust
text size, contrast and roundness, make their own themes, or add one from
[ThemeSpace](https://themespace.app) with its code. Hundreds of themes come
with it.

Not on npm yet. Build it here with `npm ci && npm run build`.

```tsx
import { AppearancePanel, ThemeSpaceProvider } from "@themespace/react";
import "@themespace/react/styles.css";

<ThemeSpaceProvider>
  <App />
</ThemeSpaceProvider>;

// In your settings page:
<AppearancePanel />;
```

The provider puts the theme on `<html>` and remembers it in this browser.
`AppearancePanel` has a switch for each part, so an app can show only the
theme cards, or keep everything offline with `online={false}`.

## Wearing the theme

Style your app with the variables. An app made with shadcn/ui already does:
its names (`--background`, `--primary`, `--border`…) are set, with a `dark` class
for dark themes. ThemeSpace's own names start with `--ts-`, and include text
size, spacing and status colours.

A theme names its fonts but doesn't load them. Load the ones you want to offer;
the rest fall back to the computer's.

## No flash on load

Put `themeScript()` in `<head>`. It restores the last theme before the page is
drawn. It changes `<html>` before React arrives, so tell React to expect that:

```tsx
import { themeScript } from "@themespace/react/core";

<html suppressHydrationWarning>
  <head>
    <script dangerouslySetInnerHTML={{ __html: themeScript() }} />
  </head>
```

If you give the provider a `storageKey`, give `themeScript` the same one.

## Keeping settings yourself

Pass `storageKey={null}`, with `initial` and `onChange`, to save them with a
person's account instead. They're plain JSON, the same JSON the Rust crates
save, so a web app and a desktop app can share them. Read saved ones back
with `readSettings` from `@themespace/react/core`, which never throws.

`@themespace/react/core` works without React, for a panel of your own.

## Requests

Nothing is requested until someone opens Explore or enters a code that isn't
built in. Both ask themespace.app, or the `server` you name.

A code for a private theme opens a ThemeSpace window, where its owner can send your
app that one theme. Your app never gets access to their account. If your pages
send `Cross-Origin-Opener-Policy`, use `same-origin-allow-popups`; the stricter
`same-origin` cuts the window off from your app.

## Working on it

Theme rules live in `web/lib` and are bundled in. `npm run check` builds, then
checks types and runs the tests. `npm run look -- <folder>` uses the built panel in Chromium and
saves pictures. `npm run demo` serves it. After changing what settings hold, run
`npm run fixture` and the Rust tests.

Most themes are schemes from
[Tinted Theming](https://github.com/tinted-theming/schemes), and the panel's
look follows [T3 Code](https://github.com/pingdotgg/t3code)'s; both are MIT.
Include `THIRD_PARTY_NOTICES.md` with your app.
