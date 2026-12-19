import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { Appearance } from "../../../web/lib/theme";
import type { Settings } from "../core/settings";
import { createThemeStore, type StoreOptions, type ThemeStore } from "../core/store";

const Store = createContext<ThemeStore | null>(null);
// React 18 warns about a layout effect on the server, where neither runs.
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

export type ThemeSpaceProviderProps = StoreOptions & { children?: ReactNode };
/**
 * Puts the person's theme on the page and remembers it. Wrap the app in one.
 * The options are read once, when it first appears.
 */
export function ThemeSpaceProvider({ children, ...options }: ThemeSpaceProviderProps) {
  const [store] = useState(() => createThemeStore(options));
  useBeforePaint(() => store.start(), [store]);
  return <Store.Provider value={store}>{children}</Store.Provider>;
}

/** The person's settings, the appearance on screen, and a way to change them. */
export function useThemeSpace(): {
  settings: Settings;
  appearance: Appearance;
  setSettings: (next: Settings) => void;
} {
  const store = useContext(Store);
  if (!store)
    throw new Error("Put <ThemeSpaceProvider> around the part of the app that uses ThemeSpace.");
  return {
    settings: useSyncExternalStore(store.subscribe, store.get, () => store.initial),
    appearance: useSyncExternalStore(store.subscribe, store.appearance, () =>
      store.initial.mode === "dark" ? "dark" : "light",
    ),
    setSettings: store.set,
  };
}
