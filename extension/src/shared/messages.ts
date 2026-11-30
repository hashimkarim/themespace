import type { FontChoice, FontPack } from "../../../web/lib/fonts";
import type { Appearance, Theme } from "../../../web/lib/theme";
import type { ScanSample } from "../core/scan";

import type { LibraryKind } from "../../../web/lib/library";
import type { OverrideRule } from "../core/overrides";
import type { Resolution } from "../sync";

export type AppearanceChoice = Appearance | "auto";
/** Where a theme came from; "studio" follows the ThemeSpace editor live. */
export type ThemeRef =
  | { kind: "public"; id: string }
  | { kind: "picked"; id: string }
  | { kind: "studio" }
  /** Whichever of two themes suits the moment. */
  | { kind: "daynight" };
export type ThemeEntry = { ref: ThemeRef; theme: Theme; detail?: string };
export type SiteAssignment = {
  ref: ThemeRef;
  theme: Theme;
  appearance: AppearanceChoice;
};

export type SavedTheme = { ref: ThemeRef; theme: Theme };
/** "system" follows the device's dark setting; hours are local, as HH:MM. */
export type When =
  | { by: "system" }
  | { by: "hours"; day: string; night: string };
export type DayNight = { day: SavedTheme; night: SavedTheme; when: When };
/** One look for every site that isn't pinned or an exception. */
export type Everywhere = SiteAssignment & { except: string[] };

/** Background ⇄ page engine. */
export type EngineMessage =
  | { type: "ts:scan" }
  | {
      type: "ts:apply";
      theme: Theme;
      appearance: AppearanceChoice;
      label: string;
      fonts: FontChoice;
      rules: OverrideRule[];
    }
  | { type: "ts:rules"; rules: OverrideRule[] }
  | { type: "ts:fonts"; fonts: FontChoice; asked?: boolean }
  | { type: "ts:own-font"; family: string }
  | { type: "ts:revert" }
  | { type: "ts:status" };
export type EngineStatus = {
  applied: boolean;
  label?: string;
  appearance?: Appearance;
  tier?: "tokens" | "computed";
  /** The device's own light or dark setting. */
  systemDark?: boolean;
};
export type ScanReply = { sample: ScanSample };

/** Popup / engine / bridge → background. */
export type BackgroundMessage =
  /** `quick` answers from this device alone, without waiting for ThemeSpace. */
  | { type: "library"; quick?: boolean }
  | { type: "tab-state"; tabId: number }
  | {
      type: "preview";
      tabId: number;
      entry: ThemeEntry;
      appearance: AppearanceChoice;
    }
  | { type: "revert"; tabId: number }
  | { type: "peek"; tabId: number; active: boolean }
  | { type: "scan"; tabId: number }
  | { type: "save-picked"; theme: Theme }
  | { type: "delete-picked"; id: string }
  | {
      type: "import-backup";
      picked: unknown[];
      sites: Record<string, unknown>;
      fonts?: unknown;
      packs?: unknown[];
      rules?: Record<string, unknown>;
      dayNight?: unknown;
    }
  | { type: "set-day-night"; dayNight: DayNight }
  | { type: "set-everywhere"; everywhere: SiteAssignment | null }
  | { type: "except"; origin: string; on: boolean }
  | { type: "scheme"; dark: boolean }
  | { type: "assign"; origin: string; assignment: SiteAssignment | null }
  | { type: "publish"; theme: Theme }
  | { type: "save-from-app"; theme: Theme }
  | { type: "set-fonts"; fonts: FontChoice; tabId?: number }
  | { type: "try-fonts"; tabId: number; fonts: FontChoice | null }
  | { type: "save-rules"; tabId: number; rules: OverrideRule[] }
  | { type: "open-panel"; tabId: number }
  | { type: "close-panel" }
  | { type: "open-site"; path: string }
  | { type: "save-custom"; kind: LibraryKind; item: Theme | FontPack }
  | { type: "delete-pack"; id: string }
  | { type: "sync"; resolution?: Resolution }
  | { type: "set-auto-sync"; on: boolean }
  | { type: "font-file"; file: string }
  /** The person's own fonts: kept here, shown on their pages, sent nowhere. */
  | { type: "own-fonts" }
  | { type: "own-font"; family: string }
  | { type: "add-font"; name: string; data: string }
  | { type: "delete-font"; family: string }
  | { type: "engine-ready"; dark?: boolean }
  | { type: "site-appearance-changed"; appearance: Appearance }
  | { type: "studio-draft"; theme: Theme }
  | { type: "take-import" }
  | { type: "set-server"; server: string };

/** Background → popup live state notifications. */
export type PopupEvent = {
  type: "tab-appearance-changed";
  tabId: number;
  appearance: Appearance;
};

export type Library = {
  server: string;
  user: {
    id?: string;
    displayName?: string;
    name?: string;
    email?: string;
  } | null;
  studio: { theme: Theme; at: string; live: boolean } | null;
  picked: Theme[];
  community: { id: string; theme: Theme; version: number; preset?: boolean }[];
  sites: Record<string, SiteAssignment>;
  dayNight: DayNight | null;
  everywhere: Everywhere | null;
  systemDark: boolean;
  rules: Record<string, OverrideRule[]>;
  fonts: FontChoice;
  packs: FontPack[];
  communityPacks: FontPack[];
  sync: {
    auto: boolean;
    waiting: number;
    at: string | null;
    error: string | null;
    conflicts: { key: string; name: string }[];
  };
  communityError?: string;
};
export type TabState = {
  origin: string | null;
  supported: boolean;
  status: EngineStatus | null;
  assignment: SiteAssignment | null;
  /** The theme on this page, with Day & night settled to one of its two. */
  shown: SavedTheme | null;
  /** The person's own rules for this site. */
  rules: OverrideRule[];
  preview: {
    ref: ThemeRef;
    theme: Theme;
    appearance: AppearanceChoice;
  } | null;
};

/** window.postMessage protocol between themespace.app and the bridge script. */
export const BRIDGE_APP = "themespace-app";
export const BRIDGE_EXTENSION = "themespace-companion";
export type AppToBridge =
  | { source: typeof BRIDGE_APP; type: "ready" }
  | { source: typeof BRIDGE_APP; type: "draft"; theme: unknown }
  | { source: typeof BRIDGE_APP; type: "save-theme"; theme: unknown };
export type BridgeToApp =
  | { source: typeof BRIDGE_EXTENSION; type: "hello" }
  | { source: typeof BRIDGE_EXTENSION; type: "import"; theme: Theme }
  | { source: typeof BRIDGE_EXTENSION; type: "saved"; name: string };

/**
 * Match pattern for a pinned site. Match patterns can't carry ports in every
 * browser, so this covers the host; the background still checks the exact origin.
 */
export const sitePattern = (origin: string) => {
  const url = new URL(origin);
  return `${url.protocol}//${url.hostname}/*`;
};
