import { isNight, type Early } from "../core/when";

/*
 * Runs before the page has drawn anything, and gives its canvas the theme's
 * colors, so a themed page doesn't open with a flash of its own. The engine
 * takes this away before it reads the page.
 */
declare global {
  interface Window {
    __themespaceEarly?: () => void;
  }
}

if (window === window.top && !(window as { __themespaceCompanion?: unknown }).__themespaceCompanion)
  chrome.storage.local
    .get("early")
    .then(({ early }: { early?: Early }) => {
      if (!early || (window as { __themespaceCompanion?: unknown }).__themespaceCompanion) return;
      const origin = location.origin;
      const set =
        early.sites[origin] ??
        (early.except.includes(origin) ? null : early.everywhere);
      if (!set) return;
      const dark = matchMedia("(prefers-color-scheme: dark)").matches;
      const { background, foreground } =
        set.when && isNight(set.when, dark, new Date()) ? set.night : set.day;
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(
        `html,body{background:${background}!important;color:${foreground}!important}`,
      );
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      const remove = () => {
        delete window.__themespaceEarly;
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
          (s) => s !== sheet,
        );
      };
      window.__themespaceEarly = remove;
      // Whatever happens to the engine, the page gets its own colors back.
      const giveUp = () => setTimeout(() => window.__themespaceEarly?.(), 3000);
      if (document.readyState === "complete") giveUp();
      else addEventListener("load", giveUp, { once: true });
    })
    .catch(() => {});
