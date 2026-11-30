import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  access,
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import type { App, Command, Mode, Plan, System } from "./apps";
import type { Theme } from "../../web/lib/theme";

export async function realSystem(
  env: NodeJS.ProcessEnv = process.env,
): Promise<System> {
  return {
    env,
    home: env.HOME || homedir(),
    platform: process.platform,
    exists: (path) =>
      access(path).then(
        () => true,
        () => false,
      ),
    read: (path) =>
      readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return "";
        throw error;
      }),
    async which(program) {
      const endings =
        process.platform === "win32" ? [".exe", ".cmd", ".bat"] : [""];
      for (const dir of (env.PATH ?? "").split(delimiter))
        for (const ending of endings) {
          const path = join(dir, program + ending);
          if (dir && (await stat(path).catch(() => null))?.isFile()) return path;
        }
      return null;
    },
    temporary: await mkdtemp(join(tmpdir(), "themespace-")),
  };
}

type Saved = { path: string; before: string | null; after: string };
type Record_ = {
  app: string;
  theme: string;
  at: string;
  files: Saved[];
  undo: Command[];
};
const history = (s: System) =>
  join(
    s.env.XDG_STATE_HOME || join(s.home, ".local/state"),
    "themespace",
    "history",
  );

/** Through links, so a config kept elsewhere stays linked. */
async function target(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch {
    try {
      return join(await realpath(dirname(path)), path.split(/[\\/]/).at(-1)!);
    } catch {
      return path;
    }
  }
}
/** All or nothing, and with the permissions it had. */
async function write(path: string, content: string | Uint8Array) {
  const real = await target(path);
  await mkdir(dirname(real), { recursive: true });
  const mode = (await stat(real).catch(() => null))?.mode;
  const next = `${real}.${randomUUID().slice(0, 8)}.tmp`;
  try {
    await writeFile(next, content, { flag: "wx" });
    if (mode !== undefined) await chmod(next, mode & 0o777);
    await rename(next, real);
  } catch (error) {
    await rm(next, { force: true });
    throw error;
  }
}
function run({ run: [program, ...args], why }: Command, env: NodeJS.ProcessEnv) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(program, args, {
      env,
      stdio: ["ignore", "ignore", "pipe"],
      shell: false,
    });
    let problem = "";
    child.stderr.on("data", (d: Buffer) => {
      if (problem.length < 2000) problem += d;
    });
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve()
        : reject(
            new Error(
              `Couldn't ${why}: ${problem.trim().split("\n").at(-1) || `${program} failed`}`,
            ),
          ),
    );
  });
}

export async function applyPlan(
  s: System,
  app: App,
  theme: Theme,
  plan: Plan,
): Promise<void> {
  const files: Saved[] = [];
  for (const change of plan.changes) {
    // What we hand to another program is ours alone; nothing to give back.
    if (change.path.startsWith(s.temporary)) continue;
    files.push({
      path: change.path,
      before: (await s.exists(change.path)) ? await s.read(change.path) : null,
      after: String(change.content),
    });
  }
  const record: Record_ = {
    app: app.id,
    theme: theme.name,
    at: new Date().toISOString(),
    files,
    undo: plan.undo ?? [],
  };
  const name = `${record.at.replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}-${app.id}.json`;
  const path = join(history(s), name);
  // Kept before anything changes, and private: settings can hold secrets.
  await mkdir(history(s), { recursive: true, mode: 0o700 });
  await writeFile(path, JSON.stringify(record), { mode: 0o600, flag: "wx" });
  const done: Saved[] = [];
  try {
    for (const change of plan.changes) {
      await write(change.path, change.content);
      const saved = files.find((f) => f.path === change.path);
      if (saved) done.push(saved);
    }
    for (const command of plan.after ?? []) await run(command, s.env);
  } catch (error) {
    for (const saved of done.reverse()) await giveBack(saved);
    await rm(path, { force: true });
    throw error;
  }
}
async function giveBack({ path, before }: Saved) {
  if (before === null) await rm(path, { force: true });
  else await write(path, before);
}

export type Undone = { app: string; theme: string; kept: string[] };
/** Take back the last theme, or an app's last one. Files edited since are left alone. */
export async function undo(s: System, only?: string): Promise<Undone[]> {
  const names = (await readdir(history(s)).catch(() => []))
    .filter((n) => n.endsWith(".json"))
    .sort()
    .reverse();
  const records = await Promise.all(
    names.map(async (name) => ({
      name,
      record: JSON.parse(
        await readFile(join(history(s), name), "utf8"),
      ) as Record_,
    })),
  );
  const mine = records.filter(({ record }) => !only || record.app === only);
  const last = mine[0]?.record;
  if (!last) return [];
  // One `apply` is one step, however many apps it touched.
  const started = Date.parse(last.at);
  const step: typeof mine = [];
  for (const entry of mine) {
    if (
      entry.record.theme !== last.theme ||
      step.some((e) => e.record.app === entry.record.app) ||
      started - Date.parse(entry.record.at) > 120_000
    )
      break;
    step.push(entry);
  }
  const results: Undone[] = [];
  for (const { name, record } of step) {
    const kept: string[] = [];
    for (const saved of [...record.files].reverse())
      if ((await s.read(saved.path)) === saved.after) await giveBack(saved);
      else if (await s.exists(saved.path)) kept.push(saved.path);
    // An earlier theme of the same name is still using what this would remove.
    const shared = records.some(
      (other) =>
        other.name !== name &&
        !step.includes(other) &&
        other.record.app === record.app &&
        other.record.theme === record.theme,
    );
    if (!shared || record.app !== "vscode")
      for (const command of record.undo) await run(command, s.env);
    await rm(join(history(s), name), { force: true });
    results.push({ app: record.app, theme: record.theme, kept });
  }
  return results;
}

/** The mode a theme can really show. */
export function modeFor(theme: Theme, asked?: Mode): Mode {
  const both = theme.modes.dark && theme.modes.light;
  if (!asked) return both ? "system" : theme.defaultAppearance;
  if (asked === "system" && !both)
    throw new Error(`${theme.name} has only a ${theme.defaultAppearance} mode.`);
  if (asked !== "system" && !theme.modes[asked])
    throw new Error(`${theme.name} has no ${asked} mode.`);
  return asked;
}
