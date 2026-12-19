import { spawn } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { parseArgs } from "node:util";
import { readCode } from "../../web/lib/codes";
import { parseTheme, presets, slugify, type Theme } from "../../web/lib/theme";
import { apps, type App, type Mode } from "./apps";
import { applied, applyPlan, modeFor, realSystem, undo, type Undone } from "./apply";
import { accountName, logIn, logOut, savedLogin, withToken, type Code } from "./auth";
import { chooseApps, readPick } from "./choose";

declare const __VERSION__: string;
const help = `Put a ThemeSpace theme on the apps you pick.

  themespace apply <theme> --app <names>   Theme these apps
  themespace apply <theme>                 Pick the apps from a list
  themespace apply <theme> --all           Theme every app it finds here
  themespace undo --app <name>             Take an app's last theme back
  themespace undo                          Take the last apply back
  themespace status                        Which theme each app wears
  themespace list                          Themes you can apply
  themespace apps                          Apps it can theme, and which you have
  themespace login                         Sign in, to use your saved themes
  themespace logout                        Sign out
  themespace whoami                        Whose account this is

<theme> is a code such as SHJLK, a starter's name, a .theme.json file, or a
published theme's name or link from themespace.app.

  --app <names>     Only these apps, separated by commas
  --all             Every app it can theme that's here
  --mode <mode>     light, dark, or system (the default, when a theme has both)
  --dry-run         Show what would change, and change nothing
  --yes             Change them without asking (needs --app or --all)
  --json            Machine-readable output (apply and undo also need
                    --dry-run or --yes)
  --server <url>    Another ThemeSpace

Files you've edited since are never overwritten by undo.`;

const say = (text: string) => void process.stdout.write(`${text}\n`);
class Problem extends Error {}

/** Every request the CLI makes. */
async function send(url: URL, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, {
      ...init,
      // A token never follows a redirect to somewhere else.
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Problem(`Couldn't reach ${url.host}.`);
  }
}
async function json(url: URL): Promise<unknown> {
  const response = await send(url);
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
  const code = readCode(id);
  if (code) {
    // Your private themes open with your sign-in, sent only to its own server.
    const login = await savedLogin(await realSystem());
    const own = login && new URL(login.server).origin === new URL(server).origin;
    const response = await send(
      new URL(`/api/codes/${code}`, server),
      own ? withToken(login) : undefined,
    );
    if (response.ok)
      return parseTheme(((await response.json()) as { theme: unknown }).theme);
    if (response.status !== 404)
      throw new Problem(`${new URL(server).host} answered ${response.status}.`);
  }
  const found = (await published(server)).find(({ id: key, theme }) =>
    matches(theme, key),
  );
  if (!found)
    throw new Problem(
      code
        ? `There's no theme called "${name}", and no code you can open. If it's your private theme, sign in: themespace login`
        : `There's no theme called "${name}". Try: themespace list`,
    );
  return found.theme;
}
async function ask(question: string): Promise<string> {
  const { createInterface } = await import("node:readline/promises");
  const line = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await line.question(question);
  } finally {
    line.close();
  }
}
async function confirm(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) return false;
  return /^(y|yes)$/i.test((await ask(`${question} [y/N] `)).trim());
}
/** Opens the sign-in page when someone is at a desktop to see it. */
function openPage(url: string) {
  const { platform, env } = process;
  if (platform === "linux" && !env.DISPLAY && !env.WAYLAND_DISPLAY) return;
  const [program, ...args] =
    platform === "darwin"
      ? ["open", url]
      : platform === "win32"
        ? ["rundll32", "url.dll,FileProtocolHandler", url]
        : ["xdg-open", url];
  spawn(program, args, { stdio: "ignore", detached: true })
    .on("error", () => {}) // The link is on screen anyway.
    .unref();
}
const nameOf = (id: string) => apps.find((a) => a.id === id)?.name ?? id;
const print = (value: unknown) => say(JSON.stringify(value, null, 2));

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      app: { type: "string" },
      all: { type: "boolean" },
      mode: { type: "string" },
      "dry-run": { type: "boolean" },
      yes: { type: "boolean", short: "y" },
      json: { type: "boolean" },
      server: { type: "string" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
  });
  const [command, ...rest] = positionals;
  if (values.version) return say(__VERSION__);
  if (values.help || !command) return say(help);
  const server = values.server ?? "https://themespace.app";
  const json = !!values.json;
  // Nobody is there to answer a question, so it must already be answered.
  if (json && (command === "apply" || command === "undo") && !values["dry-run"] && !values.yes)
    throw new Problem("--json needs --dry-run or --yes.");
  const system = await realSystem();
  try {
    const only = values.app?.split(",").map((n) => n.trim()).filter(Boolean);
    const unknown = only?.find((n) => !apps.some((a) => a.id === n));
    if (unknown)
      throw new Problem(
        `It can't theme "${unknown}". It knows: ${apps.map((a) => a.id).join(", ")}.`,
      );
    if (command === "apps") {
      const list = await Promise.all(
        apps.map(async (app) => ({ id: app.id, name: app.name, found: await app.found(system) })),
      );
      if (json) return print(list);
      for (const app of list) say(`${app.found ? "✓" : " "} ${app.id.padEnd(10)} ${app.name}`);
    } else if (command === "status") {
      const wearing = await applied(system);
      const list = await Promise.all(
        apps.map(async (app) => ({
          id: app.id,
          name: app.name,
          found: await app.found(system),
          ...(wearing.get(app.id) ?? {}),
        })),
      );
      if (json) return print(list);
      for (const app of list)
        say(
          `${app.found ? "✓" : " "} ${app.id.padEnd(10)} ${
            "theme" in app && app.theme
              ? `${app.theme}${app.mode ? ` (${app.mode})` : ""}`
              : app.found
                ? "its own theme"
                : "not here"
          }`,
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
    } else if (command === "login") {
      const line = (value: unknown) => say(JSON.stringify(value));
      const outcome = await logIn(system, server, send, (code: Code) => {
        if (json) return line(code);
        say(`Your code is ${code.code}\n\nCheck it matches and approve it here:\n${code.url}\n`);
        if (process.stdout.isTTY) openPage(code.url);
      });
      const login = outcome === "approved" ? await savedLogin(system) : null;
      const name = login && (await accountName(login, send).catch(() => null));
      if (json) line({ outcome, ...(name ? { name } : {}) });
      else if (login) say(name ? `Signed in as ${name}.` : "Signed in.");
      else if (outcome === "denied") throw new Problem("That sign-in was turned down.");
      else throw new Problem("The code ran out. Try again: themespace login");
      if (!login) process.exitCode = 1;
    } else if (command === "logout") {
      const done = await logOut(system, send);
      if (json) return print({ signedIn: false, ended: done?.ended ?? true });
      if (!done) return say("You weren't signed in.");
      say(
        done.ended
          ? "Signed out."
          : `Signed out here. Couldn't reach ${new URL(done.server).host} to end it there; it ends by itself within 7 days.`,
      );
    } else if (command === "whoami") {
      const login = await savedLogin(system);
      const name = login && (await accountName(login, send));
      if (json) return print(name ? { signedIn: true, name } : { signedIn: false });
      say(name ?? "Not signed in. Try: themespace login");
    } else if (command === "undo") {
      if (only && only.length > 1)
        throw new Problem("Undo one app at a time, or all of the last apply.");
      const dry = !!values["dry-run"];
      const preview = await undo(system, only?.[0], true);
      if (json && dry) return print(undoJson(preview));
      if (!preview.length) return say("Nothing to undo.");
      if (dry) {
        showUndo(preview);
        return say("\nNothing was changed.");
      }
      if (!values.yes && process.stdin.isTTY) {
        showUndo(preview);
        if (!(await confirm("\nTake it back?"))) throw new Problem("Nothing was changed.");
      }
      const done = await undo(system, only?.[0]);
      if (json) return print(undoJson(done));
      for (const { app, theme, kept } of done) {
        say(`${nameOf(app)}: took back ${theme}.`);
        for (const path of kept) say(`  Left ${path}: you've changed it since.`);
      }
    } else if (command === "apply") {
      if (rest.length !== 1) throw new Problem("Say which theme: themespace apply nord --app ghostty");
      const theme = await find(rest[0], server);
      if (values.mode && !["light", "dark", "system"].includes(values.mode))
        throw new Problem("--mode is light, dark, or system.");
      const mode = modeFor(theme, values.mode as Mode | undefined);
      const found: string[] = [];
      for (const app of apps) if (await app.found(system)) found.push(app.id);
      const choice = chooseApps({
        found,
        named: only,
        all: values.all,
        yes: values.yes,
        canAsk: !json && !!process.stdin.isTTY,
      });
      if ("refuse" in choice) throw new Problem(choice.refuse);
      let chosen: string[];
      if ("ask" in choice) {
        if (!found.length) throw new Problem("None of the apps it can theme are here.");
        found.forEach((id, i) => say(`  ${i + 1}. ${nameOf(id)}`));
        const picked = readPick(
          await ask(`\nWhich apps get ${theme.name}? Numbers like 1,3, or "all": `),
          found,
        );
        if (picked === null) throw new Problem("Nothing was changed: that isn't one of the numbers.");
        if (!picked.length) throw new Problem("Nothing was changed.");
        chosen = picked;
      } else chosen = choice.apps;
      if (!chosen.length) throw new Problem("None of the apps it can theme are here.");
      const here = apps.filter((a) => chosen.includes(a.id));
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
      // What a person sees; the program a file is handed to is ours alone.
      const changes = await Promise.all(
        plans.flatMap(({ app, plan }) =>
          (plan?.changes ?? [])
            .filter((c) => !c.path.startsWith(system.temporary))
            .map(async (c) => ({
              app: app.id,
              path: c.path,
              action: (await system.exists(c.path)) ? "change" : "create",
              summary: c.why,
            })),
        ),
      );
      if (json && values["dry-run"])
        return print({
          theme: theme.name,
          mode,
          changes,
          runs: plans.flatMap(({ app, plan }) =>
            (plan?.after ?? []).map((c) => ({ app: app.id, why: c.why })),
          ),
          problems: plans.flatMap(({ app, error }) =>
            error ? [{ app: app.id, message: error.message }] : [],
          ),
        });
      const show = () => {
        for (const { app, plan, error } of plans) {
          say(app.name);
          if (error) say(`  Can't: ${error.message}`);
          for (const c of changes.filter((c) => c.app === app.id))
            say(`  ${c.action.padEnd(6)} ${c.path}\n         ${c.summary}`);
          for (const { why } of plan?.after ?? []) say(`  run    to ${why}`);
        }
      };
      if (values["dry-run"]) {
        show();
        return say("\nNothing was changed.");
      }
      if (!values.yes) {
        show();
        if (!(await confirm(`\nApply ${theme.name}?`)))
          throw new Problem(
            process.stdin.isTTY ? "Nothing was changed." : "Add --yes to apply it.",
          );
      }
      let failed = plans.length - ready.length;
      const outcome: { app: string; ok: boolean; message?: string; note?: string }[] = [];
      for (const { app, plan, error } of plans) {
        if (error) {
          outcome.push({ app: app.id, ok: false, message: error.message });
          if (!json) say(`✗ ${app.name}: ${error.message}`);
          continue;
        }
        try {
          await applyPlan(system, app, theme, mode, plan!);
          outcome.push({ app: app.id, ok: true, note: plan!.note });
          if (!json) say(`✓ ${app.name}${plan!.note ? `. ${plan!.note}` : ""}`);
        } catch (cause) {
          failed++;
          outcome.push({ app: app.id, ok: false, message: (cause as Error).message });
          if (!json) say(`✗ ${app.name}: ${(cause as Error).message}`);
        }
      }
      if (json) print({ theme: theme.name, mode, apps: outcome });
      else
        say(
          `\nTake it back with: themespace undo${here.length === 1 ? ` --app ${here[0].id}` : ""}`,
        );
      if (failed) process.exitCode = 1;
    } else throw new Problem(`There's no "${command}". Try: themespace --help`);
  } finally {
    await rm(system.temporary, { recursive: true, force: true });
  }
}
function showUndo(steps: Undone[]) {
  for (const step of steps) {
    say(`${nameOf(step.app)}: take back ${step.theme}`);
    for (const path of step.restored) say(`  restore ${path}`);
    for (const path of step.removed) say(`  remove  ${path}`);
    for (const path of step.kept) say(`  leave   ${path} (you've changed it since)`);
    for (const why of step.runs) say(`  run     to ${why}`);
  }
}
function undoJson(steps: Undone[]) {
  return {
    changes: steps.flatMap((step) => [
      ...step.restored.map((path) => ({ app: step.app, path, action: "restore", summary: `Put back what was there before ${step.theme}` })),
      ...step.removed.map((path) => ({ app: step.app, path, action: "remove", summary: `Remove this file, added for ${step.theme}` })),
      ...step.kept.map((path) => ({ app: step.app, path, action: "keep", summary: "Changed since, so it's left alone" })),
    ]),
    runs: steps.flatMap((step) => step.runs.map((why) => ({ app: step.app, why }))),
  };
}
main().catch((error: Error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
