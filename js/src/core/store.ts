import type { Appearance } from "../../../web/lib/theme";
import { snapshot, snapshotKey, systemDark, wear } from "./css";
import { defaultSettings, readSettings, type Settings } from "./settings";

export type StoreOptions = {
  /** Where the browser keeps the settings. `null` keeps nothing. */
  storageKey?: string | null;
  /** What to start with when nothing is saved. */
  initial?: Settings;
  /** Called after the person changes something, to save it elsewhere too. */
  onChange?: (settings: Settings) => void;
};

/** Keeps a person's settings and puts them on the page. It needs no framework. */
export function createThemeStore({
  storageKey = "themespace",
  initial = defaultSettings,
  onChange,
}: StoreOptions = {}) {
  const inBrowser = typeof window !== "undefined";
  const listeners = new Set<() => void>();
  let settings = load() ?? initial;

  function load(): Settings | undefined {
    if (!inBrowser || storageKey === null) return undefined;
    try {
      const text = localStorage.getItem(storageKey);
      return text ? readSettings(JSON.parse(text)) : undefined;
    } catch {
      return undefined;
    }
  }
  const isDark = () => inBrowser && matchMedia(systemDark).matches;
  const appearance = (): Appearance =>
    settings.mode === "system" ? (isDark() ? "dark" : "light") : settings.mode;
  function show() {
    const now = snapshot(settings);
    wear(document.documentElement, now, isDark());
    for (const listener of listeners) listener();
    return now;
  }
  function save(text: string, css: string) {
    if (storageKey === null) return;
    try {
      localStorage.setItem(storageKey, text);
      localStorage.setItem(snapshotKey(storageKey), css);
    } catch {
      // Storage is full or turned off: the theme lasts until the page closes.
    }
  }

  return {
    initial,
    get: () => settings,
    /** The appearance on screen. */
    appearance,
    set(next: Settings) {
      if (next === settings) return;
      settings = next;
      save(JSON.stringify(settings), JSON.stringify(show()));
      onChange?.(settings);
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Puts the theme on the page and keeps up with other tabs and the computer. */
    start() {
      const system = matchMedia(systemDark);
      const onStorage = (event: StorageEvent) => {
        // A null key means everything was cleared.
        if (storageKey === null || (event.key !== null && event.key !== storageKey)) return;
        settings = load() ?? initial;
        show();
      };
      system.addEventListener("change", show);
      window.addEventListener("storage", onStorage);
      show();
      return () => {
        system.removeEventListener("change", show);
        window.removeEventListener("storage", onStorage);
      };
    },
  };
}
export type ThemeStore = ReturnType<typeof createThemeStore>;
