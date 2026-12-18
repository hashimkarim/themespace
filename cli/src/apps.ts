import { strToU8, zipSync } from "fflate";
import { join } from "node:path";
import { generateTarget } from "../../web/lib/exporters";
import { slugify, type Appearance, type Theme } from "../../web/lib/theme";
import { setJson } from "./jsonc";

/** A mode, or both with the system choosing between them. */
export type Mode = Appearance | "system";
/** `why` is one line saying what the change does, shown before applying. */
export type Change = { path: string; content: string | Uint8Array; why: string };
export type Command = { run: string[]; why: string };
export type Plan = {
  changes: Change[];
  /** Run after the files are in place, and what undoing needs instead. */
  after?: Command[];
  undo?: Command[];
  /** What the person still has to do, if anything. */
  note?: string;
};
export type System = {
  home: string;
  env: NodeJS.ProcessEnv;
  platform: NodeJS.Platform;
  exists(path: string): Promise<boolean>;
  /** "" when there's no such file. */
  read(path: string): Promise<string>;
  /** The full path of a program, if it's installed. */
  which(program: string): Promise<string | null>;
  temporary: string;
};
export type App = {
  id: string;
  name: string;
  found(system: System): Promise<boolean>;
  plan(system: System, theme: Theme, mode: Mode): Promise<Plan>;
};

const config = (s: System) =>
  s.env.XDG_CONFIG_HOME || join(s.home, ".config");
const file = (theme: Theme, target: string, mode: Appearance, ending = "") =>
  generateTarget(theme, target).find((f) =>
    f.path.endsWith(`-${mode}${ending}`),
  )!;
const modesOf = (mode: Mode): Appearance[] =>
  mode === "system" ? ["light", "dark"] : [mode];
const slug = (theme: Theme) => slugify(theme.name);

/** Set `key = value` in a line-based config: the last one that counts, else a new line. */
export function setLine(text: string, key: RegExp, line: string): string {
  const lines = text.split("\n");
  const at = lines.findLastIndex((l) => key.test(l));
  if (at >= 0) lines[at] = line;
  else {
    if (lines.at(-1) === "") lines.pop();
    lines.push(line, "");
  }
  return lines.join("\n");
}

async function firstOf(s: System, paths: string[]) {
  for (const path of paths) if (await s.exists(path)) return path;
  return null;
}

const ghostty: App = {
  id: "ghostty",
  name: "Ghostty",
  async found(s) {
    return (
      !!(await s.which("ghostty")) || s.exists(join(config(s), "ghostty"))
    );
  },
  async plan(s, theme, mode) {
    const dir = join(config(s), "ghostty");
    // Ghostty reads both when both exist, and the newer name last.
    const path =
      (await firstOf(s, [join(dir, "config.ghostty"), join(dir, "config")])) ??
      join(dir, "config.ghostty");
    const files = modesOf(mode).map((m) => file(theme, "ghostty", m));
    const value =
      mode === "system"
        ? `light:${slug(theme)}-light,dark:${slug(theme)}-dark`
        : `${slug(theme)}-${mode}`;
    return {
      changes: [
        ...files.map((f) => ({
          path: join(dir, "themes", f.path),
          content: f.content,
          why: `Add the ${theme.name} theme`,
        })),
        {
          path,
          content: setLine(
            await s.read(path),
            /^\s*theme\s*=/,
            `theme = ${value}`,
          ),
          why: `Set theme = ${value}`,
        },
      ],
      note: "Reload it with Ctrl+Shift+, (or Cmd+Shift+, on macOS).",
    };
  },
};

const zed: App = {
  id: "zed",
  name: "Zed",
  async found(s) {
    return (
      !!(await firstOf(s, [join(config(s), "zed")])) ||
      !!(await s.which("zed")) ||
      !!(await s.which("zeditor"))
    );
  },
  async plan(s, theme, mode) {
    const dir = join(config(s), "zed");
    const path = join(dir, "settings.json");
    const family = generateTarget(theme, "zed").find((f) =>
      f.path.endsWith(".json"),
    )!;
    const value =
      mode === "system"
        ? {
            mode: "system",
            light: `${theme.name} light`,
            dark: `${theme.name} dark`,
          }
        : `${theme.name} ${mode}`;
    return {
      changes: [
        {
          path: join(dir, "themes", family.path),
          content: family.content,
          why: `Add the ${theme.name} themes`,
        },
        {
          path,
          content: setJson(await s.read(path), { theme: value }),
          why: `Set "theme" to ${theme.name}`,
        },
      ],
    };
  },
};

/** An extension package, so VS Code installs and removes it as its own. */
export function vsix(theme: Theme): Uint8Array {
  const files = generateTarget(theme, "vscode");
  const manifest = JSON.parse(
    files.find((f) => f.path === "package.json")!.content,
  ) as Record<string, string>;
  const xml = (text: string) =>
    text.replace(
      /[<>&"']/g,
      (c) =>
        ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[
          c
        ]!,
    );
  return zipSync({
    "[Content_Types].xml": strToU8(
      `<?xml version="1.0" encoding="utf-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension=".json" ContentType="application/json"/><Default Extension=".vsixmanifest" ContentType="text/xml"/></Types>`,
    ),
    "extension.vsixmanifest": strToU8(
      `<?xml version="1.0" encoding="utf-8"?><PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011"><Metadata><Identity Language="en-US" Id="${xml(manifest.name)}" Version="${xml(manifest.version)}" Publisher="${xml(manifest.publisher)}"/><DisplayName>${xml(manifest.displayName)}</DisplayName><Description xml:space="preserve">${xml(manifest.description)}</Description><Categories>Themes</Categories><Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="^1.90.0"/></Properties></Metadata><Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation><Dependencies/><Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/></Assets></PackageManifest>`,
    ),
    "extension/package.json": strToU8(JSON.stringify(manifest, null, 2)),
    ...Object.fromEntries(
      files
        .filter((f) => f.path.startsWith("themes/"))
        .map((f) => [`extension/${f.path}`, strToU8(f.content)]),
    ),
  });
}
const vscode: App = {
  id: "vscode",
  name: "VS Code",
  found: async (s) => !!(await s.which("code")),
  async plan(s, theme, mode) {
    const dir =
      s.platform === "darwin"
        ? join(s.home, "Library/Application Support/Code")
        : s.platform === "win32"
          ? join(s.env.APPDATA || join(s.home, "AppData/Roaming"), "Code")
          : join(config(s), "Code");
    const path = join(dir, "User", "settings.json");
    const code = (await s.which("code"))!;
    const pack = join(s.temporary, `${slug(theme)}.vsix`);
    return {
      changes: [
        {
          path,
          content: setJson(
            await s.read(path),
            mode === "system"
              ? {
                  "window.autoDetectColorScheme": true,
                  "workbench.preferredLightColorTheme": `${theme.name} light`,
                  "workbench.preferredDarkColorTheme": `${theme.name} dark`,
                }
              : {
                  // Left on, the system's choice would hide this one.
                  ...(/"window\.autoDetectColorScheme"\s*:\s*true/.test(
                    await s.read(path),
                  )
                    ? { "window.autoDetectColorScheme": false }
                    : {}),
                  "workbench.colorTheme": `${theme.name} ${mode}`,
                },
          ),
          why: `Set the colour theme to ${theme.name}`,
        },
        { path: pack, content: vsix(theme), why: "Package the theme" },
      ],
      after: [
        {
          run: [code, "--install-extension", pack, "--force"],
          why: "install the theme",
        },
      ],
      undo: [
        {
          run: [code, "--uninstall-extension", `themespace-local.${slug(theme)}`],
          why: "remove the theme",
        },
      ],
    };
  },
};

const bat: App = {
  id: "bat",
  name: "bat",
  found: async (s) => !!(await s.which("bat")),
  async plan(s, theme, mode) {
    const dir = s.env.BAT_CONFIG_DIR || join(config(s), "bat");
    const path = s.env.BAT_CONFIG_PATH || join(dir, "config");
    const run = [(await s.which("bat"))!, "cache", "--build"];
    let text = await s.read(path);
    const set = (key: string, value: string) => {
      text = setLine(
        text,
        new RegExp(`^\\s*--${key}(?:=|\\s)`),
        `--${key}="${value}"`,
      );
    };
    if (mode === "system") {
      set("theme", "auto");
      for (const m of ["light", "dark"] as const)
        set(`theme-${m}`, `${slug(theme)}-${m}`);
    } else set("theme", `${slug(theme)}-${mode}`);
    return {
      changes: [
        ...modesOf(mode).map((m) => {
          const f = file(theme, "bat", m, ".tmTheme");
          return {
            path: join(dir, "themes", f.path),
            content: f.content,
            why: `Add the ${theme.name} ${m} theme`,
          };
        }),
        { path, content: text, why: `Set --theme to ${theme.name}` },
      ],
      after: [{ run, why: "read the theme" }],
      undo: [{ run, why: "forget the theme" }],
    };
  },
};

const tmux: App = {
  id: "tmux",
  name: "tmux",
  found: async (s) => !!(await s.which("tmux")),
  async plan(s, theme, mode) {
    const dir = join(config(s), "tmux");
    const path =
      (await firstOf(s, [join(s.home, ".tmux.conf"), join(dir, "tmux.conf")])) ??
      join(dir, "tmux.conf");
    // tmux can't follow the system, so it gets the theme's own preference.
    const f = file(
      theme,
      "tmux",
      mode === "system" ? theme.defaultAppearance : mode,
      ".conf",
    );
    const themed = join(dir, "themes", f.path);
    if (/["'\\$\n#]/.test(themed))
      throw new Error(`tmux can't load a theme from ${themed}.`);
    return {
      changes: [
        { path: themed, content: f.content, why: `Add the ${theme.name} theme` },
        {
          path,
          content: setLine(
            await s.read(path),
            /^\s*source-file\b.*# ThemeSpace$/,
            `source-file "${themed}" # ThemeSpace`,
          ),
          why: `Load the ${theme.name} theme`,
        },
      ],
      note: `Reload it with: tmux source-file ${path}`,
    };
  },
};

export const apps: App[] = [ghostty, vscode, zed, bat, tmux];
