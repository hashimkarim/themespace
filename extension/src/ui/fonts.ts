import {
  fontRoleLabels,
  fontRoles,
  packFamilies,
  resolveFonts,
  starterPacks,
  type FontChoice,
  type FontFamilies,
  type FontPack,
  type FontRole,
} from "../../../web/lib/fonts";
import {
  fontCatalog,
  isFamily,
  isOwnFont,
  languages,
  slugify,
  type FontCategory,
  type Theme,
} from "../../../web/lib/theme";
import { checkFont, maxFontBytes } from "../../../web/lib/own-fonts";
import type { BackgroundMessage } from "../shared/messages";
import { Faces, faceStack } from "./faces";

/** Everything about fonts, the same in the popup and in custom mode. */
export type FontsState = {
  fonts: FontChoice;
  theme: Theme | null;
  packs: FontPack[];
  communityPacks: FontPack[];
};
export type FontsHost = {
  /** Keep a choice. */
  save(fonts: FontChoice): Promise<unknown>;
  /** Show a choice on the page without keeping it; null goes back. */
  attempt(fonts: FontChoice | null): Promise<unknown>;
  savePack(pack: FontPack): Promise<unknown>;
  deletePack(pack: FontPack): Promise<unknown>;
  /** Give the theme these fonts, or none. */
  attach(fonts: FontFamilies, pack: FontPack | null): Promise<unknown>;
  fail(message: string): void;
  resized(): void;
};
type Group = FontCategory | "all" | "own";
const categories: [Group, string][] = [
  ["all", "All"],
  ["sans", "Sans"],
  ["serif", "Serif"],
  ["display", "Display"],
  ["hand", "Script"],
  ["mono", "Mono"],
  ["own", "Yours"],
];
const names: Record<string, string> = {
  "system-ui": "System sans",
  "ui-serif": "System serif",
  "ui-monospace": "System mono",
};
export const fontName = (family: string) => names[family] ?? family;
const category = new Map(fontCatalog.map((f) => [f.name, f.category]));
const stackOf = (family: string) =>
  faceStack(
    family,
    { mono: "monospace", serif: "serif", hand: "cursive" }[
      category.get(family) as string
    ] ?? "sans-serif",
  );

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text = "",
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}
function button(className: string, text: string, run: () => void, label = "") {
  const el = make("button", className, text);
  el.type = "button";
  if (label) el.setAttribute("aria-label", label);
  el.addEventListener("click", (event) => {
    if (event.isTrusted) run();
  });
  return el;
}

async function ask<T>(message: BackgroundMessage): Promise<T> {
  const reply = await chrome.runtime.sendMessage(message);
  if (!reply?.ok) throw new Error(reply?.error ?? "Something went wrong.");
  return reply.value as T;
}
type LocalFonts = { queryLocalFonts?: () => Promise<{ family: string }[]> };
/**
 * Only on the extension's own pages: asking from the panel would ask for, and
 * give the answer to, the website it's on.
 */
const listInstalled =
  location.protocol.endsWith("-extension:") && "queryLocalFonts" in window
    ? () => (window as LocalFonts).queryLocalFonts!()
    : null;

/** A searchable list of every font, each name set in its own face. */
export class FontBrowser {
  readonly el = make("div", "fb");
  private search = make("input", "fb-search");
  private chips = make("div", "fb-chips");
  private list = make("div", "fb-list");
  private rows: (string | undefined)[] = [];
  private cursor = -1;
  private group: Group = "all";
  private script = "";
  private language = make("select", "fb-language");
  private footer = make("div", "fb-own");
  private added: string[] = [];
  private installed: string[] = [];
  private recent: string[] = [];
  private trying: ReturnType<typeof setTimeout> | undefined;
  private seen = new IntersectionObserver(
    (entries) => {
      for (const entry of entries)
        if (entry.isIntersecting) {
          this.seen.unobserve(entry.target);
          void this.faces.load((entry.target as HTMLElement).dataset.font!);
        }
    },
    { root: this.list, rootMargin: "60px" },
  );
  constructor(
    private faces: Faces,
    private options: {
      label: string;
      value?: string;
      none: string;
      group: Group;
      fail(message: string): void;
      /** Shown while looking; called with the starting font when leaving without choosing. */
      attempt(family?: string): void;
      pick(family?: string): void;
      cancel(): void;
    },
  ) {
    this.group = options.group;
    const top = make("div", "fb-top");
    top.append(
      button("fv-icon", "←", () => this.cancel(), "Back"),
      make("strong", "", options.label),
    );
    this.search.type = "search";
    this.search.placeholder = `Search ${fontCatalog.length} fonts`;
    this.search.setAttribute("role", "combobox");
    this.search.setAttribute("aria-label", `Search fonts for ${options.label}`);
    this.search.setAttribute("aria-expanded", "true");
    this.search.setAttribute("aria-controls", "fb-list");
    this.list.id = "fb-list";
    this.list.setAttribute("role", "listbox");
    this.list.setAttribute("aria-label", "Fonts");
    for (const [id, text] of categories) {
      const chip = button("", text, () => {
        this.group = id;
        this.search.value = "";
        this.fill();
        this.search.focus();
      });
      chip.dataset.group = id;
      this.chips.append(chip);
    }
    this.search.addEventListener("input", () => this.fill());
    this.language.setAttribute("aria-label", "Language");
    this.language.append(
      new Option("Any language", ""),
      ...languages.map(([id, text]) => new Option(text, id)),
    );
    this.language.addEventListener("change", (event) => {
      if (!event.isTrusted) return;
      this.script = this.language.value;
      this.fill();
    });
    this.el.addEventListener("keydown", (event) => {
      const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 7, PageUp: -7 }[
        event.key
      ];
      if (step) {
        event.preventDefault();
        this.move(
          Math.max(0, Math.min(this.rows.length - 1, this.cursor + step)),
          true,
        );
      } else if (event.key === "Enter" && event.target === this.search) {
        event.preventDefault();
        if (this.cursor >= 0) this.choose(this.rows[this.cursor]);
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this.cancel();
      }
    });
    this.el.append(
      top,
      this.search,
      this.chips,
      this.language,
      this.list,
      this.footer,
    );
  }
  private attempt(work: Promise<unknown>) {
    work.catch((error: Error) => this.options.fail(error.message));
  }
  /** Read what's on this device, then show it. */
  private async own() {
    this.added = await ask<string[]>({ type: "own-fonts" });
    const { installedFonts } = await chrome.storage.local.get("installedFonts");
    this.installed = Array.isArray(installedFonts)
      ? installedFonts.filter(isFamily)
      : [];
  }
  private async add(files: File[]) {
    for (const file of files) {
      if (file.size > maxFontBytes)
        throw new Error("Choose font files under 10 MB.");
      const bytes = new Uint8Array(await file.arrayBuffer());
      await checkFont(bytes.buffer);
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000)
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      this.faces.forget(
        await ask<string>({ type: "add-font", name: file.name, data: btoa(binary) }),
      );
    }
    await this.own();
    this.fill();
  }
  private ownTools() {
    this.footer.hidden = this.group !== "own" || !!this.search.value.trim();
    if (this.footer.hidden) return this.footer.replaceChildren();
    const files = make("input");
    files.type = "file";
    files.multiple = true;
    files.hidden = true;
    files.accept = ".woff2,.woff,.ttf,.otf";
    files.setAttribute("aria-label", "Font files");
    files.addEventListener("change", () => {
      // Nobody but the person can put files in here.
      if (files.files?.length)
        this.attempt(this.add([...files.files]));
    });
    const bar = make("div", "fv-actions");
    bar.append(button("fv-btn", "Add font files", () => files.click()));
    if (listInstalled)
      bar.append(
        button("fv-btn", "Show installed", () =>
          this.attempt(
            listInstalled().then(async (found) => {
              await chrome.storage.local.set({
                installedFonts: [...new Set(found.map((f) => f.family))]
                  .filter((f) => isFamily(f) && isOwnFont(f))
                  .sort((a, b) => a.localeCompare(b)),
              });
              await this.own();
              this.fill();
            }),
          ),
        ),
      );
    const remove = make("div", "fb-remove");
    for (const family of this.added)
      remove.append(
        button(
          "",
          `× ${family}`,
          () =>
            this.attempt(
              ask({ type: "delete-font", family }).then(async () => {
                this.faces.forget(family);
                await this.own();
                this.fill();
              }),
            ),
          `Remove ${family}`,
        ),
      );
    this.footer.replaceChildren(
      bar,
      files,
      remove,
      make(
        "p",
        "fv-note",
        "Added fonts stay in this browser. Themes only remember their names.",
      ),
    );
  }
  async start() {
    const stored = (await chrome.storage.local.get("recentFonts"))
      .recentFonts as unknown;
    this.recent = Array.isArray(stored)
      ? stored.filter(isFamily)
      : [];
    this.fill();
    this.search.focus();
    await this.own().catch(() => {});
    if (this.added.length || this.installed.length) this.fill();
  }
  private fill() {
    const q = this.search.value.trim().toLowerCase();
    for (const chip of this.chips.children)
      chip.setAttribute(
        "aria-pressed",
        String(!q && (chip as HTMLElement).dataset.group === this.group),
      );
    const own =
      this.group === "own" || q
        ? [...new Set([...this.added, ...this.installed])]
        : this.group === "all"
          ? this.added
          : [];
    const match = [
      ...own,
      ...fontCatalog
        .filter(
          (f) =>
            (q || this.group === "all" || f.category === this.group) &&
            (!this.script || f.scripts.some(([s]) => s === this.script)),
        )
        .map((f) => f.name),
    ].filter((f) => `${f} ${fontName(f)}`.toLowerCase().includes(q));
    const typed = this.search.value.trim();
    const guess =
      q &&
      isFamily(typed) &&
      isOwnFont(typed) &&
      !match.some((f) => f.toLowerCase() === q)
        ? [typed]
        : [];
    this.language.hidden = this.group === "own" && !q;
    this.ownTools();
    const first = q ? [] : this.recent.filter((f) => match.includes(f));
    this.rows = [
      ...(q || this.group === "own" ? [] : [undefined]),
      ...first,
      ...match.filter((f) => !first.includes(f)),
      ...guess,
    ];
    this.seen.disconnect();
    this.list.replaceChildren(
      ...this.rows.map((family, i) => {
        const row = button("fb-row", "", () => this.choose(family));
        row.id = `fb-${i}`;
        row.tabIndex = -1;
        row.setAttribute("role", "option");
        row.setAttribute(
          "aria-selected",
          String(family === this.options.value),
        );
        const text = make(
          "span",
          "",
          family ? fontName(family) : this.options.none,
        );
        if (family) {
          text.style.fontFamily = stackOf(family);
          row.dataset.font = family;
          this.seen.observe(row);
        }
        row.append(text);
        // Any installed font works by name, even where it can't be listed.
        if (family && guess[0] === family)
          row.append(make("small", "", "If installed"));
        if (family === this.options.value) row.append(make("i", "", "✓"));
        row.addEventListener("pointermove", () => {
          if (this.cursor !== i) this.move(i, false);
        });
        return row;
      }),
    );
    if (!this.rows.length)
      this.list.append(
        make(
          "p",
          "fv-note",
          this.group === "own" && !q
            ? "Add font files, or type the name of one that's installed."
            : "No fonts match.",
        ),
      );
    this.cursor = -1;
    const at = q ? 0 : this.rows.indexOf(this.options.value);
    if (this.rows.length) this.move(Math.max(0, at), true, false);
  }
  private move(to: number, scroll: boolean, show = true) {
    this.list.children[this.cursor]?.removeAttribute("data-cursor");
    this.cursor = to;
    const row = this.list.children[to];
    row?.setAttribute("data-cursor", "true");
    this.search.setAttribute("aria-activedescendant", `fb-${to}`);
    if (scroll) row?.scrollIntoView({ block: "nearest" });
    clearTimeout(this.trying);
    if (show)
      this.trying = setTimeout(() => this.options.attempt(this.rows[to]), 120);
  }
  private choose(family?: string) {
    clearTimeout(this.trying);
    if (family)
      void chrome.storage.local.set({
        recentFonts: [family, ...this.recent.filter((f) => f !== family)].slice(
          0,
          4,
        ),
      });
    this.stop();
    this.options.pick(family);
  }
  private cancel() {
    this.stop();
    this.options.cancel();
  }
  stop() {
    clearTimeout(this.trying);
    this.seen.disconnect();
  }
}

/** The button that shows a font in its own face and opens the browser. */
export function fontField(
  faces: Faces,
  label: string,
  family: string | undefined,
  none: string,
  open: () => void,
) {
  const el = button("fv-field", "", open, `${label} font`);
  const name = make("b", "", family ? fontName(family) : none);
  if (family) {
    name.style.fontFamily = stackOf(family);
    void faces.load(family);
  } else name.className = "none";
  el.append(make("small", "", label), name);
  return el;
}

export class FontsView {
  readonly el = make("div", "fv");
  private state: FontsState | null = null;
  private browser: FontBrowser | null = null;
  private editing: FontPack | null = null;
  private drawn = "";
  constructor(
    private host: FontsHost,
    private faces: Faces,
  ) {}
  /** Something is open that a refresh must not pull away. */
  get busy() {
    return !!this.browser || !!this.editing;
  }
  close() {
    if (this.browser) void this.host.attempt(null);
    this.browser?.stop();
    this.browser = null;
    this.editing = null;
    this.drawn = "";
  }
  update(state: FontsState) {
    this.state = state;
    const next = JSON.stringify(state);
    if (this.busy || next === this.drawn) return;
    this.draw();
  }
  private run(work: Promise<unknown>) {
    work.catch((error: Error) => this.host.fail(error.message));
  }
  private save(fonts: FontChoice) {
    if (!this.state) return;
    this.state = { ...this.state, fonts };
    this.run(this.host.save(fonts));
    this.draw();
  }
  private draw() {
    const s = this.state;
    if (!s) return;
    this.drawn = JSON.stringify(s);
    if (this.browser) {
      this.el.replaceChildren(this.browser.el);
      return this.host.resized();
    }
    const focused = (this.el.getRootNode() as Document | ShadowRoot)
      .activeElement;
    const label =
      focused && this.el.contains(focused)
        ? (focused.getAttribute("aria-label") ?? focused.textContent)
        : null;
    const top = this.el.scrollTop;
    this.el.replaceChildren(
      ...(this.editing ? this.packEditor(this.editing) : this.overview(s)),
    );
    this.el.scrollTop = top;
    if (label)
      [...this.el.querySelectorAll<HTMLElement>("button, input")]
        .find((b) => (b.getAttribute("aria-label") ?? b.textContent) === label)
        ?.focus();
    this.host.resized();
  }
  private sample(families: FontFamilies, compact = false) {
    const el = make("div", compact ? "fv-sample compact" : "fv-sample");
    const line = (
      tag: "b" | "p" | "span" | "code",
      role: FontRole,
      text: string,
    ) => {
      const node = make(tag, "", text);
      const family = families[role];
      if (family) {
        node.style.fontFamily = stackOf(family);
        void this.faces.load(family);
      }
      return node;
    };
    el.append(line("b", "heading", "Make it feel like you"));
    if (!compact) {
      el.append(
        line("p", "body", "The quick brown fox jumps over the lazy dog."),
      );
      const row = make("div");
      row.append(
        line("span", "ui", "Button"),
        line("code", "mono", "let home = true"),
      );
      el.append(row);
    }
    return el;
  }
  private browse(
    label: string,
    value: string | undefined,
    none: string,
    group: FontCategory | "all",
    attempt: (family?: string) => FontChoice,
    pick: (family?: string) => void,
  ) {
    const browser = new FontBrowser(this.faces, {
      label,
      value,
      none,
      group,
      fail: (message) => this.host.fail(message),
      attempt: (family) => this.run(this.host.attempt(attempt(family))),
      pick: (family) => {
        this.browser = null;
        pick(family);
      },
      cancel: () => {
        this.browser = null;
        this.run(this.host.attempt(null));
        this.draw();
      },
    });
    this.browser = browser;
    this.draw();
    void browser.start();
  }
  private overview(s: FontsState): HTMLElement[] {
    const { fonts, theme } = s;
    const source =
      fonts.mode === "sync"
        ? "theme"
        : fonts.mode === "pack"
          ? "pack"
          : "custom";
    const tabs = make("div", "fv-seg");
    tabs.setAttribute("role", "group");
    tabs.setAttribute("aria-label", "Fonts come from");
    for (const [id, text] of [
      ["theme", "Theme"],
      ["pack", "Pack"],
      ["custom", "Custom"],
    ] as const) {
      const tab = button("", text, () => {
        if (id === source) return;
        if (id === "theme") return this.save({ ...fonts, mode: "sync" });
        if (id === "pack")
          return this.save({
            ...fonts,
            mode: "pack",
            pack: fonts.pack ?? starterPacks[0],
          });
        // Custom starts from what's showing, so switching changes nothing yet.
        const now = resolveFonts(fonts, theme);
        if (fonts.single || Object.keys(fonts.multi).length)
          return this.save({
            ...fonts,
            mode:
              fonts.single && !Object.keys(fonts.multi).length
                ? "single"
                : "multi",
          });
        this.save({ ...fonts, mode: "multi", multi: now });
      });
      tab.setAttribute("aria-pressed", String(id === source));
      tabs.append(tab);
    }
    const body: HTMLElement[] =
      source === "theme"
        ? this.fromTheme(s)
        : source === "pack"
          ? this.fromPack(s)
          : this.custom(s);
    return [tabs, ...body];
  }
  private fromTheme({ theme }: FontsState) {
    const families = packFamilies(theme?.fonts ?? {});
    if (theme && Object.keys(families).length)
      return [
        this.sample(families),
        make(
          "p",
          "fv-note",
          `${theme.name} brings ${theme.fontPack?.name ?? "its own fonts"}.`,
        ),
        button("fv-btn", `Remove fonts from ${theme.name}`, () =>
          this.run(this.host.attach({}, null)),
        ),
      ];
    return [
      make(
        "p",
        "fv-note",
        theme
          ? `${theme.name} has no fonts, so websites keep their own. Choose a pack or your own fonts to change that.`
          : "Uses the theme's fonts. With no theme on, websites keep their own.",
      ),
    ];
  }
  private attachButton(families: FontFamilies, pack: FontPack | null) {
    const theme = this.state?.theme;
    if (!theme || !Object.keys(families).length) return [];
    const has = JSON.stringify(theme.fonts) === JSON.stringify(families);
    return [
      button(
        "fv-btn",
        has ? `Remove from ${theme.name}` : `Attach to ${theme.name}`,
        () =>
          this.run(this.host.attach(has ? {} : families, has ? null : pack)),
      ),
    ];
  }
  private fromPack(s: FontsState) {
    const { fonts } = s;
    const all = [
      ...s.packs,
      ...starterPacks,
      ...s.communityPacks,
      ...(fonts.pack ? [fonts.pack] : []),
    ].filter((p, i, list) => list.findIndex((q) => q.id === p.id) === i);
    const list = make("div", "fv-packs");
    for (const pack of all) {
      const mine = s.packs.some((p) => p.id === pack.id);
      const card = make("div", "fv-pack");
      const choose = button(
        "fv-pack-pick",
        "",
        () => this.save({ ...fonts, mode: "pack", pack }),
        `Use ${pack.name}`,
      );
      choose.setAttribute("aria-pressed", String(fonts.pack?.id === pack.id));
      choose.append(
        this.sample(packFamilies(pack.fonts), true),
        make("small", "", pack.name),
      );
      const edit = button(
        "fv-icon",
        "✎",
        () => {
          this.editing = structuredClone(
            mine
              ? pack
              : {
                  ...pack,
                  id: newId(pack.name),
                  name: `${pack.name.slice(0, 70)} (custom)`,
                  author: "You",
                },
          );
          this.draw();
        },
        `${mine ? "Edit" : "Customize"} ${pack.name}`,
      );
      edit.title = mine ? "Edit" : "Make your own copy";
      card.append(choose, edit);
      list.append(card);
    }
    return [
      list,
      ...(fonts.pack ? this.attachButton(fonts.pack.fonts, fonts.pack) : []),
    ];
  }
  private roles(
    families: FontFamilies,
    none: (role: FontRole) => string,
    choice: (next: FontFamilies) => FontChoice,
    keep: (next: FontFamilies) => void,
  ) {
    return fontRoles.map((role) => {
      const set = (family?: string) => {
        const next = { ...families };
        if (family) next[role] = family;
        else delete next[role];
        return next;
      };
      return fontField(
        this.faces,
        fontRoleLabels[role],
        families[role],
        none(role),
        () =>
          this.browse(
            fontRoleLabels[role],
            families[role],
            none(role),
            role === "mono" ? "mono" : "all",
            (family) => choice(set(family)),
            (family) => keep(set(family)),
          ),
      );
    });
  }
  private custom(s: FontsState) {
    const { fonts } = s;
    const one = fonts.mode === "single";
    const toggle = make("label", "fv-check");
    const box = make("input");
    box.type = "checkbox";
    box.checked = one;
    box.addEventListener("change", (event) => {
      if (!event.isTrusted) return;
      this.save(
        box.checked
          ? {
              ...fonts,
              mode: "single",
              single: fonts.single ?? fonts.multi.body ?? "Inter",
            }
          : {
              ...fonts,
              mode: "multi",
              multi: Object.keys(fonts.multi).length
                ? fonts.multi
                : packFamilies({ body: fonts.single, mono: fonts.single }),
            },
      );
    });
    toggle.append(box, "One font for everything");
    const families = resolveFonts(fonts);
    const fields = one
      ? [
          fontField(
            this.faces,
            "Everything",
            fonts.single,
            "Website default",
            () =>
              this.browse(
                "Everything",
                fonts.single,
                "Website default",
                "all",
                (single) => ({ ...fonts, single }),
                (single) => this.save({ ...fonts, single }),
              ),
          ),
        ]
      : this.roles(
          fonts.multi,
          () => "Website default",
          (multi) => ({ ...fonts, multi }),
          (multi) => this.save({ ...fonts, multi }),
        );
    const any = Object.keys(families).length > 0;
    return [
      this.sample(families),
      toggle,
      ...fields,
      ...(any
        ? [
            button("fv-btn", "Save as font pack", () => {
              this.editing = {
                schemaVersion: 1,
                kind: "fonts",
                id: newId("my-fonts"),
                name: "My fonts",
                author: "You",
                description: "",
                fonts: one
                  ? { body: fonts.single, mono: fonts.single }
                  : { ...fonts.multi },
              };
              this.draw();
            }),
          ]
        : []),
      ...this.attachButton(
        one && fonts.single
          ? { body: fonts.single, mono: fonts.single }
          : one
            ? {}
            : fonts.multi,
        null,
      ),
    ];
  }
  private packEditor(pack: FontPack): HTMLElement[] {
    const s = this.state!;
    const mine = s.packs.some((p) => p.id === pack.id);
    const leave = () => {
      this.editing = null;
      this.run(this.host.attempt(null));
      this.draw();
    };
    const top = make("div", "fb-top");
    top.append(
      button("fv-icon", "←", leave, "Back"),
      make("strong", "", mine ? "Edit pack" : "New pack"),
    );
    const name = make("input", "fv-name");
    name.type = "text";
    name.maxLength = 80;
    name.value = pack.name;
    name.setAttribute("aria-label", "Pack name");
    name.addEventListener("input", () => (pack.name = name.value));
    const trial = (fonts: FontFamilies): FontChoice => ({
      ...s.fonts,
      mode: "pack",
      pack: { ...pack, fonts },
    });
    const actions = make("div", "fv-actions");
    actions.append(
      button("fv-btn primary", "Save pack", () => {
        if (!pack.name.trim()) return this.host.fail("Name the pack first.");
        if (!Object.keys(pack.fonts).length)
          return this.host.fail("A pack needs at least one font.");
        const done = { ...pack, name: pack.name.trim() };
        this.editing = null;
        this.state = {
          ...s,
          packs: [done, ...s.packs.filter((p) => p.id !== done.id)],
        };
        this.run(
          Promise.resolve(this.host.savePack(done)).then(() =>
            this.save({ ...s.fonts, mode: "pack", pack: done }),
          ),
        );
        this.draw();
      }),
      ...(mine
        ? [
            button(
              "fv-btn",
              "Delete",
              () => {
                this.editing = null;
                this.state = {
                  ...s,
                  packs: s.packs.filter((p) => p.id !== pack.id),
                };
                this.run(
                  Promise.resolve(this.host.deletePack(pack)).then(() =>
                    this.host.attempt(null),
                  ),
                );
                this.draw();
              },
              `Delete ${pack.name}`,
            ),
          ]
        : []),
    );
    return [
      top,
      this.sample(packFamilies(pack.fonts)),
      name,
      ...this.roles(
        pack.fonts,
        (role) =>
          role === "heading" || role === "ui"
            ? "Same as body text"
            : "Website default",
        trial,
        (fonts) => {
          pack.fonts = fonts;
          this.run(this.host.attempt(trial(fonts)));
          this.draw();
        },
      ),
      actions,
    ];
  }
}
export const newId = (name: string) =>
  `${slugify(name).slice(0, 48)}-${crypto.randomUUID().slice(0, 8)}`;

/** Uses the variables both hosts define: bg, soft, line, text, muted, accent. */
export const fontUiCss = `
.fv{display:flex;flex-direction:column;gap:8px;min-height:0}
.fv button,.fb button{font:inherit;color:inherit;cursor:pointer}
.fv-seg{flex:none;display:flex;padding:3px;border-radius:10px;background:var(--soft)}
.fv-seg button{flex:1;border:0;border-radius:7px;padding:5px 0;background:none;color:var(--muted)}
.fv-seg button[aria-pressed=true]{background:var(--line);color:var(--text)}
.fv-sample{flex:none;padding:12px 14px;border-radius:12px;background:var(--soft)}
.fv-sample b{display:block;font-size:20px;line-height:1.25;font-weight:600;overflow-wrap:anywhere}
.fv-sample p{margin:6px 0 10px;font-size:14px}
.fv-sample div{display:flex;align-items:center;gap:12px}
.fv-sample span{padding:4px 12px;border-radius:8px;background:var(--text);color:var(--bg)}
.fv-sample code{font-size:12px;font-family:ui-monospace,monospace}
.fv-sample.compact{padding:0;background:none}.fv-sample.compact b{font-size:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.4}
.fv-note{flex:none;margin:0;color:var(--muted);font-size:12px}
.fv-btn{flex:none;border:0;border-radius:10px;padding:8px 14px;background:var(--soft);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fv-btn:hover{background:var(--line)}.fv-btn.primary{background:var(--text);color:var(--bg);font-weight:600}
.fv-actions{flex:none;display:flex;gap:8px}.fv-actions .primary{flex:1}
.fv-icon{flex:none;width:32px;height:32px;padding:0;border:0;border-radius:8px;background:none;color:var(--muted)}.fv-icon:hover{background:var(--line);color:var(--text)}
.fv-field{flex:none;display:flex;align-items:center;gap:12px;min-height:44px;padding:4px 14px;border:0;border-radius:10px;background:var(--soft);text-align:left}
.fv-field:hover{background:var(--line)}.fv-field small{flex:none;width:112px;color:var(--muted);font-size:12px}
.fv-field b{flex:1;min-width:0;font-size:16px;font-weight:400;line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fv-field b.none{font-size:13px;color:var(--muted)}
.fv-check{flex:none;display:flex;align-items:center;gap:8px;padding:4px 0;cursor:pointer}
.fv-name{flex:none;width:100%!important;padding:8px 12px!important;border:1px solid var(--line);border-radius:10px;background:var(--soft);font:inherit;color:inherit}
.fv-packs{display:flex;flex-direction:column;gap:2px;margin:0 -8px}
.fv-pack{display:flex;align-items:center;border-radius:10px;padding-right:4px}.fv-pack:hover,.fv-pack:has([aria-pressed=true]){background:var(--soft)}
.fv-pack-pick{flex:1;min-width:0;border:0;background:none;border-radius:10px;padding:8px;text-align:left}
.fv-pack-pick small{color:var(--muted);font-size:12px}.fv-pack-pick[aria-pressed=true] small{color:var(--accent)}
.fb{display:flex;flex-direction:column;gap:8px;min-height:0;height:100%}
.fb-top{flex:none;display:flex;align-items:center;gap:4px;margin-left:-8px}.fb-top strong{font-weight:600}
.fb-search{flex:none;width:100%!important;padding:8px 12px!important;border:1px solid var(--line);border-radius:10px;background:var(--soft);font:inherit;color:inherit}
.fb-chips{flex:none;display:flex;margin:0 -4px}.fb-chips button{border:0;border-radius:7px;padding:4px 6px;background:none;color:var(--muted);font-size:12px}
.fb-chips button[aria-pressed=true]{background:var(--soft);color:var(--text)}
.fb-list{flex:1;min-height:160px;margin:0 -8px;overflow:auto;overscroll-behavior:contain}
.fb-row{display:flex;align-items:center;gap:8px;width:100%;height:38px;padding:0 8px;border:0;border-radius:8px;background:none;text-align:left}
.fb-row span{flex:1;min-width:0;font-size:17px;line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fb-row:not([data-font]) span{font-size:13px;color:var(--muted)}
.fb-row small{flex:none;color:var(--muted);font-size:12px}
.fb-language{flex:none;padding:6px 8px;border:0;border-radius:8px;background:var(--soft);font:inherit;font-size:12px;color:inherit}
.fb-language[hidden]{display:none}
.fb-own{flex:none;display:flex;flex-direction:column;gap:8px}.fb-own[hidden]{display:none}.fb-own .fv-btn{flex:1}
.fb-remove{display:flex;flex-wrap:wrap;gap:4px}.fb-remove button{border:0;border-radius:7px;padding:4px 8px;background:var(--soft);font-size:12px}
.fb-row i{font-style:normal;color:var(--accent)}.fb-row[data-cursor]{background:var(--line)}
`;
