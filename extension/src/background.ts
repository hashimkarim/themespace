import {
  fontCatalog,
  parseTheme,
  presets,
  resolve,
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
import { parseRules, type OverrideRule } from "./core/overrides";
import { themeFromScan } from "./core/scan";
import type {
  AppearanceChoice,
  BackgroundMessage,
  EngineMessage,
  EngineStatus,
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
const PINNED_SCRIPT = "themespace-pinned";

type Stored = {
  server?: string;
  picked?: Theme[];
  sites?: Record<string, SiteAssignment>;
  studio?: { theme: Theme; at: string };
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
  return send<EngineStatus>(tabId, {
    type: "ts:apply",
    theme,
    appearance,
    label: label(ref, theme),
    fonts: await fontChoice(),
    rules: await rulesFor(tabId),
  });
}

async function applyTo(
  tabId: number,
  ref: ThemeRef,
  theme: Theme,
  appearance: AppearanceChoice,
) {
  await ensureEngine(tabId);
  const status = await sendTheme(tabId, ref, theme, appearance);
  updateBadge(tabId, status.applied ? theme : undefined, status.appearance);
  return status;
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
  const all = await previews();
  const sites = (await local("sites")) ?? {};
  for (const { kind, item } of changed) {
    if (kind === "fonts") {
      if (fonts.pack?.id === item.id) {
        fonts.pack = item as FontPack;
        fontsMoved = true;
      }
      continue;
    }
    const theme = item as Theme;
    const shows = (ref: ThemeRef) => ref.kind === "picked" && ref.id === theme.id;
    for (const [tabId, preview] of Object.entries(all))
      if (shows(preview.ref)) {
        all[tabId] = { ...preview, theme };
        if (Number(tabId) !== except)
          applyTo(Number(tabId), preview.ref, theme, preview.appearance).catch(
            () => {},
          );
      }
    const origins = Object.keys(sites).filter((o) => shows(sites[o].ref));
    for (const origin of origins) sites[origin].theme = theme;
    if (origins.length)
      for (const tab of await chrome.tabs.query({})) {
        const origin = originOf(tab.url);
        if (
          tab.id !== undefined &&
          tab.id !== except &&
          origin &&
          origins.includes(origin) &&
          !all[tab.id]
        )
          applyTo(tab.id, sites[origin].ref, theme, sites[origin].appearance).catch(
            () => {},
          );
      }
  }
  await setPreviews(all);
  await chrome.storage.local.set({ sites, ...(fontsMoved ? { fonts } : {}) });
  if (fontsMoved) await showFonts();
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
 * One registered content script per pinned site, so one site the browser
 * rejects can't stop the others. Sites without granted access are skipped.
 */
async function syncPinnedScripts() {
  const sites = (await local("sites")) ?? {};
  const wanted = new Map<string, string>();
  for (const origin of Object.keys(sites)) {
    const pattern = sitePattern(origin);
    if (await chrome.permissions.contains({ origins: [pattern] }))
      wanted.set(
        `${PINNED_SCRIPT}-${pattern.replace(/[^a-z0-9]/gi, "_")}`,
        pattern,
      );
  }
  const existing = await chrome.scripting.getRegisteredContentScripts();
  const stale = existing
    .map((s) => s.id)
    .filter((id) => id.startsWith(PINNED_SCRIPT) && !wanted.has(id));
  if (stale.length)
    await chrome.scripting.unregisterContentScripts({ ids: stale });
  const have = new Set(existing.map((s) => s.id));
  for (const [id, pattern] of wanted)
    if (!have.has(id))
      try {
        await chrome.scripting.registerContentScripts([
          { id, matches: [pattern], js: [ENGINE], runAt: "document_idle" },
        ]);
      } catch (error) {
        console.warn("ThemeSpace couldn't register", pattern, error);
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
  return {
    origin,
    supported: Boolean(origin),
    status,
    assignment: origin ? (sites[origin] ?? null) : null,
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
  const all = await previews();
  const sites = (await local("sites")) ?? {};
  for (const [tabId, preview] of Object.entries(all))
    if (preview.ref.kind === "studio") {
      all[tabId] = { ...preview, theme };
      applyTo(Number(tabId), preview.ref, theme, preview.appearance).catch(
        () => {},
      );
    }
  await setPreviews(all);
  let changed = false;
  for (const site of Object.values(sites))
    if (site.ref.kind === "studio") {
      site.theme = theme;
      changed = true;
    }
  if (changed) {
    await chrome.storage.local.set({ sites });
    for (const tab of await chrome.tabs.query({})) {
      const origin = originOf(tab.url);
      const site = origin && sites[origin];
      if (tab.id && site && site.ref.kind === "studio" && !all[tab.id])
        applyTo(tab.id, site.ref, theme, site.appearance).catch(() => {});
    }
  }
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
      const all = await previews();
      delete all[message.tabId];
      await setPreviews(all);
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
      const all = await previews();
      const prev = all[tabId];
      if (prev)
        return applyTo(tabId, prev.ref, prev.theme, prev.appearance);
      const tab = await chrome.tabs.get(tabId);
      const origin = originOf(tab.url);
      const site = origin ? ((await local("sites")) ?? {})[origin] : null;
      if (site) {
        const theme =
          site.ref.kind === "studio"
            ? ((await local("studio"))?.theme ?? site.theme)
            : site.theme;
        return applyTo(tabId, site.ref, theme, site.appearance);
      }
      return null;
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
        const entry = raw as Partial<SiteAssignment>;
        try {
          const validTheme = parseTheme(entry.theme);
          const appearance: AppearanceChoice =
            entry.appearance === "dark" || entry.appearance === "light"
              ? entry.appearance
              : "auto";
          const ref: ThemeRef =
            entry.ref && typeof entry.ref === "object" && "kind" in entry.ref
              ? (entry.ref as ThemeRef)
              : { kind: "picked", id: validTheme.id };
          existingSites[origin] = { ref, theme: validTheme, appearance };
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
        !(chrome.runtime.getManifest().host_permissions ?? []).includes(pattern)
      )
        await chrome.permissions
          .remove({ origins: [pattern] })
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
      // Only files we ship; never a path from the page.
      const known = fontCatalog.some((f) =>
        f.files.some(([file]) => file === message.file),
      );
      if (!known) throw new Error("Unknown font.");
      const bytes = new Uint8Array(
        await (
          await fetch(chrome.runtime.getURL(`fonts/${message.file}`))
        ).arrayBuffer(),
      );
      let binary = "";
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return btoa(binary);
    }
    case "engine-ready": {
      // A page loaded with the engine: show its pinned theme unless a preview overrides it.
      const tabId = sender.tab?.id;
      const origin = originOf(sender.tab?.url ?? sender.url);
      if (tabId === undefined || !origin || injecting.has(tabId)) return null;
      const site = ((await local("sites")) ?? {})[origin];
      if (site && sender.frameId === 0) {
        const theme =
          site.ref.kind === "studio"
            ? ((await local("studio"))?.theme ?? site.theme)
            : site.theme;
        const status = await sendTheme(tabId, site.ref, theme, site.appearance);
        updateBadge(tabId, theme, status.appearance);
      }
      return null;
    }
    case "site-appearance-changed": {
      const tabId = sender.tab?.id;
      if (tabId === undefined || sender.frameId !== 0) return null;
      const next = message.appearance;
      if (next !== "dark" && next !== "light") return null;
      const all = await previews();
      let activeTheme: Theme | undefined;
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
  await locked(async () => {
    const all = await previews();
    if (!all[tabId]) return;
    delete all[tabId];
    await setPreviews(all);
  });
});
chrome.tabs.onRemoved.addListener(async (tabId) => {
  await locked(() => setPanel(tabId, false));
  const all = await previews();
  if (all[tabId]) {
    delete all[tabId];
    await setPreviews(all);
  }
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
      const all = await previews();
      delete all[tabId];
      await setPreviews(all);
      await send(tabId, { type: "ts:revert" });
      updateBadge(tabId);
      return;
    }
  } catch {
    /* not applied yet */
  }
  const sites = (await local("sites")) ?? {};
  const site = sites[origin];
  if (site) {
    const theme =
      site.ref.kind === "studio"
        ? ((await local("studio"))?.theme ?? site.theme)
        : site.theme;
    await applyTo(tabId, site.ref, theme, site.appearance).catch(() => {});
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
  void syncPinnedScripts();
  setupContextMenus();
});
chrome.runtime.onStartup.addListener(() => {
  void syncPinnedScripts();
  setupContextMenus();
});
chrome.permissions.onRemoved.addListener(() => void syncPinnedScripts());
// The popup can close while the permission prompt is open; finish pinning here.
chrome.permissions.onAdded.addListener(() => void syncPinnedScripts());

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
