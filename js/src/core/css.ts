import { cssVariables, semanticVariables } from "../../../web/lib/exporters";
import type { Appearance } from "../../../web/lib/theme";
import { worn } from "./controls";
import type { Mode, Settings } from "./settings";

/** The variables an app wears: `--ts-*`, and the names shadcn/ui uses. */
export function variables(settings: Settings, appearance: Appearance): Record<string, string> {
  const theme = worn(settings, appearance);
  return {
    ...cssVariables(theme, appearance),
    ...semanticVariables(theme, appearance),
    "--radius": `${theme.style.radius}px`,
    // Files leave these out at their usual values; a page can't.
    "--ts-code-size": `${theme.style.codeSize}px`,
    "--ts-glass": `${theme.style.glass}%`,
  };
}

/** What `themeScript` needs to put a theme back before the page is drawn. */
export type Snapshot = { mode: Mode } & Record<Appearance, Record<string, string>>;
export const snapshot = (settings: Settings): Snapshot => ({
  mode: settings.mode,
  light: variables(settings, "light"),
  dark: variables(settings, "dark"),
});

/** Puts a theme on the page. */
export function wear(root: HTMLElement, saved: Snapshot, systemIsDark: boolean) {
  const appearance =
    saved.mode === "system" ? (systemIsDark ? "dark" : "light") : saved.mode;
  const next = saved[appearance],
    other = saved[appearance === "dark" ? "light" : "dark"];
  // A font one half has and the other doesn't would stay behind.
  for (const name of [...Object.keys(other), "--ts-font-sans", "--ts-font-mono", "--ts-font-heading", "--ts-font-ui"])
    if (!(name in next)) root.style.removeProperty(name);
  for (const name in next) root.style.setProperty(name, next[name]);
  root.style.colorScheme = appearance;
  root.dataset.theme = appearance;
  root.classList.toggle("dark", appearance === "dark");
}

export const systemDark = "(prefers-color-scheme: dark)";
export const snapshotKey = (storageKey: string) => `${storageKey}:css`;

/**
 * A script for `<head>` that does what `wear` does before anything is drawn.
 * Written out, so a bundler can't change it between server and browser. Use the same `storageKey` as the provider.
 */
export function themeScript(storageKey = "themespace"): string {
  const key = JSON.stringify(snapshotKey(storageKey)).replaceAll("<", "\\u003c");
  return `try{const s=JSON.parse(localStorage.getItem(${key})),r=document.documentElement,a=s.mode==="system"?matchMedia("${systemDark}").matches?"dark":"light":s.mode;for(const n in s[a])r.style.setProperty(n,s[a][n]);r.style.colorScheme=r.dataset.theme=a;r.classList.toggle("dark",a==="dark")}catch{}`;
}
