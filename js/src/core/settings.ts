import { canonical, readCode } from "../../../web/lib/codes";
import { parseTheme, presets, slugify, type Appearance, type Theme } from "../../../web/lib/theme";
import codes from "../../../rust/themespace/data/codes.json";
import { controls, type Changes } from "./controls";

/** Which appearance to use; `system` follows the computer. */
export type Mode = "system" | Appearance;
/** A theme someone made or added. */
export type Added = {
  theme: Theme;
  /** The code it came with. An edited theme has none. */
  code?: string;
};
/**
 * What a person chose in an app. It's the same JSON as the Rust crate's
 * `Settings`, and every function here returns a new one.
 */
export type Settings = {
  mode: Mode;
  /** What the sliders changed, over whichever theme is in use. */
  changes: Changes;
  light: Theme;
  dark: Theme;
  added: Added[];
};

export const appearances = ["light", "dark"] as const;
/** The few themes to show before someone asks for more. */
export const featured: readonly Theme[] = presets.slice(0, 6);
export const defaultSettings: Settings = {
  mode: "system",
  changes: {},
  light: presets[0],
  dark: presets[0],
  added: [],
};

const idOf = new Map<string, string>(Object.entries(codes));
const codeOf = new Map([...idOf].map(([code, id]) => [id, code]));
let library: Promise<readonly Theme[]> | undefined;
/** Every theme that comes with the package. Most load only when asked for. */
export const loadThemes = () =>
  (library ??= import("../../../web/data/catalog.json").then(
    (file) => [...presets, ...(file.default as unknown as Theme[])],
    (error) => {
      library = undefined;
      throw error;
    },
  ));
/** The built-in theme with this code, if there is one. */
export async function builtIn(code: string): Promise<Theme | undefined> {
  const id = idOf.get(code);
  return id ? (await loadThemes()).find((t) => t.id === id) : undefined;
}

export const has = (theme: Theme, appearance: Appearance) =>
  !!theme.modes[appearance];
export const uses = (settings: Settings, id: string, appearance: Appearance) =>
  settings[appearance].id === id;

/** The code that stands for a theme, if it's known. */
export const codeFor = (settings: Settings, id: string): string | undefined => {
  const mine = settings.added.find((a) => a.theme.id === id);
  return mine ? mine.code : codeOf.get(id);
};

/** The featured themes, the person's own, and whatever else is in use. */
export function mainList(settings: Settings): Theme[] {
  const list = [...featured, ...settings.added.map((a) => a.theme)];
  for (const appearance of appearances)
    if (!list.some((t) => t.id === settings[appearance].id))
      list.push(settings[appearance]);
  return list;
}

/** Themes whose name and author hold every word of the search. */
export function search(themes: readonly Theme[], query: string): Theme[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return themes.filter((theme) => {
    const text = `${theme.name} ${theme.author}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** Uses a theme for light or dark, or for every appearance it has. */
export function choose(
  settings: Settings,
  theme: Theme,
  only?: Appearance,
): Settings {
  const next = { ...settings };
  for (const appearance of only ? [only] : appearances)
    if (has(theme, appearance)) next[appearance] = theme;
  return next;
}

/** Adds a theme or replaces the one with its ID, wherever it's in use. */
export function keep(settings: Settings, added: Added): Settings {
  const next = { ...settings };
  const { id } = added.theme;
  for (const appearance of appearances)
    if (next[appearance].id === id)
      next[appearance] = has(added.theme, appearance) ? added.theme : presets[0];
  next.added = settings.added.some((a) => a.theme.id === id)
    ? settings.added.map((a) => (a.theme.id === id ? added : a))
    : [...settings.added, added];
  return next;
}

/**
 * Keeps a theme without using it. A newer copy of one added before replaces
 * it; any other with the same ID gets an ID of its own, so adding a theme never
 * loses one. `known` are the built-in themes, from `loadThemes`.
 */
export function insert(
  settings: Settings,
  theme: Theme,
  code: string | undefined,
  known: readonly Theme[],
): { settings: Settings; theme: Theme } {
  let next = theme;
  for (let n = 2; ; n++) {
    const { id } = next;
    const shipped = codeOf.has(id) ? known.find((t) => t.id === id) : undefined;
    if (shipped && canonical(shipped) === canonical(next))
      return { settings, theme: shipped };
    const old = settings.added.find((a) => a.theme.id === id)?.theme;
    const same = old && old.name === next.name && old.author === next.author;
    if (!codeOf.has(id) && (!old || same)) break;
    next = { ...theme, id: `${theme.id}-${n}` };
  }
  return { settings: keep(settings, { theme: next, ...(code && { code }) }), theme: next };
}

/** Keeps a theme and uses it. */
export function add(
  settings: Settings,
  theme: Theme,
  code: string | undefined,
  known: readonly Theme[],
): { settings: Settings; theme: Theme } {
  const kept = insert(settings, theme, code, known);
  return { ...kept, settings: choose(kept.settings, kept.theme) };
}

/** Removes an added theme. Where it was in use, the first built-in takes its place. */
export function remove(settings: Settings, id: string): Settings {
  if (!settings.added.some((a) => a.theme.id === id)) return settings;
  const or = (theme: Theme) => (theme.id === id ? presets[0] : theme);
  return {
    ...settings,
    light: or(settings.light),
    dark: or(settings.dark),
    added: settings.added.filter((a) => a.theme.id !== id),
  };
}

/** An ID nothing else has. */
export function freeId(settings: Settings, name: string): string {
  const wanted = slugify(name);
  let id = wanted;
  for (let n = 2; codeOf.has(id) || settings.added.some((a) => a.theme.id === id); n++)
    id = `${wanted}-${n}`;
  return id;
}

/** Reads saved settings. A part that can't be read becomes its default. */
export function readSettings(value: unknown): Settings {
  const saved = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const theme = (raw: unknown): Theme | undefined => {
    try {
      return parseTheme(raw);
    } catch {
      return undefined;
    }
  };
  const slot = (appearance: Appearance) => {
    const found = theme(saved[appearance]);
    return found && has(found, appearance) ? found : presets[0];
  };
  const changes: Changes = {};
  const given = (saved.changes ?? {}) as Record<string, unknown>;
  for (const { key, min, max } of controls) {
    const moved = given[key];
    if (typeof moved === "number" && Number.isFinite(moved))
      changes[key] = Math.min(max, Math.max(min, moved));
  }
  const added: Added[] = [];
  for (const item of Array.isArray(saved.added) ? saved.added : []) {
    const found = theme(item?.theme),
      code = typeof item?.code === "string" ? readCode(item.code) : null;
    if (found) added.push({ theme: found, ...(code && { code }) });
  }
  return {
    mode: saved.mode === "light" || saved.mode === "dark" ? saved.mode : "system",
    changes,
    light: slot("light"),
    dark: slot("dark"),
    added,
  };
}
