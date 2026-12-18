import {
  hexPattern,
  resolve,
  resolveSource,
  slugify,
  type Appearance,
  type Theme,
} from "../../../web/lib/theme";
import { fontRoleLabels, type FontPack } from "../../../web/lib/fonts";
import {
  auditColorBlind,
  auditContrast,
  makeAccessible,
} from "../../../web/lib/accessibility";
import { Faces } from "../ui/faces";
import { FontBrowser, fontField, fontUiCss, FontsView } from "../ui/fonts";
import type {
  AppearanceChoice,
  BackgroundMessage,
  Library,
  TabState,
  ThemeEntry,
} from "../shared/messages";
import {
  colorProps,
  overrideProps,
  overrideStates,
  parseRules,
  readableCss,
  sameTarget,
  themeColors,
  type OverrideProp,
  type OverrideRule,
  type OverrideState,
} from "../core/overrides";
import type { Provenance } from "./engine";
import { panelCss } from "./panel-css";
import { allElements } from "./collect";
import {
  describe,
  exactSelector,
  matchesRule,
  matchCount,
  Picker,
  similarSelector,
} from "./picker";

declare const __DEV__: boolean;
/** Background resolves this to the tab the panel is in. */
const HERE = -1;
const TAG = "themespace-panel";
const colors = themeColors;
const base = new Set([
  "background",
  "surface",
  "foreground",
  "muted",
  "accent",
  "success",
  "warning",
  "error",
]);

async function call<T>(message: BackgroundMessage): Promise<T> {
  const reply = await chrome.runtime.sendMessage(message);
  if (!reply?.ok) throw new Error(reply?.error ?? "Something went wrong.");
  return reply.value as T;
}
const copyId = (name: string) =>
  `${slugify(name).slice(0, 48)}-${crypto.randomUUID().slice(0, 8)}`;
function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & {
    class?: string;
    label?: string;
  } = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const { class: className, label, ...rest } = props;
  const el = Object.assign(document.createElement(tag), rest);
  if (className) el.className = className;
  if (label) el.setAttribute("aria-label", label);
  el.append(...children);
  return el;
}
/** Only real input counts: a page must not be able to press our buttons. */
function on<E extends HTMLElement>(
  el: E,
  type: string,
  run: (event: Event) => void,
) {
  el.addEventListener(type, (event) => {
    if (event.isTrusted) run(event);
  });
  return el;
}

class Panel {
  private host = document.createElement(TAG);
  private root = make("div", { class: "root" });
  private box = make("section", {
    class: "panel",
    label: "ThemeSpace custom mode",
  });
  private bubble = make(
    "button",
    { class: "bubble", type: "button", label: "Open ThemeSpace custom mode" },
    make("span", { class: "mark" }),
  );
  private main = make("main");
  private footer = make("footer");
  private undoButton = make("button", {
    class: "icon",
    type: "button",
    label: "Undo",
    title: "Undo",
    textContent: "↶",
    disabled: true,
  });
  private tabs = make("nav");
  private tab: "colors" | "fonts" | "overrides" = "colors";
  private picker = new Picker(this.host);
  private pickButton = make("button", {
    class: "pick",
    type: "button",
    label: "Pick an element",
    title: "Pick an element to see what colors it",
    textContent: "Pick",
  });
  /** The element being looked at, and what decides its colors. */
  private picked: Element | null = null;
  private sources: Provenance[] = [];
  private rules: OverrideRule[] = [];
  private browsing: FontBrowser | null = null;
  private scope: "one" | "all" = "all";
  private ruleState: OverrideState = "";
  private everyTheme = false;
  private library: Library | null = null;
  private current: ThemeEntry | null = null;
  private appearance: Appearance = "dark";
  private past: (
    { theme: Theme } | { pack: FontPack } | { rules: OverrideRule[] }
  )[] = [];
  private lastEdit = "";
  private x = Infinity;
  private y = 16;
  private note = "";
  private bad = false;
  private previewing = false;
  private previewAgain = false;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private unsaved = new Map<string, BackgroundMessage>();
  private refreshes: ReturnType<typeof setInterval> | undefined;

  constructor() {
    // Closed, so the page can neither read nor reach into it. Open in test builds only.
    const shadow = this.host.attachShadow({
      mode: __DEV__ ? "open" : "closed",
    });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(panelCss + fontUiCss);
    shadow.adoptedStyleSheets = [sheet];
    const close = on(
      make("button", {
        class: "icon",
        type: "button",
        label: "Close custom mode",
        title: "Close",
        textContent: "×",
      }),
      "click",
      () => void this.close(),
    );
    const fold = on(
      make("button", {
        class: "icon",
        type: "button",
        label: "Collapse",
        title: "Collapse",
        textContent: "–",
      }),
      "click",
      () => this.collapse(true),
    );
    on(this.undoButton, "click", () => void this.undo());
    on(this.pickButton, "click", () => this.pick());
    this.root.append(this.picker.box);
    const header = make(
      "header",
      {},
      make("strong", { textContent: "Custom mode" }),
      this.pickButton,
      this.undoButton,
      fold,
      close,
    );
    for (const name of ["colors", "fonts", "overrides"] as const) {
      const button = make("button", {
        type: "button",
        textContent: name[0].toUpperCase() + name.slice(1),
      });
      button.setAttribute("role", "tab");
      on(button, "click", () => {
        this.tab = name;
        this.picked = null;
        this.picker.show(null);
        this.render();
      });
      this.tabs.append(button);
    }
    this.tabs.setAttribute("role", "tablist");
    this.box.append(header, this.tabs, this.main, this.footer);
    this.root.append(this.box, this.bubble);
    shadow.append(this.root);
    this.drag(header);
    this.drag(this.bubble, () => this.collapse(false));
    // Typing here must not trigger the page's shortcuts.
    for (const type of [
      "keydown",
      "keyup",
      "keypress",
      "input",
      "change",
      "pointerdown",
      "mousedown",
      "click",
      "focusin",
      "paste",
      "wheel",
    ])
      this.host.addEventListener(type, (event) => event.stopPropagation());
    window.addEventListener("resize", () => {
      this.place();
      this.follow();
    });
    window.addEventListener("scroll", () => this.follow(), {
      capture: true,
      passive: true,
    });
    window.addEventListener("pagehide", () => void this.flush());
  }

  async open() {
    if (!this.host.isConnected) document.documentElement.append(this.host);
    try {
      // Above the page's own overlays where the browser allows it.
      this.host.popover = "manual";
      this.host.showPopover();
    } catch {
      /* the z-index carries it */
    }
    const stored = (await chrome.storage.local.get("panel")).panel as
      { x: number; y: number; folded: boolean } | undefined;
    if (stored) ((this.x = stored.x), (this.y = stored.y));
    this.collapse(stored?.folded === true, false);
    await this.refresh(true);
    clearInterval(this.refreshes);
    // Pick up edits made in the popup, another tab, or on ThemeSpace.
    this.refreshes = setInterval(() => {
      if (
        !document.hidden &&
        !this.box.hidden &&
        !this.unsaved.size &&
        !this.busy()
      )
        void this.refresh(false).catch(() => {});
    }, 5000);
  }
  private async close() {
    await this.flush();
    clearInterval(this.refreshes);
    this.picker.cancel();
    this.fontsView.close();
    this.faces.clear();
    this.host.remove();
    await call({ type: "close-panel" });
  }
  /** Someone is using a control, so re-rendering would pull it out from under them. */
  private active() {
    return (this.root.getRootNode() as ShadowRoot).activeElement;
  }
  private busy() {
    return (
      !!this.active()?.matches("input, select") ||
      !!this.browsing ||
      (this.main.contains(this.fontsView.el) && this.fontsView.busy)
    );
  }
  private collapse(folded: boolean, save = true) {
    this.box.hidden = folded;
    if (folded) {
      this.stopPicking();
      this.fontsView.close();
    }
    this.bubble.hidden = !folded;
    this.place();
    if (save) {
      this.remember();
      if (!folded)
        this.undoButton.parentElement
          ?.querySelector<HTMLElement>("[aria-label=Collapse]")
          ?.focus();
      else this.bubble.focus();
    }
    if (folded) void this.flush();
  }
  private remember() {
    void chrome.storage.local.set({
      panel: { x: this.x, y: this.y, folded: this.box.hidden },
    });
  }
  private place() {
    const el = this.box.hidden ? this.bubble : this.box;
    const { width, height } = el.getBoundingClientRect();
    const x = Math.max(
      8,
      Math.min(this.x, document.documentElement.clientWidth - width - 8),
    );
    const y = Math.max(8, Math.min(this.y, window.innerHeight - height - 8));
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  }
  private drag(handle: HTMLElement, tap?: () => void) {
    let from: {
      px: number;
      py: number;
      x: number;
      y: number;
      moved: boolean;
    } | null = null;
    on(handle, "pointerdown", (event) => {
      const e = event as PointerEvent;
      if (e.button !== 0 || (e.target as Element).closest(".icon, .pick"))
        return;
      const rect = (
        this.box.hidden ? this.bubble : this.box
      ).getBoundingClientRect();
      from = {
        px: e.clientX,
        py: e.clientY,
        x: rect.left,
        y: rect.top,
        moved: false,
      };
      handle.setPointerCapture(e.pointerId);
    });
    on(handle, "pointermove", (event) => {
      const e = event as PointerEvent;
      if (!from) return;
      if (Math.hypot(e.clientX - from.px, e.clientY - from.py) > 4)
        from.moved = true;
      if (!from.moved) return;
      this.x = from.x + e.clientX - from.px;
      this.y = from.y + e.clientY - from.py;
      this.place();
    });
    let dragged = false;
    const end = () => {
      dragged = !!from?.moved;
      if (dragged) this.remember();
      from = null;
    };
    on(handle, "pointerup", end);
    on(handle, "pointercancel", end);
    if (tap) on(handle, "click", () => (dragged ? (dragged = false) : tap()));
  }

  private async refresh(first: boolean) {
    const [library, state] = await Promise.all([
      call<Library>({ type: "library" }),
      call<TabState>({ type: "tab-state", tabId: HERE }),
    ]);
    const before = JSON.stringify([this.library, this.current, this.rules]);
    if (!this.unsaved.has("rules")) this.rules = state.rules;
    this.library = library;
    const showing = state.shown;
    if (showing) {
      const own =
        showing.ref.kind === "picked"
          ? library.picked.find(
              (t) => t.id === (showing.ref as { id: string }).id,
            )
          : undefined;
      this.current = { ref: showing.ref, theme: own ?? showing.theme };
    } else if (!state.status?.applied) this.current = null;
    if (first && this.current)
      this.appearance =
        state.status?.appearance ?? this.current.theme.defaultAppearance;
    if (this.picked && !this.picked.isConnected) this.picked = null;
    if (
      first ||
      before !== JSON.stringify([this.library, this.current, this.rules])
    )
      this.render();
  }
  private say(text: string, bad = false) {
    this.note = text;
    this.bad = bad;
    this.renderFooter();
  }
  private attempt(work: () => Promise<unknown>) {
    work().catch((error: Error) => this.say(error.message, true));
  }

  /* Edits */

  private own(theme: Theme, ref: ThemeEntry["ref"]): Theme {
    // Presets that aren't yours stay as they are: the first edit makes your copy.
    if (ref.kind === "picked") return theme;
    const name = `${theme.name.slice(0, 70)} (custom)`;
    const { parent: _parent, ...rest } = theme;
    return {
      ...rest,
      id: copyId(theme.name),
      name,
      parent: { id: slugify(theme.id), name: theme.name, author: theme.author },
    };
  }
  private record(key: string, entry: { theme: Theme } | { pack: FontPack }) {
    // A drag or a run of typing is one step.
    if (key && key === this.lastEdit) return;
    this.lastEdit = key;
    this.past = [...this.past.slice(-49), structuredClone(entry)];
    this.undoButton.disabled = false;
  }
  private editTheme(
    key: string,
    change: (theme: Theme) => Theme,
    redraw = false,
  ) {
    if (!this.current) return;
    const fork = this.current.ref.kind !== "picked";
    const start = this.own(this.current.theme, this.current.ref);
    if (fork) this.lastEdit = "";
    this.record(key, { theme: start });
    // Rules made for the original come along to your copy.
    if (fork) {
      const from = this.current.theme.id;
      const copies = this.rules
        .filter((r) => r.theme === from)
        .map((r) => ({ ...r, theme: start.id }));
      if (copies.length) {
        this.rules = [...this.rules, ...copies];
        this.later("rules", {
          type: "save-rules",
          tabId: HERE,
          rules: this.rules,
        });
      }
    }
    this.showTheme(change(start));
    if (fork || redraw) this.render();
    else this.renderFooter();
  }
  private reportReading: (theme: Theme) => void = () => {};
  private showTheme(theme: Theme) {
    this.reportReading(theme);
    this.current = { ref: { kind: "picked", id: theme.id }, theme };
    this.later(`theme:${theme.id}`, {
      type: "save-custom",
      kind: "theme",
      item: theme,
    });
    void this.preview();
  }
  private later(key: string, message: BackgroundMessage) {
    this.unsaved.set(key, message);
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.flush(), 500);
  }
  private async flush() {
    clearTimeout(this.saveTimer);
    const pending = [...this.unsaved.values()];
    this.unsaved.clear();
    for (const message of pending)
      await call(message).catch((error: Error) =>
        this.say(error.message, true),
      );
    if (pending.length && this.library) {
      this.library = await call<Library>({ type: "library" }).catch(
        () => this.library,
      );
      this.renderFooter();
    }
  }
  /** One apply at a time, always ending on the latest colors. */
  private async preview() {
    if (this.previewing) return void (this.previewAgain = true);
    this.previewing = true;
    try {
      do {
        this.previewAgain = false;
        if (!this.current) break;
        await call({
          type: "preview",
          tabId: HERE,
          entry: this.current,
          appearance: this.appearance as AppearanceChoice,
        });
      } while (this.previewAgain);
    } catch (error) {
      this.say((error as Error).message, true);
    } finally {
      this.previewing = false;
    }
  }
  private async undo() {
    const last = this.past.pop();
    this.undoButton.disabled = !this.past.length;
    this.lastEdit = "";
    if (!last) return;
    if ("rules" in last) {
      this.rules = last.rules;
      this.engine?.setOverrides(this.rules);
      this.later("rules", {
        type: "save-rules",
        tabId: HERE,
        rules: this.rules,
      });
    } else if ("theme" in last) this.showTheme(last.theme);
    else {
      await call({ type: "save-custom", kind: "fonts", item: last.pack });
      await this.refresh(true);
    }
    this.render();
  }
  /* Picking */

  private get engine() {
    return window.__themespaceCompanion;
  }
  private pick() {
    if (this.picker.on) return this.stopPicking();
    if (!this.engine?.getStatus().applied)
      return this.say("Turn on a theme first, then pick.", true);
    this.pickButton.setAttribute("aria-pressed", "true");
    this.pickButton.textContent = "Esc to stop";
    this.picker.start((el) => {
      this.stopPicking();
      if (el) this.look(el);
    });
  }
  private stopPicking() {
    this.picker.cancel();
    this.pickButton.setAttribute("aria-pressed", "false");
    this.pickButton.textContent = "Pick";
  }
  private look(el: Element) {
    this.picked = el;
    this.ruleState = "";
    this.sources = this.engine?.inspect(el) ?? [];
    this.picker.show(el);
    this.main.scrollTop = 0;
    this.render();
  }
  /** Keep the outline on the element as edits or the page move it. */
  private follow() {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (this.picked && !this.picker.on) this.picker.show(this.picked);
      }),
    );
  }
  private leavePicked() {
    this.picked = null;
    this.picker.show(null);
    this.render();
  }
  private selector() {
    return this.scope === "one"
      ? exactSelector(this.picked!)
      : similarSelector(this.picked!);
  }
  private draftRule(): OverrideRule {
    return {
      selector: this.selector(),
      state: this.ruleState,
      theme: this.everyTheme ? null : (this.current?.theme.id ?? null),
      values: {},
    };
  }
  private ruleNow() {
    const draft = this.draftRule();
    return this.rules.find((r) => sameTarget(r, draft)) ?? draft;
  }
  private setOverride(prop: OverrideProp, value?: string, redraw = true) {
    // A rule for this theme needs a theme that's yours, or an edit would orphan it.
    if (!this.everyTheme && this.current && this.current.ref.kind !== "picked")
      this.editTheme("", (t) => t);
    const draft = this.draftRule();
    const at = this.rules.findIndex((r) => sameTarget(r, draft));
    const rule = structuredClone(at < 0 ? draft : this.rules[at]);
    if (value === undefined) delete rule.values[prop];
    else rule.values[prop] = value;
    const next = [...this.rules];
    if (!Object.keys(rule.values).length) {
      if (at >= 0) next.splice(at, 1);
    } else if (at < 0) next.push(rule);
    else next[at] = rule;
    this.useRules(next, `rule:${draft.selector}:${draft.state}:${prop}`);
    if (redraw) this.render();
  }
  private useRules(rules: OverrideRule[], key = "") {
    if (key === "" || key !== this.lastEdit) {
      this.past = [
        ...this.past.slice(-49),
        { rules: structuredClone(this.rules) },
      ];
      this.lastEdit = key;
      this.undoButton.disabled = false;
    }
    this.rules = parseRules(rules);
    this.follow();
    this.engine?.setOverrides(this.rules);
    this.later("rules", { type: "save-rules", tabId: HERE, rules: this.rules });
  }

  /* Views */

  private pickedRows(): HTMLElement[] {
    const el = this.picked!;
    const rows: HTMLElement[] = [];
    const back = on(
      make("button", {
        class: "icon",
        type: "button",
        label: "Back",
        title: "Back",
        textContent: "←",
      }),
      "click",
      () => this.leavePicked(),
    );
    const parent =
      el.parentElement ??
      ((el.getRootNode() as ShadowRoot).host as Element | undefined);
    const up = on(
      make("button", {
        class: "btn",
        type: "button",
        textContent: "Parent",
        label: "Select parent element",
        disabled: !parent,
      }),
      "click",
      () => parent && this.look(parent),
    );
    rows.push(
      make(
        "div",
        { class: "row at" },
        back,
        make("span", {
          class: "name",
          textContent: describe(el),
          title: describe(el),
        }),
        up,
      ),
    );
    const theme = this.current?.theme;
    if (!theme) return rows;
    const labels = new Map(themeColors);
    rows.push(make("h2", { textContent: "Change it in the theme" }));
    for (const source of this.sources) {
      const shown = source.label;
      if (source.role) {
        const name = labels.get(source.role)!;
        rows.push(
          make(
            "div",
            { class: "source" },
            make(
              "span",
              {},
              make("b", { textContent: name }),
              make("small", { textContent: shown }),
            ),
            ...this.themeColor(source.role, `${shown}, from ${name}`),
          ),
        );
      } else {
        rows.push(
          make(
            "div",
            { class: "source" },
            make("i", { class: "chip" }),
            make(
              "span",
              {},
              make("b", { textContent: shown }),
              make("small", {
                textContent: this.engine?.overridden(
                  source.from ?? el,
                  source.prop,
                )
                  ? "Overridden below"
                  : "Not set by the theme. Override it below.",
              }),
            ),
          ),
        );
        (rows.at(-1)!.firstElementChild as HTMLElement).style.background =
          source.color;
      }
    }
    if (!this.sources.length)
      rows.push(
        make("p", {
          class: "note",
          textContent: "This element has no color of its own.",
        }),
      );
    const font = el.getAttribute("data-ts-font") as
      keyof typeof fontRoleLabels | null;
    if (font)
      rows.push(
        make("p", {
          class: "note",
          textContent: `Font: ${fontRoleLabels[font]}, in the Fonts tab.`,
        }),
      );

    rows.push(make("h2", { textContent: "Override only here" }));
    const similar = similarSelector(el),
      count = matchCount(el, similar);
    if (count <= 1 && this.scope === "all") this.scope = "one";
    rows.push(
      this.row(
        "Applies to",
        this.select(
          "Applies to",
          this.scope,
          [
            [
              "",
              [
                ["one", "This one"],
                ...(count > 1
                  ? [["all", `All ${count} like it`] as [string, string]]
                  : []),
              ],
            ],
          ],
          (v) => {
            this.scope = v as "one" | "all";
            this.render();
          },
        ),
      ),
      this.row(
        "When",
        this.select(
          "When",
          this.ruleState,
          [["", Object.entries(overrideStates)]],
          (v) => {
            this.ruleState = v as OverrideState;
            this.render();
          },
        ),
      ),
      this.row(
        "In",
        this.select(
          "In",
          this.everyTheme ? "every" : "this",
          [
            [
              "",
              [
                ["this", "This theme"],
                ["every", "Every theme"],
              ],
            ],
          ],
          (v) => {
            this.everyTheme = v === "every";
            this.render();
          },
        ),
      ),
    );
    const rule = this.ruleNow();
    const now = resolve(theme, this.appearance);
    const style = getComputedStyle(el);
    const graphic = el instanceof SVGElement || !!el.querySelector("svg");
    for (const [prop, label] of Object.entries(overrideProps) as [
      OverrideProp,
      string,
    ][]) {
      if (prop === "icon" && !graphic) continue;
      const value = rule.values[prop];
      if (colorProps.includes(prop)) {
        const custom = value?.startsWith("#");
        const choice = this.select(
          `Override ${label}`,
          value === undefined ? "" : custom ? "custom" : value,
          [
            [
              "",
              [
                ["", "From theme"],
                ["custom", "Custom color"],
                ...(prop === "background"
                  ? [["transparent", "None"] as [string, string]]
                  : []),
              ],
            ],
            [
              "Theme color",
              themeColors.map(([role, name]) => [`@${role}`, name]),
            ],
          ],
          (v) =>
            this.setOverride(
              prop,
              v === ""
                ? undefined
                : v === "custom"
                  ? now[prop === "background" ? "accentFill" : "accent"]
                  : v,
            ),
        );
        const extra: HTMLElement[] = [];
        if (custom) {
          const swatch = make("input", {
            type: "color",
            label: `Override ${label} color`,
            value,
          });
          const hex = make("input", {
            type: "text",
            class: "hex",
            label: `Override ${label} hex`,
            value,
            maxLength: 7,
            spellcheck: false,
          });
          on(swatch, "input", () => {
            hex.value = swatch.value;
            this.setOverride(prop, swatch.value, false);
            this.renderCss();
          });
          on(hex, "input", () => {
            const v = hex.value.toLowerCase();
            if (!hexPattern.test(v)) return;
            swatch.value = v;
            this.setOverride(prop, v, false);
            this.renderCss();
          });
          extra.push(hex, swatch);
        }
        rows.push(this.row(label, choice));
        if (extra.length) rows.push(this.row("", ...extra));
        continue;
      }
      if (prop === "font") {
        const field = fontField(this.faces, label, value, "From theme", () => {
          const browser = new FontBrowser(this.faces, {
            label: `Font for ${describe(el)}`,
            value,
            none: "From theme",
            group: "all",
            fail: (message) => this.say(message, true),
            attempt: (family) => {
              const draft = this.ruleNow();
              const values = { ...draft.values };
              if (family) values.font = family;
              else delete values.font;
              this.engine?.setOverrides([
                ...this.rules.filter((r) => !sameTarget(r, draft)),
                { ...draft, values },
              ]);
            },
            pick: (family) => {
              this.browsing = null;
              this.setOverride("font", family);
            },
            cancel: () => {
              this.browsing = null;
              this.engine?.setOverrides(this.rules);
              this.render();
            },
          });
          this.browsing = browser;
          this.main.replaceChildren(browser.el);
          this.place();
          void browser.start();
        });
        rows.push(field);
        continue;
      }
      if (prop === "weight") {
        rows.push(
          this.row(
            label,
            this.select(
              "Override Weight",
              value ?? "",
              [
                [
                  "",
                  [
                    ["", "From theme"],
                    ...["300", "400", "500", "600", "700", "800"].map(
                      (w): [string, string] => [w, w],
                    ),
                  ],
                ],
              ],
              (v) => this.setOverride(prop, v || undefined),
            ),
          ),
        );
        continue;
      }
      if (prop === "hidden") {
        const box = make("input", {
          type: "checkbox",
          label: "Override Hide",
          checked: value === "yes",
        });
        on(box, "change", () =>
          this.setOverride(prop, box.checked ? "yes" : undefined),
        );
        rows.push(this.row(label, box));
        continue;
      }
      const css = {
        radius: "border-top-left-radius",
        size: "font-size",
        padding: "padding-top",
      }[prop as "radius" | "size" | "padding"];
      const input = make("input", {
        type: "number",
        class: "num",
        label: `Override ${label}`,
        value: value ?? "",
        min: "0",
        max: "120",
        placeholder: String(
          Math.round(parseFloat(style.getPropertyValue(css)) || 0),
        ),
      });
      on(input, "input", () => {
        this.setOverride(
          prop,
          input.value === "" ? undefined : String(Math.round(+input.value)),
          false,
        );
        this.renderCss();
      });
      rows.push(this.row(label, make("span", { class: "unit" }, input, "px")));
    }
    rows.push(
      make("pre", { class: "css" }),
      this.copyRow(() =>
        [this.ruleNow()].filter((r) => Object.keys(r.values).length),
      ),
    );
    queueMicrotask(() => this.renderCss());
    return rows;
  }
  /** The CSS being written, as it's written. */
  private renderCss() {
    const pre = this.main.querySelector<HTMLElement>("pre.css");
    if (!pre || !this.picked || !this.current) return;
    const rule = this.ruleNow();
    const text = Object.keys(rule.values).length
      ? readableCss([rule], this.current.theme, this.appearance)
      : "";
    pre.textContent = text;
    pre.hidden = !text;
    const copy = pre.nextElementSibling as HTMLElement | null;
    if (copy) copy.hidden = !text;
    this.place();
  }
  private copyRow(rules: () => OverrideRule[]) {
    const button = make("button", {
      class: "btn",
      type: "button",
      textContent: "Copy CSS",
    });
    on(button, "click", () =>
      this.attempt(async () => {
        await navigator.clipboard.writeText(
          readableCss(rules(), this.current!.theme, this.appearance) + "\n",
        );
        this.say("CSS copied.");
      }),
    );
    return make("div", { class: "row" }, button);
  }
  private ruleRows(): HTMLElement[] {
    const theme = this.current?.theme;
    const live = this.rules.filter(
      (r) => r.theme === null || r.theme === theme?.id,
    );
    const rows: HTMLElement[] = [];
    if (!live.length)
      rows.push(
        make("p", {
          class: "note",
          textContent:
            "Pick an element to override it. Your changes for this site appear here as CSS.",
        }),
      );
    for (const rule of live) {
      const open = make(
        "button",
        { class: "rule", type: "button", label: `Edit ${rule.selector}` },
        make("b", {
          textContent: rule.selector + (rule.state ? `:${rule.state}` : ""),
        }),
        make("small", {
          textContent:
            (Object.keys(rule.values) as OverrideProp[])
              .map((p) => overrideProps[p])
              .join(", ") + (rule.theme === null ? " · every theme" : ""),
        }),
      );
      on(open, "click", () => {
        const el = [...allElements(document.documentElement)].find((e) =>
          matchesRule(e, rule.selector),
        );
        if (!el)
          return this.say(
            "Nothing on this page matches that rule right now.",
            true,
          );
        this.scope = exactSelector(el) === rule.selector ? "one" : "all";
        this.everyTheme = rule.theme === null;
        el.scrollIntoView({ block: "nearest" });
        this.look(el);
        this.ruleState = rule.state;
        this.render();
      });
      const remove = on(
        make("button", {
          class: "icon",
          type: "button",
          label: `Delete ${rule.selector}`,
          title: "Delete",
          textContent: "×",
        }),
        "click",
        () => {
          this.useRules(this.rules.filter((r) => r !== rule));
          this.render();
        },
      );
      rows.push(make("div", { class: "row" }, open, remove));
    }
    if (live.length && theme) {
      rows.push(
        make("pre", {
          class: "css",
          textContent: readableCss(live, theme, this.appearance),
        }),
        this.copyRow(() => live),
      );
    }
    const other = this.rules.length - live.length;
    if (other)
      rows.push(
        make("p", {
          class: "note",
          textContent: `${other} more for other themes on this site.`,
        }),
      );
    return rows;
  }

  private render() {
    for (const [i, button] of [...this.tabs.children].entries())
      button.setAttribute(
        "aria-selected",
        String(
          ["colors", "fonts", "overrides"][i] === this.tab && !this.picked,
        ),
      );
    // The fonts view redraws itself; re-inserting it would drop its focus.
    if (
      this.tab === "fonts" &&
      !this.picked &&
      this.library &&
      this.main.contains(this.fontsView.el)
    ) {
      this.fontRows();
      this.renderFooter();
      return this.place();
    }
    if (this.main.contains(this.fontsView.el)) this.fontsView.close();
    const scroll = this.main.scrollTop;
    const active = this.active();
    const focused =
      active && this.main.contains(active) ? (active as HTMLElement) : null;
    const rows = this.library ? this.rows() : [];
    const label = focused?.getAttribute("aria-label");
    const twin = label
      ? rows
          .flatMap((row) => [row, ...row.querySelectorAll<HTMLElement>("*")])
          .find((el) => el.getAttribute("aria-label") === label)
      : undefined;
    // Replacing a control someone is using would drop their focus, and their
    // next keystrokes would land on the page. Keep it; refresh once they leave.
    if (focused && twin && focused.matches("select, input")) {
      for (const child of [...this.main.children])
        if (!child.contains(focused)) child.remove();
      const keep = this.main.firstElementChild!;
      const at = rows.findIndex((row) => row.contains(twin));
      keep.before(...rows.slice(0, at));
      keep.after(...rows.slice(at + 1));
      // Then swap only its own row: a full render here would replace the very
      // control the person is clicking on to leave this one.
      focused.addEventListener(
        "blur",
        () => {
          if (!keep.isConnected || !this.library) return;
          const fresh = this.rows().find((row) =>
            row.querySelector(`[aria-label="${label}"]`),
          );
          if (fresh) keep.replaceWith(fresh);
        },
        { once: true },
      );
    } else {
      this.main.replaceChildren(...rows);
      const button = focused
        ? [...this.main.querySelectorAll("button")].find(
            (el) => el.textContent === focused.textContent,
          )
        : undefined;
      (
        button ??
        (focused
          ? this.main.querySelector<HTMLElement>("select, input, button")
          : null)
      )?.focus();
    }
    this.main.scrollTop = scroll;
    this.renderFooter();
    this.place();
  }
  private row(label: string, ...controls: HTMLElement[]) {
    return make(
      "div",
      { class: "row" },
      make("span", { textContent: label }),
      ...controls,
    );
  }
  private select(
    label: string,
    value: string,
    groups: [string, [value: string, text: string][]][],
    pick: (value: string) => void,
  ) {
    const select = make("select", { label });
    for (const [name, options] of groups) {
      if (!options.length) continue;
      const into = name ? make("optgroup", { label: undefined }) : select;
      if (into instanceof HTMLOptGroupElement) into.label = name;
      into.append(...options.map(([v, text]) => new Option(text, v)));
      if (into !== select) select.append(into);
    }
    select.value = value;
    return on(select, "change", () => pick(select.value));
  }
  private text(label: string, value: string, change: (value: string) => void) {
    const input = make("input", { type: "text", label, value, maxLength: 80 });
    return on(input, "input", () => {
      if (input.value.trim()) change(input.value);
    });
  }
  private themeSelect() {
    const library = this.library!;
    const entries = new Map<string, ThemeEntry>();
    const list = (items: ThemeEntry[]) =>
      items.map((entry): [string, string] => {
        const key =
          entry.ref.kind === "studio"
            ? "studio"
            : `${entry.ref.kind}:${"id" in entry.ref ? entry.ref.id : ""}`;
        entries.set(key, entry);
        return [key, entry.theme.name];
      });
    const groups: [string, [string, string][]][] = [
      [
        "Yours",
        list(
          library.picked.map((theme) => ({
            ref: { kind: "picked", id: theme.id },
            theme,
          })),
        ),
      ],
      [
        "Studio",
        list(
          library.studio
            ? [{ ref: { kind: "studio" }, theme: library.studio.theme }]
            : [],
        ),
      ],
      [
        "Community & starters",
        list(
          library.community.map((row) => ({
            ref: { kind: "public", id: row.id },
            theme: row.theme,
          })),
        ),
      ],
    ];
    const ref = this.current?.ref;
    let value = !ref
      ? ""
      : ref.kind === "studio"
        ? "studio"
        : `${ref.kind}:${"id" in ref ? ref.id : ""}`;
    if (!this.current) groups.unshift(["", [["", "Choose a theme…"]]]);
    else if (!entries.has(value))
      groups.unshift(["", [[value, this.current.theme.name]]]);
    return this.select("Theme", value, groups, (key) => {
      const entry = entries.get(key);
      if (!entry) return;
      this.lastEdit = "";
      this.current = structuredClone(entry);
      if (!entry.theme.modes[this.appearance])
        this.appearance = entry.theme.defaultAppearance;
      this.attempt(async () => {
        await this.flush();
        await this.preview();
      });
      this.render();
    });
  }
  /** The controls for one theme value, wherever it's shown. */
  private themeColor(role: string, label: string): HTMLElement[] {
    // Edits start before contrast, or it would be saved into the colour.
    const value = resolveSource(this.current!.theme, this.appearance)[role];
    const swatch = make("input", {
      type: "color",
      label: `${label} color`,
      value: value,
    });
    const hex = make("input", {
      type: "text",
      class: "hex",
      label: `${label} hex`,
      value: value,
      maxLength: 7,
      spellcheck: false,
    });
    const set = (next: string) =>
      this.editTheme(`${this.appearance}:${role}`, (t) => {
        const palette = t.modes[this.appearance]!;
        const overrides = { ...palette.overrides };
        if (!base.has(role)) overrides[role] = next;
        // Automatic button text follows a new button color.
        if (role === "accentFill") delete overrides.accentForeground;
        return {
          ...t,
          modes: {
            ...t.modes,
            [this.appearance]: {
              ...palette,
              ...(base.has(role) ? { [role]: next } : {}),
              overrides,
            },
          },
        };
      });
    on(swatch, "input", () => {
      hex.value = swatch.value;
      set(swatch.value);
    });
    on(hex, "input", () => {
      const next = hex.value.toLowerCase();
      if (!hexPattern.test(next)) return;
      swatch.value = next;
      set(next);
    });
    return [hex, swatch];
  }
  private rows(): HTMLElement[] {
    if (this.picked) return this.pickedRows();
    if (this.tab === "overrides") return this.ruleRows();
    return this.tab === "fonts" ? this.fontRows() : this.colorRows();
  }
  private colorRows(): HTMLElement[] {
    const rows: HTMLElement[] = [this.row("Theme", this.themeSelect())];
    if (!this.current)
      return [
        ...rows,
        make("p", {
          class: "note",
          textContent: "Pick a theme to start changing it on this page.",
        }),
      ];
    const theme = this.current.theme;
    const mine = this.current.ref.kind === "picked";
    if (mine)
      rows.push(
        this.row(
          "Name",
          this.text("Theme name", theme.name, (name) =>
            this.editTheme("name", (t) => ({ ...t, name })),
          ),
        ),
      );
    else
      rows.push(
        make("p", {
          class: "note",
          textContent: `Changing a color makes your own copy of ${theme.name}.`,
        }),
      );
    const modes = make("div", { class: "seg" });
    modes.setAttribute("role", "group");
    modes.setAttribute("aria-label", "Appearance to edit");
    for (const mode of ["light", "dark"] as const) {
      const button = make("button", {
        type: "button",
        textContent: mode === "light" ? "Light" : "Dark",
        disabled: !theme.modes[mode],
      });
      button.setAttribute("aria-pressed", String(mode === this.appearance));
      on(button, "click", () => {
        this.appearance = mode;
        void this.preview();
        this.render();
      });
      modes.append(button);
    }
    rows.push(this.row("Appearance", modes));
    const status = make("span", { class: "note" });
    const fix = make("button", { type: "button", class: "btn", textContent: "Fix" });
    on(fix, "click", () =>
      this.editTheme(
        "accessibility",
        (t) => makeAccessible(t, this.appearance),
        true,
      ),
    );
    this.reportReading = (t) => {
      if (!t.modes[this.appearance]) return;
      const failing = auditContrast(t, this.appearance).filter((c) => !c.pass);
      const alike = auditColorBlind(t, this.appearance).length > 0;
      fix.hidden = !failing.length && !alike;
      status.textContent = failing.length
        ? `${failing.length} hard to read`
        : alike
          ? "Some colors look alike"
          : "Good for everyone";
      status.title = [
        ...failing.map(
          (c) => `${c.label}: ${c.ratio.toFixed(1)}, needs ${c.target}`,
        ),
        ...(alike ? ["Status colors look alike to color-blind people"] : []),
      ].join("\n");
    };
    this.reportReading(theme);
    rows.push(this.row("Readability", status, fix));
    const now = resolve(theme, this.appearance);
    for (const [role, label] of colors)
      rows.push(this.row(label, ...this.themeColor(role, label)));
    const radius = make("input", {
      type: "range",
      label: "Corner radius",
      min: "0",
      max: "24",
      value: String(theme.style.radius),
    });
    on(radius, "input", () =>
      this.editTheme("radius", (t) => ({
        ...t,
        style: { ...t.style, radius: +radius.value },
      })),
    );
    rows.push(this.row("Corners", radius));
    return rows;
  }
  private faces = new Faces();
  private fontsView = new FontsView(
    {
      save: async (fonts) => {
        if (!this.library) return;
        this.library.fonts = fonts;
        await call({ type: "set-fonts", fonts, tabId: HERE });
      },
      attempt: (fonts) => call({ type: "try-fonts", tabId: HERE, fonts }),
      savePack: async (pack) => {
        if (!this.library) return;
        const before = this.library.packs.find((p) => p.id === pack.id);
        this.record("", { pack: before ?? pack });
        this.library.packs = [
          pack,
          ...this.library.packs.filter((p) => p.id !== pack.id),
        ];
        await call({ type: "save-custom", kind: "fonts", item: pack });
        await this.refresh(false);
      },
      deletePack: async (pack) => {
        await call({ type: "delete-pack", id: pack.id });
        await this.refresh(false);
      },
      attach: async (families, pack) => {
        this.editTheme(
          "",
          (t) => {
            const next = { ...t, fonts: { ...families } };
            delete next.fontPack;
            if (pack)
              next.fontPack = {
                id: pack.id,
                name: pack.name,
                author: pack.author,
              };
            return next;
          },
          true,
        );
      },
      fail: (message) => this.say(message, true),
      resized: () => this.place(),
    },
    this.faces,
  );
  private fontRows(): HTMLElement[] {
    const library = this.library!;
    this.fontsView.update({
      fonts: library.fonts,
      theme: this.current?.theme ?? null,
      packs: library.packs,
      communityPacks: library.communityPacks,
    });
    return [this.fontsView.el];
  }
  private renderFooter() {
    const library = this.library;
    if (!library) return;
    const { sync, user } = library;
    const waiting = this.unsaved.size || sync.waiting;
    const status = make("p", {
      class: this.bad || (!this.note && sync.error) ? "note bad" : "note",
      textContent:
        this.note ||
        (!user
          ? "Saved in this browser. Sign in to ThemeSpace to sync."
          : sync.error
            ? sync.error
            : waiting
              ? `Saved here. ${waiting} ${waiting === 1 ? "change" : "changes"} to sync.`
              : sync.at
                ? "Synced with ThemeSpace."
                : "Saved in this browser."),
    });
    status.setAttribute("role", "status");
    this.note = "";
    this.bad = false;
    const button = make("button", {
      class: "btn primary",
      type: "button",
      textContent: user ? "Sync now" : "Sign in",
    });
    on(button, "click", () =>
      this.attempt(async () => {
        if (!user)
          return void (await call({
            type: "open-site",
            path: "/account/sign-in",
          }));
        button.disabled = true;
        button.textContent = "Syncing…";
        try {
          await this.flush();
          await call({ type: "sync" });
          await this.refresh(false);
          this.render();
        } finally {
          this.renderFooter();
        }
      }),
    );
    const auto = make("input", {
      type: "checkbox",
      checked: sync.auto,
      disabled: !user,
    });
    on(auto, "change", () =>
      this.attempt(async () => {
        await this.flush();
        await call({ type: "set-auto-sync", on: auto.checked });
        await this.refresh(false);
        this.renderFooter();
      }),
    );
    const conflicts = sync.conflicts.map(({ key, name }) => {
      const row = make(
        "div",
        { class: "conflict" },
        make("span", {
          class: "note",
          textContent: `${name} changed here and on ThemeSpace.`,
        }),
      );
      for (const [keep, text] of [
        ["mine", "Keep this one"],
        ["theirs", "Use ThemeSpace's"],
      ] as const) {
        const choice = make("button", {
          class: "btn",
          type: "button",
          textContent: text,
        });
        on(choice, "click", () =>
          this.attempt(async () => {
            await call({ type: "sync", resolution: { key, keep } });
            await this.refresh(true);
          }),
        );
        row.append(choice);
      }
      return row;
    });
    this.footer.replaceChildren(
      status,
      ...conflicts,
      make(
        "div",
        { class: "row" },
        make("label", { class: "check" }, auto, "Auto sync"),
        button,
      ),
    );
    this.place();
  }
}

declare global {
  interface Window {
    __themespacePanel?: boolean;
  }
}
if (!window.__themespacePanel) {
  window.__themespacePanel = true;
  let panel: Panel | null = null;
  chrome.runtime.onMessage.addListener(
    (message: { type?: string }, _sender, reply: (value: unknown) => void) => {
      if (message?.type !== "ts:panel") return false;
      panel ??= new Panel();
      panel.open().then(
        () => reply({ open: true }),
        (error: Error) => reply({ error: error.message }),
      );
      return true;
    },
  );
}
