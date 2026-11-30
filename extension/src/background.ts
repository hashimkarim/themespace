import {
  fontCatalog,
  parseTheme,
  presets,
  resolve,
  scriptFile,
  type Appearance,
  type Theme,
} from "../../web/lib/theme";
import {
  parseFontChoice,
  parseFontPack,
  type FontChoice,
  type FontPack,
} from "../../web/lib/fonts";
import {
  locked,
  removeItem,
  storeItem,
  syncAllowed,
  syncNow,
  syncStatus,
  type Changed,
  type Resolution,
} from "./sync";
import {
  addFontFile,
  facesOf,
  listFonts,
  removeFont,
} from "../../web/lib/own-fonts";
import { parseRules, type OverrideRule } from "./core/overrides";
import {
  earlyPaint,
  nextTurn,
  parseDayNight,
  parseLook,
  settle,
  type Early,
} from "./core/looks";
import { themeFromScan } from "./core/scan";
import type {
  AppearanceChoice,
  BackgroundMessage,
  DayNight,
  EngineMessage,
  EngineStatus,
  Everywhere,
  Library,
  ScanReply,
  SiteAssignment,
  TabState,
  ThemeRef,
} from "./shared/messages";
import { sitePattern } from "./shared/messages";

declare const __DEV__: boolean;

const DEFAULT_SERVER = "https://themespace.app";
const ENGINE = "engine.js";
const PANEL = "panel.js";
const EARLY = "early.js";
const PINNED_SCRIPT = "themespace-pinned";
const EVERY_SITE = ["https://*/*", "http://*/*"];
const TURN = "themespace-turn";

type Stored = {
  server?: string;
  picked?: Theme[];
  sites?: Record<string, SiteAssignment>;
  studio?: { theme: Theme; at: string };
  dayNight?: DayNight;
  everywhere?: Everywhere;
  /** The device's light or dark setting, as a page last saw it. */
  systemDark?: boolean;
  /** Colors pages start with; see early.ts. */
  early?: Early;
  /** One setting for every themed page, apart from the themes themselves. */
  fonts?: FontChoice;
  /** Font packs the person made or synced. */
  packs?: FontPack[];
  /** Per site, and never synced: they name the sites a person visits. */
  rules?: Record<string, OverrideRule[]>;
  autoSync?: boolean;
};
type Previews = Record<
  string,
  { ref: ThemeRef; theme: Theme; appearance: AppearanceChoice }
>;

const local = <K extends keyof Stored>(key: K) =>
  chrome.storage.local.get(key).then((v) => v[key] as Stored[K]);
const fontChoice = async () => parseFontChoice(await local("fonts"));

/** Saved themes from older versions carry fonts nobody chose; re-read them once. */
async function migrateStored() {
  const stored = (await chrome.storage.local.get([
    "picked",
    "sites",
    "studio",
  ])) as Stored;
  const read = (theme: Theme) => {
    try {
      return parseTheme(theme);
    } catch {
      return theme;
    }
  };
  if (stored.picked) stored.picked = stored.picked.map(read);
  for (const site of Object.values(stored.sites ?? {}))
    site.theme = read(site.theme);
  if (stored.studio) stored.studio.theme = read(stored.studio.theme);
  await chrome.storage.local.set(stored);
}
const server = async () => (await local("server")) ?? DEFAULT_SERVER;
const previews = async () =>
  ((await chrome.storage.session.get("previews")).previews as
    Previews | undefined) ?? {};
const setPreviews = (value: Previews) =>
  chrome.storage.session.set({ previews: value });

const originOf = (url?: string) => {
  try {
    const u = new URL(url ?? "");
    return u.protocol === "http:" || u.protocol === "https:" ? u.origin : null;
  } catch {
    return null;
  }
};
const label = (ref: ThemeRef, theme: Theme) =>
  ref.kind === "studio" ? `${theme.name} (studio draft)` : theme.name;

async function send<T>(tabId: number, message: EngineMessage): Promise<T> {
  const reply = await chrome.tabs.sendMessage(tabId, message);
  if (reply && typeof reply === "object" && "error" in reply)
    throw new Error(String((reply as { error: string }).error));
  return reply as T;
}
// Tabs where we're injecting the engine ourselves; their "engine-ready" isn't a page load.
const injecting = new Set<number>();
async function ensureEngine(tabId: number) {
  try {
    const status = await send<EngineStatus | undefined>(tabId, {
      type: "ts:status",
    });
    if (status && typeof status.applied === "boolean") return;
  } catch {
    /* engine not injected yet */
  }
  injecting.add(tabId);
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: [ENGINE],
    });
  } finally {
    injecting.delete(tabId);
  }
}

function updateBadge(tabId: number, theme?: Theme, appearance?: Appearance) {
  try {
    if (!chrome.action?.setBadgeText) return;
    if (!theme) {
      void chrome.action.setBadgeText({ tabId, text: "" });
      return;
    }
    const accent = resolve(
      theme,
      appearance && theme.modes[appearance]
        ? appearance
        : theme.defaultAppearance,
    ).accentFill;
    void chrome.action.setBadgeBackgroundColor({ tabId, color: accent });
    void chrome.action.setBadgeText({ tabId, text: "●" });
  } catch {
    /* badge updates are best-effort */
  }
}

async function rulesFor(tabId: number) {
  const origin = originOf((await chrome.tabs.get(tabId)).url);
  return origin ? parseRules((await local("rules"))?.[origin]) : [];
}
/** The one way a theme reaches a page, so nothing arrives without its fonts and rules. */
async function sendTheme(
  tabId: number,
  ref: ThemeRef,
  theme: Theme,
  appearance: AppearanceChoice,
) {
  ({ ref, theme, appearance } = settle(
    { ref, theme, appearance },
    await local("dayNight"),
    (await local("systemDark")) ?? false,
  ));
  const status = await send<EngineStatus>(tabId, {
    type: "ts:apply",
    theme,
    appearance,
    label: label(ref, theme),
    fonts: await fontChoice(),
    rules: await rulesFor(tabId),
  });
  updateBadge(tabId, status.applied ? theme : undefined, status.appearance);
  return status;
}

/* What a tab should show. Everything that themes a page asks here. */

/** A studio look follows the editor; the rest carry their own theme. */
async function current<L extends SiteAssignment>(look: L): Promise<L> {
  return look.ref.kind === "studio"
    ? { ...look, theme: (await local("studio"))?.theme ?? look.theme }
    : look;
}
/** What a site shows on its own: its pin, or else the look for every site. */
async function standing(origin: string | null): Promise<SiteAssignment | null> {
  if (!origin) return null;
  const pin = (await local("sites"))?.[origin];
  if (pin) return current(pin);
  const everywhere = await local("everywhere");
  if (
    !everywhere ||
    everywhere.except.includes(origin) ||
    // The editor shows the theme being made, never one on top of it.
    origin === (await server())
  )
    return null;
  const { except: _except, ...look } = everywhere;
  return current(look);
}
/** A preview lasts until the tab moves on, and comes first. */
async function lookFor(tabId: number, url?: string) {
  return (
    (await previews())[tabId] ??
    (await standing(originOf(url ?? (await chrome.tabs.get(tabId)).url)))
  );
}
/** Re-theme the tabs already showing something, where it applies. */
async function reshow(
  which: (look: SiteAssignment) => boolean,
  except?: number,
) {
  await Promise.all(
    (await chrome.tabs.query({})).map(async (tab) => {
      if (tab.id === undefined || tab.id === except || !originOf(tab.url))
        return;
      const look = await lookFor(tab.id, tab.url);
      if (!look || !which(look)) return;
      const status = await send<EngineStatus>(tab.id, {
        type: "ts:status",
      }).catch(() => null);
      if (status?.applied)
        await sendTheme(tab.id, look.ref, look.theme, look.appearance).catch(
          () => {},
        );
    }),
  );
}
const isDayNight = (look: SiteAssignment) => look.ref.kind === "daynight";

/** Give every place holding this theme its new version. Call inside locked(). */
async function replaceTheme(
  match: (ref: ThemeRef) => boolean,
  theme: Theme,
  except?: number,
) {
  const all = await previews();
  const { sites, everywhere, dayNight } = (await chrome.storage.local.get([
    "sites",
    "everywhere",
    "dayNight",
  ])) as Stored;
  for (const look of [...Object.values(all), ...Object.values(sites ?? {})])
    if (match(look.ref)) look.theme = theme;
  if (everywhere && match(everywhere.ref)) everywhere.theme = theme;
  let pair = false;
  for (const half of dayNight ? [dayNight.day, dayNight.night] : [])
    if (match(half.ref)) {
      half.theme = theme;
      pair = true;
    }
  await setPreviews(all);
  await chrome.storage.local.set({
    ...(sites ? { sites } : {}),
    ...(everywhere ? { everywhere } : {}),
    ...(dayNight ? { dayNight } : {}),
  });
  void reshow((look) => match(look.ref) || (pair && isDayNight(look)), except);
}

/** By the clock, an alarm turns day to night in open tabs; pages check on load. */
async function setTurn() {
  const pair = await local("dayNight");
  const at = pair ? nextTurn(pair.when, new Date()) : null;
  if (at) await chrome.alarms.create(TURN, { when: at.getTime() + 500 });
  else await chrome.alarms.clear(TURN);
}
async function setScheme(dark: boolean) {
  if ((await local("systemDark")) === dark) return;
  await chrome.storage.local.set({ systemDark: dark });
  if ((await local("dayNight"))?.when.by === "system") await reshow(isDayNight);
}
async function writeEarly() {
  const { sites, everywhere, dayNight } = (await chrome.storage.local.get([
    "sites",
    "everywhere",
    "dayNight",
  ])) as Stored;
  const early: Early = {
    sites: Object.fromEntries(
      Object.entries(sites ?? {}).map(([origin, look]) => [
        origin,
        earlyPaint(look, dayNight),
      ]),
    ),
    everywhere: everywhere ? earlyPaint(everywhere, dayNight) : null,
    except: [...(everywhere?.except ?? []), await server()],
  };
  await chrome.storage.local.set({ early });
}
/** Bring a tab to what its site shows, unless it has a preview. */
async function showStanding(tabId: number, url?: string, opened = false) {
  const origin = originOf(url);
  if (!origin || (await previews())[tabId]) return;
  const look = await standing(origin);
  const status = await send<EngineStatus>(tabId, { type: "ts:status" }).catch(
    () => null,
  );
  // A page that has answered is as a person left it.
  if (opened && status) return;
  if (look) await applyTo(tabId, look.ref, look.theme, look.appearance);
  else if (status?.applied) {
    await send(tabId, { type: "ts:revert" });
    updateBadge(tabId);
  }
}
/** The rest of the tabs catch up when they're opened, so this can't stall the browser. */
async function showStandingEverywhere() {
  const everywhere = await local("everywhere");
  for (const tab of await chrome.tabs.query({}))
    if (tab.id !== undefined && !tab.discarded && (tab.active || !everywhere))
      await showStanding(tab.id, tab.url).catch(() => {});
  await reshow(() => true);
}
async function dropPreview(tabId: number) {
  const all = await previews();
  if (!all[tabId]) return;
  delete all[tabId];
  await setPreviews(all);
}

async function applyTo(
  tabId: number,
  ref: ThemeRef,
  theme: Theme,
  appearance: AppearanceChoice,
) {
  await ensureEngine(tabId);
  return sendTheme(tabId, ref, theme, appearance);
}

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(new URL(path, await server()), {
    ...init,
    credentials: "include",
    cache: "no-store",
  });
  if (!response.ok) {
    const problem = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(
      response.status === 401
        ? "Sign in to ThemeSpace to sync."
        : (problem?.error ?? `ThemeSpace answered ${response.status}.`),
    );
  }
  return response.json() as Promise<T>;
}

/** Make everything showing a preset follow its latest version. Call inside locked(). */
async function followItems(changed: Changed, except?: number) {
  const fonts = await fontChoice();
  let fontsMoved = false;
  for (const { kind, item } of changed) {
    if (kind === "fonts") {
      if (fonts.pack?.id === item.id) {
        fonts.pack = item as FontPack;
        fontsMoved = true;
      }
      continue;
    }
    await replaceTheme(
      (ref) => ref.kind === "picked" && ref.id === item.id,
      item as Theme,
      except,
    );
  }
  if (fontsMoved) {
    await chrome.storage.local.set({ fonts });
    await showFonts();
  }
}

async function sync(resolution?: Resolution) {
  if (!(await syncAllowed()))
    throw new Error("Turn on sync from the toolbar popup first.");
  const changed = await syncNow(fetchJson, resolution);
  if (changed.length) await locked(() => followItems(changed));
}
let syncTimer: ReturnType<typeof setTimeout> | undefined;
/** Wait for a pause in editing, then upload. Anything missed goes with the next sync. */
async function syncSoon(wait = 1500) {
  if (!(await local("autoSync"))) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => void sync().catch(() => {}), wait);
}
let lastPull = 0;

async function showPanel(tabId: number) {
  await ensureEngine(tabId);
  await chrome.scripting.executeScript({ target: { tabId }, files: [PANEL] });
  const reply = (await chrome.tabs.sendMessage(tabId, { type: "ts:panel" })) as
    | { error?: string }
    | undefined;
  if (reply?.error) throw new Error(reply.error);
}
const panels = async () =>
  ((await chrome.storage.session.get("panels")).panels as
    Record<string, true> | undefined) ?? {};
async function setPanel(tabId: number, open: boolean) {
  const all = await panels();
  if (open) all[tabId] = true;
  else delete all[tabId];
  await chrome.storage.session.set({ panels: all });
}

async function library(quick = false): Promise<Library> {
  const [base, picked, stored, sites] = await Promise.all([
    server(),
    local("picked"),
    local("studio"),
    local("sites"),
  ]);
  const ask = <T>(path: string) =>
    quick ? Promise.reject<T>(new Error("Not asked")) : fetchJson<T>(path);
  // With auto sync on, opening anything picks up edits made elsewhere.
  if (Date.now() - lastPull > 30_000) {
    lastPull = Date.now();
    void syncSoon(0);
  }
  const [session, draft, community, communityFonts] = await Promise.allSettled([
    ask<{ user: Library["user"] }>("/api/session"),
    ask<{ theme: unknown; updatedAt: string | null }>("/api/draft"),
    ask<{ themes: { id: string; theme: unknown; version: number }[] }>(
      "/api/themes",
    ),
    ask<{ packs: { pack: unknown }[] }>("/api/fonts"),
  ]);
  // The editor's live draft (pushed by the bridge) wins over the saved account draft.
  let studio: Library["studio"] = stored ? { ...stored, live: true } : null;
  if (draft.status === "fulfilled" && draft.value.theme) {
    try {
      const saved = parseTheme(draft.value.theme);
      if (!studio || (draft.value.updatedAt ?? "") > studio.at)
        studio = { theme: saved, at: draft.value.updatedAt ?? "", live: false };
    } catch {
      /* ignore an unreadable draft */
    }
  }
  const themes: Library["community"] = [];
  if (community.status === "fulfilled")
    for (const row of community.value.themes)
      try {
        themes.push({
          id: row.id,
          theme: parseTheme(row.theme),
          version: row.version,
        });
      } catch {
        /* skip invalid rows */
      }
  for (const preset of presets)
    themes.push({
      id: `preset-${preset.id}`,
      theme: preset,
      version: 1,
      preset: true,
    });
  return {
    server: base,
    user: session.status === "fulfilled" ? session.value.user : null,
    studio,
    picked: picked ?? [],
    community: themes,
    sites: sites ?? {},
    dayNight: (await local("dayNight")) ?? null,
    everywhere: (await local("everywhere")) ?? null,
    systemDark: (await local("systemDark")) ?? false,
    rules: (await local("rules")) ?? {},
    fonts: await fontChoice(),
    packs: (await local("packs")) ?? [],
    communityPacks:
      communityFonts.status === "fulfilled"
        ? communityFonts.value.packs.flatMap(({ pack }) => {
            try {
              return [parseFontPack(pack)];
            } catch {
              return [];
            }
          })
        : [],
    sync: await syncStatus(),
    communityError:
      community.status === "rejected"
        ? "Offline — showing starter palettes."
        : undefined,
  };
}

/**
 * Content scripts for pages that load themed: one pair for every site, or one
 * pair per pinned site, so one site the browser rejects can't stop the others.
 * Sites without granted access are skipped.
 */
async function syncPinnedScripts() {
  const sites = (await local("sites")) ?? {};
  const wanted = new Map<string, { matches: string[]; excludeMatches: string[] }>();
  const base = await server();
  if (
    (await local("everywhere")) &&
    (await chrome.permissions.contains({ origins: EVERY_SITE }))
  )
    // ThemeSpace itself is never themed, unless a person pinned it.
    wanted.set(`${PINNED_SCRIPT}-everywhere`, {
      matches: EVERY_SITE,
      excludeMatches: sites[base] ? [] : [sitePattern(base)],
    });
  else
    for (const origin of Object.keys(sites)) {
      const pattern = sitePattern(origin);
      if (await chrome.permissions.contains({ origins: [pattern] }))
        wanted.set(
          `${PINNED_SCRIPT}-${pattern.replace(/[^a-z0-9]/gi, "_")}`,
          { matches: [pattern], excludeMatches: [] },
        );
    }
  const scripts = new Map<string, chrome.scripting.RegisteredContentScript>();
  for (const [id, where] of wanted) {
    scripts.set(id, { id, ...where, js: [ENGINE], runAt: "document_idle" });
    scripts.set(`${id}-early`, {
      id: `${id}-early`,
      ...where,
      js: [EARLY],
      runAt: "document_start",
    });
  }
  const list = (value?: string[]) => [...(value ?? [])].sort().join();
  const existing = await chrome.scripting.getRegisteredContentScripts();
  const fresh = new Set(
    existing
      .filter((s) => {
        const next = scripts.get(s.id);
        return (
          next &&
          list(next.matches) === list(s.matches) &&
          list(next.excludeMatches) === list(s.excludeMatches)
        );
      })
      .map((s) => s.id),
  );
  const stale = existing
    .map((s) => s.id)
    .filter((id) => id.startsWith(PINNED_SCRIPT) && !fresh.has(id));
  if (stale.length)
    await chrome.scripting.unregisterContentScripts({ ids: stale });
  for (const [id, script] of scripts)
    if (!fresh.has(id))
      try {
        await chrome.scripting.registerContentScripts([script]);
      } catch (error) {
        console.warn("ThemeSpace couldn't register", script.matches, error);
      }
}

async function tabState(tabId: number): Promise<TabState> {
  const tab = await chrome.tabs.get(tabId);
  const origin = originOf(tab.url);
  const sites = (await local("sites")) ?? {};
  const preview = (await previews())[tabId];
  let status: EngineStatus | null = null;
  try {
    const reply = await send<EngineStatus | undefined>(tabId, {
      type: "ts:status",
    });
    if (reply && typeof reply.applied === "boolean") status = reply;
  } catch {
    /* engine not injected yet */
  }
  const look = preview ?? (await standing(origin));
  const shown =
    look &&
    settle(
      look,
      await local("dayNight"),
      (await local("systemDark")) ?? false,
    );
  return {
    origin,
    supported: Boolean(origin),
    status,
    assignment: origin ? (sites[origin] ?? null) : null,
    shown: shown ? { ref: shown.ref, theme: shown.theme } : null,
    rules: origin ? parseRules((await local("rules"))?.[origin]) : [],
    preview: preview
      ? {
          ref: preview.ref,
          theme: preview.theme,
          appearance: preview.appearance,
        }
      : null,
  };
}

/** Live preview: re-apply the editor's draft wherever it's showing. */
async function studioChanged(theme: Theme) {
  await chrome.storage.local.set({
    studio: { theme, at: new Date().toISOString() },
  });
  await locked(() => replaceTheme((ref) => ref.kind === "studio", theme));
}

/** Every file we ship, so a page can never name one of its own. */
const fontFiles = new Set(
  fontCatalog.flatMap((f) =>
    f.scripts.flatMap(([script]) =>
      f.files.map(([file]) => scriptFile(file, script)),
    ),
  ),
);
function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
async function fontChanged(family: string) {
  for (const tab of await chrome.tabs.query({}))
    if (tab.id !== undefined)
      chrome.tabs
        .sendMessage(tab.id, { type: "ts:own-font", family })
        .catch(() => {});
}

/** Change the fonts wherever a theme is showing; themes themselves stay put. */
async function showFonts() {
  const fonts = await fontChoice();
  for (const tab of await chrome.tabs.query({}))
    if (tab.id !== undefined)
      chrome.tabs.sendMessage(tab.id, { type: "ts:fonts", fonts }).catch(() => {});
}

async function fontsOn(tabId: number, fonts: FontChoice) {
  if (!originOf((await chrome.tabs.get(tabId)).url)) return;
  await ensureEngine(tabId);
  await send(tabId, { type: "ts:fonts", fonts, asked: true });
}

async function openForPublish(theme: Theme) {
  await chrome.storage.session.set({ pendingImport: theme });
  const base = await server();
  const [existing] = await chrome.tabs.query({ url: `${base}/*` });
  if (existing?.id) {
    await chrome.tabs.update(existing.id, { active: true });
    if (existing.windowId)
      await chrome.windows.update(existing.windowId, { focused: true });
    // Deliver directly when the editor is already live, preserving undo history.
    try {
      const reply = (await chrome.tabs.sendMessage(existing.id, {
        type: "ts:import",
        theme,
      })) as { handled?: boolean } | undefined;
      if (reply?.handled) {
        await chrome.storage.session.remove("pendingImport");
        return;
      }
    } catch {
      /* tab hasn't loaded the bridge yet; fall back to navigation */
    }
    await chrome.tabs.update(existing.id, {
      active: true,
      url: `${base}/?companion=import`,
    });
  } else await chrome.tabs.create({ url: `${base}/?companion=import` });
}

/** Only the configured ThemeSpace (not any page on localhost) may sync drafts and imports. */
async function fromServer(sender: chrome.runtime.MessageSender) {
  return (
    !!sender.tab && originOf(sender.url ?? sender.tab.url) === (await server())
  );
}

async function handle(
  message: BackgroundMessage,
  sender: chrome.runtime.MessageSender,
) {
  // The panel speaks for the tab it's in.
  if ("tabId" in message && message.tabId === -1) {
    if (sender.tab?.id === undefined) throw new Error("No page to change.");
    message = { ...message, tabId: sender.tab.id } as BackgroundMessage;
  }
  switch (message.type) {
    case "library":
      return library(message.quick);
    case "tab-state":
      return tabState(message.tabId);
    case "preview": {
      const { tabId, entry, appearance } = message;
      const status = await applyTo(tabId, entry.ref, entry.theme, appearance);
      await locked(async () => {
        const all = await previews();
        all[tabId] = { ref: entry.ref, theme: entry.theme, appearance };
        await setPreviews(all);
      });
      return status;
    }
    case "revert": {
      await locked(() => dropPreview(message.tabId));
      await ensureEngine(message.tabId);
      const res = await send(message.tabId, { type: "ts:revert" });
      updateBadge(message.tabId);
      return res;
    }
    case "peek": {
      const tabId = message.tabId;
      await ensureEngine(tabId);
      if (message.active) {
        return send(tabId, { type: "ts:revert" });
      }
      const look = await lookFor(tabId);
      return look
        ? applyTo(tabId, look.ref, look.theme, look.appearance)
        : null;
    }
    case "scan": {
      // The engine keeps the site's own colors from before any theme, so scanning never reverts.
      await ensureEngine(message.tabId);
      const { sample } = await send<ScanReply>(message.tabId, {
        type: "ts:scan",
      });
      return themeFromScan(sample).theme;
    }
    case "save-picked":
      return locked(() => storeItem("theme", message.theme, false));
    case "delete-picked":
      await locked(() => removeItem("theme", message.id));
      await syncSoon();
      return null;
    case "delete-pack":
      await locked(() => removeItem("fonts", message.id));
      await syncSoon();
      return null;
    case "save-custom": {
      await locked(async () => {
        const item = await storeItem(message.kind, message.item, true);
        // The tab being edited already shows this.
        await followItems([{ kind: message.kind, item }], sender.tab?.id);
      });
      await syncSoon();
      return null;
    }
    case "sync":
      await sync(message.resolution);
      return null;
    case "set-auto-sync":
      if (message.on && !(await syncAllowed()))
        throw new Error("Turn on sync from the toolbar popup first.");
      await chrome.storage.local.set({ autoSync: message.on === true });
      if (message.on) await sync();
      return null;
    case "save-rules": {
      const origin = originOf((await chrome.tabs.get(message.tabId)).url);
      if (!origin) throw new Error("This page can't have overrides.");
      const rules = parseRules(message.rules);
      await locked(async () => {
        const all = (await local("rules")) ?? {};
        if (rules.length) all[origin] = rules;
        else delete all[origin];
        await chrome.storage.local.set({ rules: all });
      });
      for (const tab of await chrome.tabs.query({}))
        if (tab.id !== undefined && originOf(tab.url) === origin)
          chrome.tabs
            .sendMessage(tab.id, { type: "ts:rules", rules })
            .catch(() => {});
      return null;
    }
    case "open-panel":
      await showPanel(message.tabId);
      await locked(() => setPanel(message.tabId, true));
      return null;
    case "close-panel":
      if (sender.tab?.id !== undefined) {
        const id = sender.tab.id;
        await locked(() => setPanel(id, false));
      }
      return null;
    case "open-site":
      await chrome.tabs.create({
        url: new URL(
          message.path.startsWith("/") ? message.path : "/",
          await server(),
        ).href,
      });
      return null;
    case "import-backup": {
      const existingPicked = (await local("picked")) ?? [];
      const mergedPicked = new Map<string, Theme>(
        existingPicked.map((t) => [t.id, t]),
      );
      let pickedCount = 0;
      for (const item of message.picked ?? []) {
        try {
          const valid = parseTheme(item);
          mergedPicked.set(valid.id, valid);
          pickedCount++;
        } catch {
          /* skip invalid entries */
        }
      }
      const existingSites = (await local("sites")) ?? {};
      let siteCount = 0;
      for (const [origin, raw] of Object.entries(message.sites ?? {})) {
        if (!originOf(origin) || !raw || typeof raw !== "object") continue;
        try {
          existingSites[origin] = parseLook(raw);
          siteCount++;
        } catch {
          /* skip invalid site entries */
        }
      }
      await chrome.storage.local.set({
        picked: [...mergedPicked.values()].slice(0, 200),
        sites: existingSites,
        ...(message.fonts ? { fonts: parseFontChoice(message.fonts) } : {}),
      });
      await locked(async () => {
        const all = (await local("rules")) ?? {};
        for (const [origin, raw] of Object.entries(message.rules ?? {})) {
          const rules = parseRules(raw);
          if (originOf(origin) === origin && rules.length) all[origin] = rules;
        }
        await chrome.storage.local.set({ rules: all });
      });
      for (const raw of message.packs ?? [])
        try {
          await locked(() => storeItem("fonts", parseFontPack(raw), false));
        } catch {
          /* skip invalid packs */
        }
      if (message.dayNight)
        try {
          const dayNight = parseDayNight(message.dayNight);
          await chrome.storage.local.set({ dayNight });
          await setTurn();
        } catch {
          /* skip an invalid pair */
        }
      if (message.fonts) await showFonts();
      await syncPinnedScripts();
      return { pickedCount, siteCount };
    }
    case "assign": {
      const sites = (await local("sites")) ?? {};
      if (message.assignment) sites[message.origin] = message.assignment;
      else delete sites[message.origin];
      await chrome.storage.local.set({ sites });
      // Give back access to a host once nothing pinned needs it.
      const pattern = sitePattern(message.origin);
      if (
        !message.assignment &&
        !Object.keys(sites).some((o) => sitePattern(o) === pattern) &&
        !(await local("everywhere")) &&
        !(chrome.runtime.getManifest().host_permissions ?? []).includes(pattern)
      )
        await chrome.permissions
          .remove({
            // Access to every site can outlast that setting, for pinned sites' sake.
            origins: Object.keys(sites).length
              ? [pattern]
              : [pattern, ...EVERY_SITE],
          })
          .catch(() => false);
      await syncPinnedScripts();
      return sites[message.origin] ?? null;
    }
    case "publish":
      await openForPublish(parseTheme(message.theme));
      return null;
    case "save-from-app": {
      if (!(await fromServer(sender))) return null;
      return locked(async () => {
        const theme = await storeItem("theme", message.theme, false);
        return theme.name;
      });
    }
    case "set-fonts":
      await chrome.storage.local.set({ fonts: parseFontChoice(message.fonts) });
      await showFonts();
      // The page it was chosen on shows it even with no theme there.
      if (message.tabId !== undefined)
        await fontsOn(message.tabId, await fontChoice());
      return null;
    case "try-fonts":
      await fontsOn(message.tabId, message.fonts ?? (await fontChoice()));
      return null;
    case "font-file": {
      if (!fontFiles.has(message.file)) throw new Error("Unknown font.");
      const bytes = new Uint8Array(
        await (
          await fetch(chrome.runtime.getURL(`fonts/${message.file}`))
        ).arrayBuffer(),
      );
      return toBase64(bytes);
    }
    case "own-fonts":
      return [...new Set((await listFonts()).map((f) => f.family))].sort();
    case "own-font":
      return (await facesOf(message.family)).map(({ data, weight, style }) => ({
        data: toBase64(new Uint8Array(data)),
        weight,
        style,
      }));
    case "add-font": {
      const bytes = Uint8Array.from(atob(message.data), (c) => c.charCodeAt(0));
      const { family } = await addFontFile(message.name, bytes.buffer);
      await fontChanged(family);
      return family;
    }
    case "delete-font":
      await removeFont(message.family);
      await fontChanged(message.family);
      return null;
    case "engine-ready": {
      // A page loaded with the engine: show its pinned theme unless a preview overrides it.
      const tabId = sender.tab?.id;
      const origin = originOf(sender.tab?.url ?? sender.url);
      if (tabId === undefined || !origin || injecting.has(tabId)) return null;
      if (sender.frameId !== 0) return null;
      if (typeof message.dark === "boolean") await setScheme(message.dark);
      const look = await standing(origin);
      return look
        ? sendTheme(tabId, look.ref, look.theme, look.appearance)
        : null;
    }
    case "scheme":
      // Only a whole page knows the device's setting; a frame has its parent's.
      if (sender.tab && sender.frameId !== 0) return null;
      await setScheme(message.dark === true);
      return null;
    case "set-day-night": {
      const dayNight = parseDayNight(message.dayNight);
      await locked(() => chrome.storage.local.set({ dayNight }));
      await setTurn();
      await reshow(isDayNight);
      return null;
    }
    case "set-everywhere": {
      const look = message.everywhere && parseLook(message.everywhere);
      await locked(async () => {
        const except = (await local("everywhere"))?.except ?? [];
        if (look)
          await chrome.storage.local.set({ everywhere: { ...look, except } });
        else await chrome.storage.local.remove("everywhere");
      });
      // Give access back, unless pinned sites were covered by it.
      if (!look && !Object.keys((await local("sites")) ?? {}).length)
        await chrome.permissions
          .remove({ origins: EVERY_SITE })
          .catch(() => false);
      await syncPinnedScripts();
      await showStandingEverywhere();
      return null;
    }
    case "except": {
      if (originOf(message.origin) !== message.origin)
        throw new Error("This page can't be an exception.");
      await locked(async () => {
        const everywhere = await local("everywhere");
        if (!everywhere) return;
        const except = everywhere.except.filter((o) => o !== message.origin);
        if (message.on) except.push(message.origin);
        await chrome.storage.local.set({ everywhere: { ...everywhere, except } });
      });
      for (const tab of await chrome.tabs.query({}))
        if (tab.id !== undefined && originOf(tab.url) === message.origin) {
          const id = tab.id;
          if (message.on) await locked(() => dropPreview(id));
          await showStanding(id, tab.url).catch(() => {});
        }
      return null;
    }
    case "site-appearance-changed": {
      const tabId = sender.tab?.id;
      if (tabId === undefined || sender.frameId !== 0) return null;
      const next = message.appearance;
      if (next !== "dark" && next !== "light") return null;
      const all = await previews();
      // Day & night decides the mode; a site's own switch counts until it turns.
      const shown = await lookFor(tabId, sender.tab?.url ?? sender.url);
      if (shown && isDayNight(shown)) {
        const { theme } = settle(
          shown,
          await local("dayNight"),
          (await local("systemDark")) ?? false,
        );
        updateBadge(tabId, theme, next);
        return null;
      }
      let activeTheme = shown?.theme;
      if (all[tabId]) {
        all[tabId] = { ...all[tabId], appearance: next };
        activeTheme = all[tabId].theme;
        await setPreviews(all);
      }
      const origin = originOf(sender.tab?.url ?? sender.url);
      if (origin) {
        const sites = (await local("sites")) ?? {};
        if (sites[origin]) {
          sites[origin] = { ...sites[origin], appearance: next };
          activeTheme ??= sites[origin].theme;
          await chrome.storage.local.set({ sites });
        }
      }
      if (activeTheme) updateBadge(tabId, activeTheme, next);
      chrome.runtime
        .sendMessage({
          type: "tab-appearance-changed",
          tabId,
          appearance: next,
        })
        .catch(() => {});
      return null;
    }
    case "studio-draft":
      if (!(await fromServer(sender))) return null;
      await studioChanged(parseTheme(message.theme));
      return null;
    case "take-import": {
      if (!(await fromServer(sender))) return null;
      const { pendingImport } =
        await chrome.storage.session.get("pendingImport");
      await chrome.storage.session.remove("pendingImport");
      return pendingImport ?? null;
    }
    case "set-server": {
      const url = new URL(message.server);
      if (!/^https?:$/.test(url.protocol))
        throw new Error("Use an http(s) address.");
      await chrome.storage.local.set({ server: url.origin });
      await syncPinnedScripts();
      return url.origin;
    }
  }
}

chrome.runtime.onMessage.addListener(
  (message: BackgroundMessage, sender, reply) => {
    // Only the popup and our own scripts talk to the background.
    if (sender.id !== chrome.runtime.id) return false;
    handle(message, sender).then(
      (value) => reply({ ok: true, value }),
      (error) =>
        reply({
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        }),
    );
    return true;
  },
);
// Previews last until the tab navigates; pinned sites re-apply on load.
chrome.tabs.onUpdated.addListener(async (tabId, info) => {
  if (info.status !== "loading" && info.status !== "complete") return;
  const open = (await panels())[tabId];
  if (info.status === "complete") {
    // Custom mode stays through reloads and links within the site. Elsewhere
    // the browser withdraws access, and it ends.
    if (!open) return;
    const preview = (await previews())[tabId];
    try {
      if (preview)
        await applyTo(tabId, preview.ref, preview.theme, preview.appearance);
      else await fontsOn(tabId, await fontChoice());
      await showPanel(tabId);
      return;
    } catch {
      await locked(() => setPanel(tabId, false));
    }
  } else {
    updateBadge(tabId);
    if (open) return;
  }
  await locked(() => dropPreview(tabId));
});
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  if (!(await local("everywhere"))) return;
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  // Tabs open since before it was switched on.
  if (tab?.status === "complete")
    await showStanding(tabId, tab.url, true).catch(() => {});
});
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== TURN) return;
  await reshow(isDayNight);
  await setTurn();
});
let early: ReturnType<typeof setTimeout> | undefined;
chrome.storage.onChanged.addListener((changes, area) => {
  if (
    area !== "local" ||
    !["sites", "everywhere", "dayNight", "server"].some((k) => k in changes)
  )
    return;
  clearTimeout(early);
  early = setTimeout(() => void writeEarly(), 50);
});
chrome.tabs.onRemoved.addListener(async (tabId) => {
  await locked(async () => {
    await setPanel(tabId, false);
    await dropPreview(tabId);
  });
});

function setupContextMenus() {
  if (!chrome.contextMenus?.create) return;
  chrome.contextMenus.removeAll(() => {
    void chrome.runtime.lastError;
    chrome.contextMenus.create({
      id: "themespace-toggle",
      title: "Toggle ThemeSpace on this page",
      contexts: ["page"],
    });
    chrome.contextMenus.create({
      id: "themespace-pickup",
      title: "Pick up this site's theme",
      contexts: ["page"],
    });
    chrome.contextMenus.create({
      id: "themespace-studio",
      title: "Open ThemeSpace Studio",
      contexts: ["page", "action"],
    });
  });
}

async function toggleTab(tabId: number, url?: string) {
  const origin = originOf(url);
  if (!origin) return;
  try {
    const reply = await send<EngineStatus | undefined>(tabId, {
      type: "ts:status",
    });
    if (reply?.applied) {
      await locked(() => dropPreview(tabId));
      await send(tabId, { type: "ts:revert" });
      updateBadge(tabId);
      return;
    }
  } catch {
    /* not applied yet */
  }
  const look = await standing(origin);
  if (look) {
    await applyTo(tabId, look.ref, look.theme, look.appearance).catch(() => {});
    return;
  }
  const studio = await local("studio");
  const picked = (await local("picked")) ?? [];
  const fallback = studio
    ? { ref: { kind: "studio" } as ThemeRef, theme: studio.theme }
    : picked[0]
      ? { ref: { kind: "picked", id: picked[0].id } as ThemeRef, theme: picked[0] }
      : { ref: { kind: "public", id: `preset-${presets[0].id}` } as ThemeRef, theme: presets[0] };
  await applyTo(tabId, fallback.ref, fallback.theme, "auto").catch(() => {});
  const all = await previews();
  all[tabId] = { ref: fallback.ref, theme: fallback.theme, appearance: "auto" };
  await setPreviews(all);
}

async function pickupTab(tabId: number, url?: string) {
  if (!originOf(url)) return;
  await ensureEngine(tabId);
  const { sample } = await send<ScanReply>(tabId, { type: "ts:scan" });
  const theme = parseTheme(themeFromScan(sample).theme);
  await locked(() => storeItem("theme", theme, false));
  await openForPublish(theme);
}

chrome.runtime.onInstalled.addListener(() => {
  void migrateStored();
  void writeEarly();
  void setTurn();
  void syncPinnedScripts();
  setupContextMenus();
});
chrome.runtime.onStartup.addListener(() => {
  void setTurn();
  void syncPinnedScripts();
  setupContextMenus();
});
chrome.permissions.onRemoved.addListener(() => void syncPinnedScripts());
// The popup can close while the permission prompt is open; finish pinning here.
chrome.permissions.onAdded.addListener(async () => {
  await syncPinnedScripts();
  if (await local("everywhere")) await showStandingEverywhere();
});

chrome.contextMenus?.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "themespace-studio") {
    void server().then((base) => chrome.tabs.create({ url: base }));
    return;
  }
  if (!tab?.id) return;
  if (info.menuItemId === "themespace-toggle")
    void toggleTab(tab.id, tab.url);
  else if (info.menuItemId === "themespace-pickup")
    void pickupTab(tab.id, tab.url).catch(() => {});
});

// Keyboard shortcuts: Alt+Shift+T toggles theming, Alt+Shift+P picks up the site.
chrome.commands?.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  if (command === "toggle-theme") await toggleTab(tab.id, tab.url);
  else if (command === "pick-site")
    await pickupTab(tab.id, tab.url).catch(() => {});
});

// Dev-only auto-reload: when `npm run watch` or `npm run build:dev` updates dist/chrome,
// automatically reload the unpacked extension without manual clicks in chrome://extensions.
if (__DEV__) {
  const DEV_BUILD_KEY = "__devBuildId";
  let activeBuildId: number | null = null;
  const checkDevBuild = async () => {
    try {
      const res = await fetch(chrome.runtime.getURL("dev-build.json"), {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { id?: number };
      if (typeof data.id !== "number") return;
      if (activeBuildId === null) {
        const stored = (
          (await chrome.storage.session?.get(DEV_BUILD_KEY).catch(() => ({}))) as
            | Record<string, unknown>
            | undefined
        )?.[DEV_BUILD_KEY];
        if (typeof stored === "number" && stored !== data.id) {
          await chrome.storage.session
            ?.set({ [DEV_BUILD_KEY]: data.id })
            .catch(() => {});
          chrome.runtime.reload();
          return;
        }
        activeBuildId = data.id;
        await chrome.storage.session
          ?.set({ [DEV_BUILD_KEY]: data.id })
          .catch(() => {});
      } else if (data.id !== activeBuildId) {
        activeBuildId = data.id;
        await chrome.storage.session
          ?.set({ [DEV_BUILD_KEY]: data.id })
          .catch(() => {});
        chrome.runtime.reload();
      }
    } catch {
      /* ignore while build is mid-write */
    }
  };
  void checkDevBuild();
  setInterval(() => void checkDevBuild(), 1500);
}
