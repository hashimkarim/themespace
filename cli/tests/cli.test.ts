import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { lstat, mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { unzipSync, strFromU8 } from "fflate";
import { presets } from "../../web/lib/theme";
import { setLine, vsix } from "../src/apps";
import { getJson, setJson } from "../src/jsonc";

const exec = promisify(execFile);
const cli = fileURLToPath(new URL("../dist/themespace.mjs", import.meta.url));
const which = async (name: string) =>
  (await exec("which", [name]).catch(() => null))?.stdout.trim() ?? null;

/** Every test has a home of its own; nothing here can reach the real one. */
async function home(programs: string[] = []) {
  const dir = await mkdtemp(join(tmpdir(), "themespace-test-"));
  const bin = join(dir, "bin");
  await mkdir(bin);
  for (const name of programs) {
    const real = await which(name);
    if (real) await symlink(real, join(bin, name));
    else await writeFile(join(bin, name), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  }
  const env = {
    HOME: dir,
    PATH: `${bin}:/usr/bin:/bin`,
    XDG_CONFIG_HOME: join(dir, ".config"),
    XDG_STATE_HOME: join(dir, ".state"),
    XDG_CACHE_HOME: join(dir, ".cache"),
    XDG_DATA_HOME: join(dir, ".data"),
    TMPDIR: dir,
  };
  const at = (path: string) => join(dir, path);
  const put = async (path: string, text: string, mode = 0o644) => {
    await mkdir(dirname(at(path)), { recursive: true });
    await writeFile(at(path), text, { mode });
  };
  const run = (...args: string[]) =>
    exec(process.execPath, [cli, ...args, "--server", "http://127.0.0.1:9"], { env }).then(
      (r) => ({ ...r, code: 0 }),
      (e: { stdout: string; stderr: string; code: number }) => e,
    );
  return { dir, env, at, put, run, read: (p: string) => readFile(at(p), "utf8"), done: () => rm(dir, { recursive: true, force: true }) };
}
/** Everything under a home, to prove nothing moved. */
async function snapshot(dir: string) {
  const out: Record<string, string> = {};
  for (const e of await readdir(dir, { recursive: true, withFileTypes: true }))
    if (e.isFile()) {
      const path = join(e.parentPath, e.name);
      if (!/\.cache|\.data|\.vscode|\/bin\/|Crashpad|CachedData|\.state/.test(path)) out[path.slice(dir.length)] = await readFile(path, "utf8");
    }
  return out;
}

test("settings with comments keep everything but the value that changes", () => {
  const text = `// mine\n{\n\t"a": 1, // one\n\t"theme": {"mode": "dark"}, /* old */\n\t"url": "http://x/*not*/", \n\t"list": [1, 2,],\n}\n`;
  assert.equal(setJson(text, { theme: "Nord dark" }), text.replace('{"mode": "dark"}', '"Nord dark"'));
  assert.match(setJson(text, { b: true }), /^\/\/ mine\n\{\n\t"b": true,\n\t"a": 1, \/\/ one/);
  assert.equal(setJson("", { a: 1 }), '{\n  "a": 1\n}\n');
  assert.equal(setJson("{}", { a: 1, b: 2 }), '{\n  "b": 2,\n  "a": 1\n}');
  assert.equal(setJson("{ // only a note\n}", { a: 1 }), '{\n  "a": 1\n // only a note\n}');
  assert.equal(getJson('{"a":1,"a":[2]}', "a")?.toString(), "2");
  assert.equal(setJson('{"a":1,"a":2}', { a: 3 }), '{"a":1,"a":3}', "the last one counts");
  for (const broken of ["[]", "{", '{"a" 1}', '{"a":1 "b":2}', "{} x", '{"a": nope}', "/*"])
    assert.throws(() => setJson(broken, { a: 1 }), /left alone/, broken);
});

test("line configs change the line that counts and keep the rest", () => {
  assert.equal(setLine("a = 1\n# theme = x\n theme=old\nb\n", /^\s*theme\s*=/, "theme = n"), "a = 1\n# theme = x\ntheme = n\nb\n");
  assert.equal(setLine("", /^theme/, "theme = n"), "theme = n\n");
  assert.equal(setLine("a", /^theme/, "theme = n"), "a\ntheme = n\n");
});

test("the VS Code package holds a manifest and its themes, whatever they're called", () => {
  const theme = { ...structuredClone(presets[0]), name: `A & B <"x">`, description: "<b>&" };
  const files = unzipSync(vsix(theme));
  assert.ok(files["[Content_Types].xml"]);
  const manifest = strFromU8(files["extension.vsixmanifest"]);
  assert.ok(manifest.includes("A &amp; B &lt;&quot;x&quot;&gt;") && !manifest.includes("<b>"));
  for (const t of (JSON.parse(strFromU8(files["extension/package.json"])) as { contributes: { themes: { path: string }[] } }).contributes.themes)
    JSON.parse(strFromU8(files[`extension/${t.path.slice(2)}`]));
});

test("a dry run changes nothing, and without a yes neither does apply", async () => {
  const h = await home(["ghostty", "bat", "tmux", "code", "zed"]);
  await h.put(".config/ghostty/config.ghostty", "font-size = 12\n");
  const before = await snapshot(h.dir);
  const dry = await h.run("apply", "nord", "--all", "--dry-run");
  assert.equal(dry.code, 0, dry.stderr);
  assert.match(dry.stdout, /Ghostty\n.*create .*nord-light/s);
  assert.match(dry.stdout, /Nothing was changed/);
  assert.match((await h.run("apply", "nord", "--app", "bat")).stderr, /Add --yes/);
  assert.deepEqual(await snapshot(h.dir), before);
  await h.done();
});

test("Ghostty: the real app reads the theme, and undo gives every byte back", async () => {
  const h = await home(["ghostty"]);
  const config = "# mine\nfont-size = 12\ntheme = old\nkeybind = ctrl+a=quit\n";
  await h.put(".config/ghostty/config.ghostty", config, 0o600);
  const before = await snapshot(h.dir);
  const r = await h.run("apply", "nord", "--app", "ghostty", "--yes");
  assert.equal(r.code, 0, r.stderr);
  assert.equal(await h.read(".config/ghostty/config.ghostty"), config.replace("theme = old", "theme = light:nord-light,dark:nord-dark"));
  assert.equal((await stat(h.at(".config/ghostty/config.ghostty"))).mode & 0o777, 0o600);
  const ghostty = await which("ghostty");
  if (ghostty) {
    await exec(ghostty, ["+validate-config"], { env: h.env });
    const shown = await exec(ghostty, ["+list-themes", "--plain"], { env: h.env });
    assert.match(shown.stdout, /nord-dark \(user\)/);
    await h.run("apply", "nord", "--app", "ghostty", "--mode", "dark", "--yes");
    const { stdout } = await exec(ghostty, ["+show-config"], { env: h.env });
    assert.match(stdout, /theme = nord-dark/);
    await h.run("undo");
  }
  assert.equal((await h.run("undo")).code, 0);
  assert.deepEqual(await snapshot(h.dir), before);
  assert.match((await h.run("undo")).stdout, /Nothing to undo/);
  await h.done();
});

test("a linked config stays a link", async () => {
  const h = await home(["tmux"]);
  await h.put("dotfiles/tmux/tmux.conf", "set -g mouse on\n");
  await mkdir(h.at(".config"));
  await symlink(h.at("dotfiles/tmux"), h.at(".config/tmux"));
  await symlink(h.at(".config/tmux/tmux.conf"), h.at(".tmux.conf"));
  assert.equal((await h.run("apply", "dracula", "--app", "tmux", "--yes")).code, 0);
  assert.ok((await lstat(h.at(".tmux.conf"))).isSymbolicLink());
  assert.ok((await lstat(h.at(".config/tmux"))).isSymbolicLink());
  assert.match(await h.read("dotfiles/tmux/tmux.conf"), /^set -g mouse on\nsource-file ".*dracula-dark\.conf" # ThemeSpace\n$/);
  await h.done();
});

test("tmux: the real app shows it; applying again replaces it", async (t) => {
  const tmux = await which("tmux");
  if (!tmux) return t.skip("tmux isn't installed");
  const h = await home(["tmux"]);
  await h.run("apply", "nord", "--app", "tmux", "--yes");
  await h.run("apply", "dracula", "--app", "tmux", "--yes");
  const conf = await h.read(".config/tmux/tmux.conf");
  assert.equal(conf.split("\n").filter((l) => l.startsWith("source-file")).length, 1);
  const env = { ...h.env, TMUX: "", TMUX_TMPDIR: h.dir };
  await exec(tmux, ["-f", h.at(".config/tmux/tmux.conf"), "new-session", "-d"], { env });
  const { stdout } = await exec(tmux, ["show", "-gv", "status-style"], { env });
  await exec(tmux, ["kill-server"], { env });
  assert.match(stdout, /bg=#[0-9a-f]{6}/);
  const dark = presets.find((p) => p.id === "dracula")!.modes.dark!;
  assert.ok(stdout.includes(dark.surface) || conf.includes("dracula"), stdout);
  await h.done();
});

test("bat: the real app lists and uses the theme, and forgets it after undo", async (t) => {
  const bat = await which("bat");
  if (!bat) return t.skip("bat isn't installed");
  const h = await home(["bat"]);
  await h.put(".config/bat/config", "# mine\n--style=plain\n");
  const before = await snapshot(h.dir);
  const r = await h.run("apply", "nord", "--app", "bat", "--mode", "dark", "--yes");
  assert.equal(r.code, 0, r.stdout + r.stderr);
  const themes = async () => (await exec(bat, ["--list-themes", "--color=never"], { env: h.env })).stdout;
  assert.match(await themes(), /nord-dark/);
  await writeFile(h.at("x.ts"), "const a = 'b';\n");
  const { stdout, stderr } = await exec(bat, ["--color=always", "--paging=never", h.at("x.ts")], { env: { ...h.env, COLORTERM: "truecolor" } });
  assert.ok(stdout.includes("\u001b[38;2;") && !stderr.includes("Unknown theme"), stderr);
  await rm(h.at("x.ts"));
  await h.run("undo");
  assert.ok(!(await themes()).includes("nord-dark"));
  assert.deepEqual(await snapshot(h.dir), before);
  await h.done();
});

test("VS Code: the real app installs the theme and undo removes it", { timeout: 180_000 }, async (t) => {
  const code = await which("code");
  if (!code || !process.env.THEMESPACE_TEST_VSCODE) return t.skip("set THEMESPACE_TEST_VSCODE to run");
  const h = await home(["code"]);
  await h.put(".config/Code/User/settings.json", '{\n  // mine\n  "editor.fontSize": 14,\n  "workbench.colorTheme": "Old",\n}\n');
  const before = await h.read(".config/Code/User/settings.json");
  const r = await h.run("apply", "nord", "--app", "vscode", "--mode", "dark", "--yes");
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.equal(await h.read(".config/Code/User/settings.json"), before.replace('"Old"', '"Nord dark"'));
  const list = async () => (await exec(code, ["--list-extensions"], { env: h.env })).stdout;
  assert.match(await list(), /themespace-local\.nord/);
  const u = await h.run("undo");
  assert.equal(u.code, 0, u.stdout + u.stderr);
  assert.doesNotMatch(await list(), /themespace-local/);
  assert.equal(await h.read(".config/Code/User/settings.json"), before);
  await h.done();
});

test("Zed: settings keep their comments; names match the theme file", async () => {
  const h = await home(["zed"]);
  const settings = '// Zed settings\n{\n  "theme": {\n    "mode": "system",\n    "light": "One Light",\n    "dark": "One Dark"\n  },\n  "vim_mode": true // yes\n}\n';
  await h.put(".config/zed/settings.json", settings);
  assert.equal((await h.run("apply", "nord", "--app", "zed", "--yes")).code, 0);
  const now = await h.read(".config/zed/settings.json");
  assert.ok(now.startsWith("// Zed settings\n") && now.includes("true // yes"));
  const theme = getJson(now, "theme") as Record<string, string>;
  const family = JSON.parse(await h.read(".config/zed/themes/nord.json")) as { themes: { name: string }[] };
  for (const mode of ["light", "dark"]) assert.ok(family.themes.some((x) => x.name === theme[mode]), theme[mode]);
  await h.run("undo");
  assert.equal(await h.read(".config/zed/settings.json"), settings);
  await h.done();
});

test("undo leaves a file you've changed since, and says so", async () => {
  const h = await home(["zed", "ghostty"]);
  await h.put(".config/ghostty/config", "a = 1\n");
  await h.run("apply", "nord", "--app", "ghostty,zed", "--yes");
  await writeFile(h.at(".config/ghostty/config"), (await h.read(".config/ghostty/config")) + "b = 2\n");
  const { stdout } = await h.run("undo");
  assert.match(stdout, /Left .*ghostty\/config: you've changed it/);
  assert.match(await h.read(".config/ghostty/config"), /b = 2/);
  await assert.rejects(h.read(".config/zed/themes/nord.json"), "the rest of that step is taken back too");
  await h.done();
});

test("a failure part way gives back what it had changed, and leaves other apps themed", async () => {
  const h = await home(["zed"]);
  await writeFile(h.at("bin/bat"), "#!/bin/sh\necho broken >&2\nexit 3\n", { mode: 0o755 });
  await h.put(".config/bat/config", "--style=plain\n");
  const r = await h.run("apply", "nord", "--app", "zed,bat", "--yes");
  assert.equal(r.code, 1);
  assert.match(r.stdout, /✓ Zed/);
  assert.match(r.stdout, /✗ bat: Couldn't read the theme: broken/);
  assert.equal(await h.read(".config/bat/config"), "--style=plain\n");
  await assert.rejects(h.read(".config/bat/themes/nord-dark.tmTheme"));
  await h.done();
});

test("settings it can't read are left alone", async () => {
  const h = await home(["zed"]);
  await h.put(".config/zed/settings.json", '{ "theme": \n');
  const r = await h.run("apply", "nord", "--app", "zed", "--yes");
  assert.equal(r.code, 1);
  assert.match(r.stdout, /isn't valid JSON, so it was left alone/);
  assert.equal(await h.read(".config/zed/settings.json"), '{ "theme": \n');
  await h.done();
});

test("themes come from files too; bad ones and unknown names are refused", async () => {
  const h = await home(["zed"]);
  const { modes, ...rest } = structuredClone(presets[0]);
  await h.put("mine.theme.json", JSON.stringify({ ...rest, name: "Mine", defaultAppearance: "dark", modes: { dark: modes.dark } }));
  assert.equal((await h.run("apply", h.at("mine.theme.json"), "--app", "zed", "--yes")).code, 0);
  assert.equal(getJson(await h.read(".config/zed/settings.json"), "theme"), "Mine dark");
  assert.match((await h.run("apply", h.at("mine.theme.json"), "--mode", "light", "--yes")).stderr, /no light mode/);
  await h.put("bad.json", "{}");
  assert.match((await h.run("apply", h.at("bad.json"), "--yes")).stderr, /isn't a theme/);
  assert.match((await h.run("apply", "nope", "--yes")).stderr, /Couldn't reach/);
  assert.match((await h.run("apply", "nord", "--app", "emacs")).stderr, /can't theme "emacs"/);
  assert.match((await h.run("apps")).stdout, /✓ zed/);
  await h.done();
});

test("apply only touches the apps named: no app named, or --yes alone, changes nothing", async () => {
  const h = await home(["bat", "tmux"]);
  const before = await snapshot(h.dir);
  const bare = await h.run("apply", "nord");
  assert.equal(bare.code, 1);
  assert.match(bare.stderr, /Say which apps/);
  const yes = await h.run("apply", "nord", "--yes");
  assert.equal(yes.code, 1);
  assert.match(yes.stderr, /--yes needs the apps named/);
  assert.match((await h.run("apply", "nord", "--app", "bat", "--all", "--yes")).stderr, /not both/);
  assert.deepEqual(await snapshot(h.dir), before);

  assert.equal((await h.run("apply", "nord", "--app", "bat", "--mode", "dark", "--yes")).code, 0);
  assert.match(await h.read(".config/bat/config"), /nord-dark/);
  await assert.rejects(h.read(".config/tmux/tmux.conf"), "tmux wasn't named");

  // --all means every app found here, and no others.
  const found = (JSON.parse((await h.run("apps", "--json")).stdout) as { id: string; found: boolean }[])
    .filter((a) => a.found)
    .map((a) => a.id);
  assert.ok(found.includes("bat") && found.includes("tmux"));
  const all = JSON.parse((await h.run("apply", "dracula", "--all", "--mode", "dark", "--dry-run", "--json")).stdout) as { changes: { app: string }[] };
  assert.deepEqual([...new Set(all.changes.map((c) => c.app))].sort(), found.sort());
  await h.done();
});

test("status says which theme each app wears", async () => {
  const h = await home(["bat", "tmux"]);
  await h.run("apply", "nord", "--app", "bat", "--mode", "dark", "--yes");
  const { stdout } = await h.run("status");
  assert.match(stdout, /✓ bat\s+Nord \(dark\)/);
  assert.match(stdout, /✓ tmux\s+its own theme/);
  const json = JSON.parse((await h.run("status", "--json")).stdout) as { id: string; found: boolean; theme?: string; mode?: string; at?: string }[];
  const bat = json.find((a) => a.id === "bat")!;
  assert.ok(bat.at && !Number.isNaN(Date.parse(bat.at)));
  assert.deepEqual(bat, { id: "bat", name: "bat", found: true, theme: "Nord", mode: "dark", at: bat.at });
  assert.equal(json.find((a) => a.id === "tmux")!.theme, undefined);
  await h.done();
});

test("the --json dry runs list one entry per file, for hashstack's previews", async () => {
  const h = await home(["bat", "tmux"]);
  const before = await snapshot(h.dir);
  assert.match((await h.run("apply", "nord", "--app", "bat", "--json")).stderr, /--json needs --dry-run or --yes/);
  const dry = JSON.parse((await h.run("apply", "nord", "--app", "bat", "--mode", "dark", "--dry-run", "--json")).stdout) as {
    theme: string; mode: string; changes: { app: string; path: string; action: string; summary: string }[]; runs: { app: string; why: string }[]; problems: unknown[];
  };
  assert.equal(dry.theme, "Nord");
  assert.equal(dry.mode, "dark");
  assert.deepEqual(dry.changes.map((c) => [c.app, c.path.slice(h.dir.length), c.action]), [
    ["bat", "/.config/bat/themes/nord-dark.tmTheme", "create"],
    ["bat", "/.config/bat/config", "create"],
  ]);
  for (const c of dry.changes) assert.ok(c.summary.length > 5 && !c.summary.includes("\n"), c.summary);
  assert.deepEqual(dry.runs, [{ app: "bat", why: "read the theme" }]);
  assert.deepEqual(dry.problems, []);
  assert.deepEqual(await snapshot(h.dir), before);

  const applied = JSON.parse((await h.run("apply", "nord", "--app", "bat", "--mode", "dark", "--yes", "--json")).stdout) as { apps: { app: string; ok: boolean }[] };
  assert.deepEqual(applied.apps.map((a) => [a.app, a.ok]), [["bat", true]]);

  const undoDry = JSON.parse((await h.run("undo", "--app", "bat", "--dry-run", "--json")).stdout) as { changes: { app: string; path: string; action: string }[]; runs: unknown[] };
  assert.deepEqual(undoDry.changes.map((c) => [c.app, c.path.slice(h.dir.length), c.action]).sort(), [
    ["bat", "/.config/bat/config", "remove"],
    ["bat", "/.config/bat/themes/nord-dark.tmTheme", "remove"],
  ]);
  assert.match(await h.read(".config/bat/config"), /nord-dark/, "a dry undo changes nothing");
  assert.equal((await h.run("undo", "--app", "bat", "--yes")).code, 0);
  assert.deepEqual(await snapshot(h.dir), before);
  await h.done();
});

test("a code applies the theme it stands for", async () => {
  const h = await home(["bat"]);
  const asked: string[] = [];
  const theme = { ...presets.find((p) => p.id === "nord")!, id: "shared", name: "Shared one" };
  const server = createServer((request, response) => {
    asked.push(request.url ?? "");
    const found = request.url === "/api/codes/SHJLK";
    const missing = request.url?.startsWith("/api/codes/") && !found;
    response.writeHead(missing ? 404 : 200, { "Content-Type": "application/json" });
    response.end(JSON.stringify(found ? { code: "SHJLK", theme } : { themes: [] }));
  }).listen(0, "127.0.0.1");
  await new Promise((ready) => server.once("listening", ready));
  const apply = (code: string) =>
    exec(
      process.execPath,
      [cli, "apply", code, "--app", "bat", "--dry-run", "--server", `http://127.0.0.1:${(server.address() as AddressInfo).port}`],
      { env: h.env },
    );
  try {
    assert.match((await apply("shj-lk")).stdout, /Shared one/);
    assert.deepEqual(asked, ["/api/codes/SHJLK"]);
    await assert.rejects(apply("BBBBB"), /There's no theme called "BBBBB"/);
  } finally {
    server.close();
    await h.done();
  }
});
