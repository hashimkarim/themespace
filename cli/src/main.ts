import { readFile, rm } from "node:fs/promises";
import { parseArgs } from "node:util";
import { parseTheme, presets, slugify, type Theme } from "../../web/lib/theme";
import { apps, type App, type Mode } from "./apps";
import { applyPlan, modeFor, realSystem, undo } from "./apply";

declare const __VERSION__: string;
const help = `Put a ThemeSpace theme on your apps.

  themespace apply <theme>   Theme the apps you have
  themespace undo            Take the last theme back
  themespace list            Themes you can apply
  themespace apps            Apps it can theme, and which you have

<theme> is a starter's name, a .theme.json file, or a published theme's name
or link from themespace.app.

  --app <names>     Only these apps, separated by commas
  --mode <mode>     light, dark, or system (the default, when a theme has both)
  --dry-run         Show what would change, and change nothing
  --yes             Change them without asking
  --server <url>    Another ThemeSpace

Files you've edited since are never overwritten by undo.`;

const say = (text: string) => void process.stdout.write(`${text}\n`);
class Problem extends Error {}

async function json(url: URL): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new Problem(`Couldn't reach ${url.host}.`);
  }
  if (!response.ok) throw new Problem(`${url.host} answered ${response.status}.`);
  return response.json();
}
async function published(server: string) {
  const data = (await json(new URL("/api/themes", server))) as {
    themes?: { id: string; theme: unknown }[];
  };
  return (data.themes ?? []).flatMap(({ id, theme }) => {
    try {
      return [{ id, theme: parseTheme(theme) }];
    } catch {
      return [];
    }
  });
}
async function find(name: string, server: string): Promise<Theme> {
  if (/\.json$/i.test(name)) {
    let text: string;
    try {
      text = await readFile(name, "utf8");
    } catch {
      throw new Problem(`Couldn't read ${name}.`);
    }
    try {
      return parseTheme(JSON.parse(text));
    } catch (error) {
      throw new Problem(`${name} isn't a theme: ${(error as Error).message}`);
    }
  }
  const id = /^https?:/.test(name)
    ? new URL(name).pathname.split("/").filter(Boolean).at(-1) ?? ""
    : name;
  const matches = (theme: Theme, key = "") =>
    key === id || theme.id === slugify(id) || slugify(theme.name) === slugify(id);
  const starter = presets.find((t) => matches(t));
  if (starter) return starter;
  const found = (await published(server)).find(({ id: key, theme }) =>
    matches(theme, key),
  );
  if (!found)
    throw new Problem(`There's no theme called "${name}". Try: themespace list`);
  return found.theme;
}
async function confirm(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) return false;
  const { createInterface } = await import("node:readline/promises");
  const line = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^(y|yes)$/i.test((await line.question(`${question} [y/N] `)).trim());
  } finally {
    line.close();
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      app: { type: "string" },
      mode: { type: "string" },
      "dry-run": { type: "boolean" },
      yes: { type: "boolean", short: "y" },
      server: { type: "string" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
  });
  const [command, ...rest] = positionals;
  if (values.version) return say(__VERSION__);
  if (values.help || !command) return say(help);
  const server = values.server ?? "https://themespace.app";
  const system = await realSystem();
  try {
    const only = values.app?.split(",").map((n) => n.trim());
    const unknown = only?.find((n) => !apps.some((a) => a.id === n));
    if (unknown)
      throw new Problem(
        `It can't theme "${unknown}". It knows: ${apps.map((a) => a.id).join(", ")}.`,
      );
    if (command === "apps") {
      for (const app of apps)
        say(
          `${(await app.found(system)) ? "✓" : " "} ${app.id.padEnd(10)} ${app.name}`,
        );
    } else if (command === "list") {
      for (const theme of presets) say(`${theme.id.padEnd(16)} ${theme.name}`);
      const community = await published(server).catch(() => null);
      if (!community) say("\nCouldn't reach ThemeSpace for published themes.");
      else if (community.length) {
        say("\nPublished");
        for (const { theme } of community)
          say(`${slugify(theme.name).padEnd(16)} ${theme.name}, by ${theme.author}`);
      }
    } else if (command === "undo") {
      if (only && only.length > 1)
        throw new Problem("Undo one app at a time, or all of the last theme.");
      const done = await undo(system, only?.[0]);
      if (!done.length) return say("Nothing to undo.");
      for (const { app, theme, kept } of done) {
        say(`${apps.find((a) => a.id === app)?.name ?? app}: took back ${theme}.`);
        for (const path of kept) say(`  Left ${path}: you've changed it since.`);
      }
    } else if (command === "apply") {
      if (rest.length !== 1) throw new Problem("Say which theme: themespace apply nord");
      const theme = await find(rest[0], server);
      if (values.mode && !["light", "dark", "system"].includes(values.mode))
        throw new Problem("--mode is light, dark, or system.");
      const mode = modeFor(theme, values.mode as Mode | undefined);
      const here: App[] = [];
      for (const app of apps)
        if (only ? only.includes(app.id) : await app.found(system)) {
          if (!(await app.found(system)))
            throw new Problem(`${app.name} isn't installed here.`);
          here.push(app);
        }
      if (!here.length) throw new Problem("None of the apps it can theme are here.");
      const plans = await Promise.all(
        here.map(async (app) => {
          try {
            return { app, plan: await app.plan(system, theme, mode) };
          } catch (error) {
            return { app, error: error as Error };
          }
        }),
      );
      const ready = plans.filter((p) => p.plan);
      const show = async () => {
        for (const { app, plan, error } of plans) {
          say(app.name);
          if (error) say(`  Can't: ${error.message}`);
          for (const { path } of plan?.changes ?? [])
            if (!path.startsWith(system.temporary))
              say(`  ${(await system.exists(path)) ? "change" : "create"} ${path}`);
          for (const { run } of plan?.after ?? [])
            say(
              `  run    ${[run[0].split(/[\\/]/).at(-1), ...run.slice(1).map((a) => (a.startsWith(system.temporary) ? a.slice(system.temporary.length + 1) : a))].join(" ")}`,
            );
        }
      };
      if (values["dry-run"]) {
        await show();
        return say("\nNothing was changed.");
      }
      if (!values.yes) {
        await show();
        if (!(await confirm(`\nApply ${theme.name}?`)))
          throw new Problem(
            process.stdin.isTTY ? "Nothing was changed." : "Add --yes to apply it.",
          );
      }
      let failed = plans.length - ready.length;
      for (const { app, plan, error } of plans) {
        if (error) {
          say(`✗ ${app.name}: ${error.message}`);
          continue;
        }
        try {
          await applyPlan(system, app, theme, plan!);
          say(`✓ ${app.name}${plan!.note ? `. ${plan!.note}` : ""}`);
        } catch (cause) {
          failed++;
          say(`✗ ${app.name}: ${(cause as Error).message}`);
        }
      }
      say(`\nTake it back with: themespace undo`);
      if (failed) process.exitCode = 1;
    } else throw new Problem(`There's no "${command}". Try: themespace --help`);
  } finally {
    await rm(system.temporary, { recursive: true, force: true });
  }
}
main().catch((error: Error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
