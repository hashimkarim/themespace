import { resolve, slugify, type Theme } from "../../../web/lib/theme";
import { parseFontChoice } from "../../../web/lib/fonts";
import { Faces } from "../ui/faces";
import { FontsView, fontUiCss, newId } from "../ui/fonts";
import type {
  AppearanceChoice,
  BackgroundMessage,
  Library,
  PopupEvent,
  TabState,
  ThemeEntry,
  ThemeRef,
} from "../shared/messages";
import { sitePattern } from "../shared/messages";

declare const __DEV__: boolean;
const fontSheet = new CSSStyleSheet();
fontSheet.replaceSync(fontUiCss);
document.adoptedStyleSheets = [fontSheet];
if (!__DEV__) document.getElementById("server-change")?.remove();

const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
type Tab = "all" | "studio" | "picked" | "community";
type Section = "themes" | "fonts" | "sites";

let tabId = -1;
let library: Library | null = null;
let state: TabState | null = null;
let current: ThemeEntry | null = null;
let appearance: AppearanceChoice = "auto";
let picked: Theme | null = null;
let tab: Tab = "all";
let section: Section = "themes";
let filterQuery = "";

async function call<T>(message: BackgroundMessage): Promise<T> {
  const reply = await chrome.runtime.sendMessage(message);
  if (!reply?.ok) throw new Error(reply?.error ?? "Something went wrong.");
  return reply.value as T;
}
function toast(text: string, error = false) {
  const el = $("toast");
  el.textContent = text;
  el.classList.toggle("error", error);
  el.hidden = false;
  clearTimeout((toast as { timer?: number }).timer);
  (toast as { timer?: number }).timer = window.setTimeout(
    () => (el.hidden = true),
    2600,
  );
}
const guard =
  <A extends unknown[]>(fn: (...args: A) => Promise<void>) =>
  (...args: A) =>
    fn(...args).catch((error: Error) => toast(error.message, true));

function swatches(theme: Theme, large = false) {
  const c = resolve(theme, theme.defaultAppearance);
  const el = document.createElement("div");
  el.className = large ? "swatches large" : "swatches";
  for (const color of [
    c.background,
    c.surface,
    c.foreground,
    c.accent,
    c.accentFill,
  ]) {
    const i = document.createElement("i");
    i.style.background = color;
    el.append(i);
  }
  return el;
}
const sameRef = (a?: ThemeRef, b?: ThemeRef) =>
  !!a &&
  !!b &&
  a.kind === b.kind &&
  (a.kind === "studio" ||
    (a as { id: string }).id === (b as { id: string }).id);

function entries(): ThemeEntry[] {
  if (!library) return [];
  const studio: ThemeEntry[] = library.studio
    ? [
        {
          ref: { kind: "studio" },
          theme: library.studio.theme,
          detail: library.studio.live ? "Studio, live" : "Studio draft",
        },
      ]
    : [];
  const yours = library.picked.map((theme): ThemeEntry => ({
    ref: { kind: "picked", id: theme.id },
    theme,
    detail: theme.parent
      ? `From ${theme.parent.name}`
      : theme.description.replace(/ with ThemeSpace Companion\.$/, "") ||
        "Yours",
  }));
  const community = library.community.map((row): ThemeEntry => ({
    ref: { kind: "public", id: row.id },
    theme: row.theme,
    detail: row.preset ? "Starter" : `By ${row.theme.author}`,
  }));
  if (tab === "picked") return [...studio, ...yours];
  if (tab === "community") return community;
  return [...studio, ...yours, ...community];
}

function themeCssVariables(theme: Theme) {
  const mode = theme.defaultAppearance;
  const c = resolve(theme, mode);
  const kebab = (s: string) =>
    s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
  return (
    `/* ${theme.name} (${mode}) · ThemeSpace Companion */\n:root {\n` +
    Object.entries(c)
      .map(([k, v]) => `  --ts-${kebab(k)}: ${v};`)
      .join("\n") +
    `\n}\n`
  );
}
function downloadJson(theme: Theme) {
  const blob = new Blob([JSON.stringify(theme, null, 2) + "\n"], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slugify(theme.name)}.theme.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const faces = new Faces();
/** Your version of what's showing: presets that aren't yours get a copy. */
function ownTheme(): Theme | null {
  if (!current) return null;
  if (current.ref.kind === "picked") return current.theme;
  const { parent: _parent, ...rest } = current.theme;
  return {
    ...rest,
    id: newId(rest.name),
    name: `${rest.name.slice(0, 70)} (custom)`,
    parent: { id: slugify(rest.id), name: rest.name, author: rest.author },
  };
}
const fontsView = new FontsView(
  {
    save: async (fonts) => {
      if (library) library.fonts = fonts;
      await call({
        type: "set-fonts",
        fonts,
        ...(state?.supported ? { tabId } : {}),
      });
    },
    attempt: async (fonts) => {
      if (state?.supported) await call({ type: "try-fonts", tabId, fonts });
    },
    savePack: async (pack) => {
      await call({ type: "save-custom", kind: "fonts", item: pack });
      await refresh();
    },
    deletePack: async (pack) => {
      await call({ type: "delete-pack", id: pack.id });
      await refresh();
    },
    attach: async (families, pack) => {
      const theme = ownTheme();
      if (!theme) return;
      const next: Theme = { ...theme, fonts: { ...families } };
      delete next.fontPack;
      if (pack)
        next.fontPack = { id: pack.id, name: pack.name, author: pack.author };
      await call({ type: "save-custom", kind: "theme", item: next });
      await preview({ ref: { kind: "picked", id: next.id }, theme: next });
      await refresh();
    },
    fail: (message) => toast(message, true),
    resized: () => {},
  },
  faces,
);
function renderFonts() {
  if (!$("fonts").contains(fontsView.el)) $("fonts").append(fontsView.el);
  if (!library) return;
  fontsView.update({
    fonts: parseFontChoice(library.fonts),
    theme: current?.theme ?? null,
    packs: library.packs,
    communityPacks: library.communityPacks,
  });
}

function renderList() {
  for (const button of document.querySelectorAll<HTMLButtonElement>(
    "[data-section]",
  ))
    button.setAttribute(
      "aria-selected",
      String(button.dataset.section === section),
    );
  for (const button of document.querySelectorAll<HTMLButtonElement>(
    "[data-tab]",
  ))
    button.setAttribute("aria-pressed", String(button.dataset.tab === tab));
  const list = $("list");
  $("fonts").hidden = section !== "fonts";
  list.hidden = $("filters").hidden = section === "fonts";
  $("sources").hidden = section !== "themes";
  if (section === "fonts") return renderFonts();
  list.replaceChildren();
  const q = filterQuery.trim().toLowerCase();
  if (section === "sites") {
    const pinnedSites = Object.entries(library?.sites ?? {}).filter(
      ([origin, assignment]) =>
        !q ||
        origin.toLowerCase().includes(q) ||
        assignment.theme.name.toLowerCase().includes(q),
    );
    if (!pinnedSites.length) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = q
        ? "No pinned sites match your filter."
        : "Sites you always theme appear here.";
      list.append(li);
      return;
    }
    for (const [origin, assignment] of pinnedSites) {
      const li = document.createElement("li");
      const host = new URL(origin).host;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "entry";
      button.setAttribute("aria-current", String(state?.origin === origin));
      const text = document.createElement("span");
      const name = document.createElement("b");
      name.textContent = host;
      const detail = document.createElement("small");
      detail.textContent = `${assignment.theme.name} · ${assignment.appearance}`;
      text.append(name, detail);
      button.append(swatches(assignment.theme), text);
      button.addEventListener(
        "click",
        guard(async () => {
          await chrome.tabs.create({ url: origin });
        }),
      );
      const unpin = iconButton("×", `Unpin ${host}`, async () => {
        await call({ type: "assign", origin, assignment: null });
        await Promise.all([refresh(), refreshTab()]);
        toast(`Unpinned ${host}.`);
      });
      unpin.classList.add("always");
      li.append(button, unpin);
      list.append(li);
    }
    return;
  }
  const items = entries().filter(
    (e) =>
      !q ||
      e.theme.name.toLowerCase().includes(q) ||
      (e.detail ?? "").toLowerCase().includes(q),
  );
  if (!items.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = q
      ? "No themes match your search."
      : tab === "picked"
        ? "Themes you make or pick up from websites appear here."
        : (library?.communityError ?? "No published themes yet.");
    list.append(li);
    return;
  }
  for (const entry of items) {
    const li = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "entry";
    button.disabled = !state?.supported;
    button.setAttribute(
      "aria-current",
      String(sameRef(current?.ref, entry.ref)),
    );
    const text = document.createElement("span");
    const name = document.createElement("b");
    if (entry.ref.kind === "studio" && library?.studio?.live) {
      const dot = document.createElement("i");
      dot.className = "live-badge";
      name.append(dot);
    }
    name.append(entry.theme.name);
    const detail = document.createElement("small");
    detail.textContent = entry.detail ?? "";
    text.append(name, detail);
    button.append(swatches(entry.theme), text);
    button.addEventListener(
      "click",
      guard(() => preview(entry)),
    );
    li.append(button);
    if (entry.ref.kind === "picked") {
      const dl = iconButton(
        "↓",
        `Download ${entry.theme.name} JSON`,
        async () => {
          downloadJson(entry.theme);
          toast(`Downloaded ${entry.theme.name} JSON.`);
        },
      );
      const open = iconButton(
        "↗",
        `Open ${entry.theme.name} in ThemeSpace`,
        () => call({ type: "publish", theme: entry.theme }),
      );
      const remove = iconButton("×", `Delete ${entry.theme.name}`, async () => {
        await call({ type: "delete-picked", id: entry.theme.id });
        await refresh();
      });
      li.append(dl, open, remove);
    }
    list.append(li);
  }
}
function iconButton(text: string, label: string, run: () => Promise<unknown>) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "icon-button";
  button.textContent = text;
  button.title = label;
  button.setAttribute("aria-label", label);
  button.addEventListener(
    "click",
    guard(async () => void (await run())),
  );
  return button;
}

function renderSite() {
  const supported = !!state?.supported;
  $("unsupported").hidden = supported;
  $("controls").hidden = !supported;
  $("pin-row").hidden = !supported;
  $("pickup").hidden = !supported || !!picked;
  $("host").textContent = state?.origin
    ? new URL(state.origin).host
    : "This page";
  const on = !!state?.status?.applied;
  $("state").textContent = on
    ? (state!.status!.label ?? "Themed")
    : "Original colors";
  const shown = $("now-swatches");
  shown.hidden = !on || !current;
  if (current) shown.replaceChildren(...swatches(current.theme).childNodes);
  const power = $<HTMLInputElement>("power");
  power.hidden = !supported;
  power.checked = on;
  power.disabled = !on && !current;
  $<HTMLButtonElement>("peek").disabled = !on;
  for (const button of document.querySelectorAll<HTMLButtonElement>(
    "[data-appearance]",
  )) {
    button.disabled = !on;
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.appearance === appearance),
    );
  }
  const pin = $<HTMLInputElement>("pin");
  pin.checked = !!state?.assignment;
  pin.disabled = !current && !state?.assignment;
  $("pin-detail").textContent = state?.assignment
    ? `${state.assignment.theme.name} loads every time you visit`
    : current
      ? "Always use this theme here"
      : "Pick a theme to use it here every time";
}
function renderAccount() {
  const account = $<HTMLAnchorElement>("account");
  const base = library?.server ?? "https://themespace.app";
  account.href = library?.user ? `${base}/account` : `${base}/account/sign-in`;
  account.textContent = library?.user
    ? library.user.displayName ||
      library.user.name ||
      library.user.email ||
      "Signed in"
    : "Sign in";
  $("server-label").textContent = `Synced with ${new URL(base).host}`;
  $<HTMLAnchorElement>("open-studio").href = base;
  void chrome.permissions
    .contains({ origins: [sitePattern(base)] })
    .then((granted) => {
      $("sync-grant").hidden = granted;
    })
    .catch(() => {
      $("sync-grant").hidden = true;
    });
}
function renderSync() {
  if (!library) return;
  const { sync, user } = library;
  const auto = $<HTMLInputElement>("auto-sync");
  auto.checked = sync.auto;
  auto.disabled = $<HTMLButtonElement>("sync-now").disabled = !user;
  $("sync-state").textContent = !user
    ? "Sign in to sync your themes"
    : sync.conflicts.length
      ? `${sync.conflicts.length} to resolve in Customize`
      : sync.error ||
        (sync.waiting
          ? `${sync.waiting} ${sync.waiting === 1 ? "change" : "changes"} to sync`
          : sync.at
            ? "Synced"
            : "Nothing to sync");
  // One account action at a time: sign in first, then sync.
  $("sync-now").hidden = !user;
  $("auto-sync").parentElement!.hidden = !user;
}
function renderPicked() {
  // The result takes the place of the buttons that made it, so nothing grows.
  $("picked-result").hidden = !picked;
  $("pickup").hidden = !!picked || !state?.supported;
  if (!picked) return;
  $("picked-swatches").replaceChildren(...swatches(picked).childNodes);
  $<HTMLInputElement>("picked-name").value = picked.name;
}

async function preview(entry: ThemeEntry) {
  await call({ type: "preview", tabId, entry, appearance });
  current = entry;
  // Keep a pinned site's choice in step with what's showing.
  if (state?.origin && state.assignment)
    await call({
      type: "assign",
      origin: state.origin,
      assignment: { ref: entry.ref, theme: entry.theme, appearance },
    });
  await refreshTab();
}

async function refreshTab() {
  state = await call<TabState>({ type: "tab-state", tabId });
  if (!current) {
    if (state.preview)
      current = { ref: state.preview.ref, theme: state.preview.theme };
    else if (state.assignment)
      current = { ref: state.assignment.ref, theme: state.assignment.theme };
  }
  if (state.preview) appearance = state.preview.appearance;
  else if (state.assignment) appearance = state.assignment.appearance;
  renderSite();
  renderList();
}
async function refresh(quick = false) {
  const next = await call<Library>({ type: "library", quick });
  if (quick) {
    // What this device knows, at once; the account and community follow.
    library = next;
    renderList();
    return;
  }
  library = next;
  if (current?.ref.kind === "studio" && library.studio)
    current = { ...current, theme: library.studio.theme };
  renderAccount();
  renderSync();
  renderList();
}

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-tab]"))
  button.addEventListener("click", () => {
    tab = button.dataset.tab as Tab;
    renderList();
  });
for (const button of document.querySelectorAll<HTMLButtonElement>(
  "[data-appearance]",
))
  button.addEventListener(
    "click",
    guard(async () => {
      appearance = button.dataset.appearance as AppearanceChoice;
      renderSite();
      if (current && state?.status?.applied) await preview(current);
    }),
  );
$("customize").addEventListener(
  "click",
  guard(async () => {
    await call({ type: "open-panel", tabId });
    // The panel lives on the page; the popup would only cover it.
    window.close();
  }),
);
/** Must run inside the click: Firefox refuses a request made after an await. */
function askToSync(): Promise<boolean> {
  const { browser_specific_settings: own } = chrome.runtime.getManifest() as {
    browser_specific_settings?: {
      gecko?: { data_collection_permissions?: { optional?: string[] } };
    };
  };
  const data_collection = own?.gecko?.data_collection_permissions?.optional;
  if (!data_collection) return Promise.resolve(true);
  return chrome.permissions
    .request({ data_collection } as chrome.permissions.Permissions)
    .catch(() => true);
}
$("sync-now").addEventListener(
  "click",
  guard(async () => {
    if (!(await askToSync()))
      return toast("Sync needs your permission first.", true);
    $("sync-state").textContent = "Syncing…";
    await call({ type: "sync" }).finally(refresh);
  }),
);
$("auto-sync").addEventListener(
  "change",
  guard(async () => {
    const on = $<HTMLInputElement>("auto-sync").checked;
    if (on && !(await askToSync())) {
      $<HTMLInputElement>("auto-sync").checked = false;
      return toast("Sync needs your permission first.", true);
    }
    await call({ type: "set-auto-sync", on }).finally(refresh);
  }),
);
$("power").addEventListener(
  "change",
  guard(async () => {
    // Off keeps the theme selected, so on brings the same one back.
    if (!$<HTMLInputElement>("power").checked)
      await call({ type: "revert", tabId });
    else if (current)
      await call({ type: "preview", tabId, entry: current, appearance });
    await refreshTab();
  }),
);
const menu = $("menu"),
  menuButton = $("menu-button");
function showMenu(open: boolean) {
  menu.hidden = !open;
  menuButton.setAttribute("aria-expanded", String(open));
}
menuButton.addEventListener("click", () => showMenu(menu.hidden === true));
document.addEventListener("click", (event) => {
  if (!menu.hidden && !menuButton.contains(event.target as Node))
    showMenu(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || menu.hidden) return;
  event.preventDefault();
  showMenu(false);
  menuButton.focus();
});
$("picked-close").addEventListener("click", () => {
  picked = null;
  renderPicked();
});
for (const button of document.querySelectorAll<HTMLButtonElement>(
  "[data-section]",
))
  button.addEventListener("click", () => {
    if (section === "fonts") fontsView.close();
    section = button.dataset.section as Section;
    renderList();
  });
let peeking = false;
const startPeek = guard(async () => {
  if (peeking || !state?.status?.applied) return;
  peeking = true;
  await call({ type: "peek", tabId, active: true });
});
const stopPeek = guard(async () => {
  if (!peeking) return;
  peeking = false;
  await call({ type: "peek", tabId, active: false });
});
const peekBtn = $("peek");
peekBtn.addEventListener("pointerdown", startPeek);
peekBtn.addEventListener("pointerup", stopPeek);
peekBtn.addEventListener("pointerleave", stopPeek);
peekBtn.addEventListener("pointercancel", stopPeek);
peekBtn.addEventListener("blur", stopPeek);
peekBtn.addEventListener("keydown", (e) => {
  if (e.key === " " || e.key === "Enter") startPeek();
});
peekBtn.addEventListener("keyup", (e) => {
  if (e.key === " " || e.key === "Enter") stopPeek();
});
$("backup-export").addEventListener(
  "click",
  guard(async () => {
    const data = {
      version: 1,
      exportedAt: new Date().toISOString(),
      picked: library?.picked ?? [],
      sites: library?.sites ?? {},
      fonts: library?.fonts,
      packs: library?.packs ?? [],
      rules: library?.rules ?? {},
    };
    const blob = new Blob([JSON.stringify(data, null, 2) + "\n"], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "themespace-companion-backup.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(
      `Backed up ${data.picked.length} themes & ${Object.keys(data.sites).length} pinned sites.`,
    );
  }),
);
$("backup-import").addEventListener("click", () => {
  $<HTMLInputElement>("backup-input").click();
});
$("backup-input").addEventListener(
  "change",
  guard(async () => {
    const input = $<HTMLInputElement>("backup-input");
    const file = input.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as {
        picked?: unknown[];
        sites?: Record<string, unknown>;
        fonts?: unknown;
        packs?: unknown[];
        rules?: Record<string, unknown>;
      };
      const result = await call<{ pickedCount: number; siteCount: number }>({
        type: "import-backup",
        picked: Array.isArray(parsed.picked) ? parsed.picked : [],
        sites:
          parsed.sites && typeof parsed.sites === "object" ? parsed.sites : {},
        fonts: parsed.fonts,
        packs: Array.isArray(parsed.packs) ? parsed.packs : [],
        rules:
          parsed.rules && typeof parsed.rules === "object" ? parsed.rules : {},
      });
      await Promise.all([refresh(), refreshTab()]);
      toast(
        `Restored ${result.pickedCount} themes & ${result.siteCount} pinned sites.`,
      );
    } finally {
      input.value = "";
    }
  }),
);
$("pin").addEventListener(
  "change",
  guard(async () => {
    const pin = $<HTMLInputElement>("pin");
    if (!state?.origin) return;
    if (pin.checked && current) {
      // Ask for this one site only. The request must start inside the click
      // (Firefox rejects it after an await), and the assignment is saved
      // alongside it: the popup can close during the prompt, and the
      // background finishes pinning once access is granted.
      const request = chrome.permissions.request({
        origins: [sitePattern(state.origin)],
      });
      const saved = call({
        type: "assign",
        origin: state.origin,
        assignment: { ref: current.ref, theme: current.theme, appearance },
      });
      const [granted] = await Promise.all([request, saved]);
      if (!granted) {
        await call({ type: "assign", origin: state.origin, assignment: null });
        pin.checked = false;
        return toast(
          "ThemeSpace needs access to this site to theme it on every visit.",
          true,
        );
      }
      // Re-run assign now that permission is granted so the pinned script registers immediately.
      await call({
        type: "assign",
        origin: state.origin,
        assignment: { ref: current.ref, theme: current.theme, appearance },
      });
      if (!state.status?.applied) await preview(current);
      toast(
        `${current.theme.name} will load on ${new URL(state.origin).host}.`,
      );
    } else {
      await call({ type: "assign", origin: state.origin, assignment: null });
      toast("This site will load with its own colors.");
    }
    await Promise.all([refresh(), refreshTab()]);
  }),
);
$("scan").addEventListener(
  "click",
  guard(async () => {
    const button = $<HTMLButtonElement>("scan");
    button.disabled = true;
    button.textContent = "Reading…";
    try {
      picked = await call<Theme>({ type: "scan", tabId });
      renderPicked();
    } finally {
      button.disabled = false;
      button.textContent = "Pick up theme";
    }
  }),
);
$("picked-name").addEventListener("input", () => {
  if (!picked) return;
  const next = $<HTMLInputElement>("picked-name").value.trim();
  if (next) picked = { ...picked, name: next.slice(0, 80) };
});
$("search").addEventListener("input", () => {
  filterQuery = $<HTMLInputElement>("search").value;
  renderList();
});
$("copy-css").addEventListener(
  "click",
  guard(async () => {
    if (!picked) return;
    await navigator.clipboard.writeText(themeCssVariables(picked));
    toast(`Copied ${picked.name} CSS variables.`);
  }),
);
$("save-picked").addEventListener(
  "click",
  guard(async () => {
    if (!picked) return;
    const { name } = picked;
    await call({ type: "save-picked", theme: picked });
    picked = null;
    renderPicked();
    section = "themes";
    tab = "picked";
    await refresh();
    toast(`Saved ${name}. Use it on any site.`);
  }),
);
$("publish-picked").addEventListener(
  "click",
  guard(async () => {
    if (!picked) return;
    await call({ type: "save-picked", theme: picked });
    await call({ type: "publish", theme: picked });
  }),
);
$("grant-sync").addEventListener(
  "click",
  guard(async () => {
    const base = library?.server ?? "https://themespace.app";
    const granted = await chrome.permissions.request({
      origins: [sitePattern(base)],
    });
    if (!granted) {
      return toast(
        "ThemeSpace needs permission to sync your account and draft.",
        true,
      );
    }
    $("sync-grant").hidden = true;
    await refresh();
    toast("ThemeSpace sync enabled.");
  }),
);
$("server-change")?.addEventListener(
  "click",
  guard(async () => {
    const next = prompt(
      "ThemeSpace address (for local development, e.g. http://localhost:5173):",
      library?.server,
    );
    if (!next) return;
    await call({ type: "set-server", server: next });
    await refresh();
  }),
);

function pickInitialTab() {
  renderList();
  $("list")
    .querySelector('[aria-current="true"]')
    ?.scrollIntoView({ block: "center" });
}

chrome.runtime.onMessage.addListener((message: PopupEvent) => {
  if (message?.type === "tab-appearance-changed" && message.tabId === tabId) {
    appearance = message.appearance;
    if (state?.status) state.status.appearance = message.appearance;
    if (state?.preview) state.preview.appearance = message.appearance;
    if (state?.assignment) state.assignment.appearance = message.appearance;
    if (state?.origin && library?.sites[state.origin]) {
      library.sites[state.origin].appearance = message.appearance;
      if (section === "sites") renderList();
    }
    renderSite();
  }
  return false;
});

guard(async () => {
  const [active] = await chrome.tabs.query({
    active: true,
    currentWindow: true,
  });
  // Development builds let tests point the popup at a specific tab.
  const forced = __DEV__
    ? Number(new URLSearchParams(location.search).get("tab"))
    : 0;
  if (forced) {
    tabId = forced;
    await refreshTab();
    await refresh();
    pickInitialTab();
    return;
  }
  tabId = active?.id ?? -1;
  await refreshTab();
  await refresh(true);
  await refresh();
  pickInitialTab();
})();

// A font being looked at is never kept just because the popup closed.
window.addEventListener("pagehide", () => fontsView.close());
