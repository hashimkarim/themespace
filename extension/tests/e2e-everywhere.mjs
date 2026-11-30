// Day & night and every-site theming in a real Chromium. The copy under test is
// granted every site up front, because headless browsers can't answer the prompt.
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const copy = join(await mkdtemp(join(tmpdir(), "ts-ext-")), "chrome");
await cp(join(root, "dist/chrome"), copy, { recursive: true });
const file = join(copy, "manifest.json");
const manifest = JSON.parse(await readFile(file, "utf8"));
manifest.host_permissions = ["https://*/*", "http://*/*"];
await writeFile(file, JSON.stringify(manifest));

const html = (body = "") => `<!doctype html><title>Site</title><style>
body{margin:0;background:#fff;color:#1f2328;font:16px sans-serif;transition:background .4s}
</style><h1>A plain site</h1><p>Enough words here to be the body copy of a page.</p>
<div style="background:#f6f8fa;border:1px solid #d1d9e0;padding:20px">Card <button style="background:#1f6feb;color:#fff;border:0">Go</button></div>${body}`;
const server = createServer((req, res) => {
  res.writeHead(200, { "content-type": req.url.startsWith("/api") ? "application/json" : "text/html" });
  if (req.url.startsWith("/api")) return res.end(JSON.stringify({ user: null, themes: [], packs: [] }));
  // Holds the page open after its first bytes, as a slow site does.
  if (req.url === "/slow") {
    res.write(html());
    return void setTimeout(() => res.end("<p>late</p>"), 1500);
  }
  res.end(html());
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const { port } = server.address();
const at = (host, path = "/") => `http://${host}:${port}${path}`;
const context = await chromium.launchPersistentContext(await mkdtemp(join(tmpdir(), "ts-profile-")), {
  executablePath: process.argv[2] ?? "/usr/bin/chromium-browser",
  headless: true,
  colorScheme: "light",
  args: [
    `--disable-extensions-except=${copy}`,
    `--load-extension=${copy}`,
    "--host-resolver-rules=MAP *.test 127.0.0.1",
  ],
});
let failures = 0;
const check = async (name, fn) => {
  try {
    await fn();
    console.log("✔", name);
  } catch (error) {
    failures++;
    console.log("✖", name, "\n ", error.message);
  }
};
const bg = (page) => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor + "|" + getComputedStyle(document.body).backgroundColor);
const shows = (page, rgb, yes = true) =>
  page.waitForFunction(
    ([rgb, yes]) =>
      [document.documentElement, document.body].some((e) => getComputedStyle(e).backgroundColor === rgb) === yes,
    [rgb, yes],
    { timeout: 8000 },
  ).catch(async () => { throw new Error(`expected ${yes ? "" : "not "}${rgb}, got ${await bg(page)}`); });
try {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  const id = new URL(worker.url()).host;
  const ui = await context.newPage();
  await ui.setViewportSize({ width: 360, height: 600 });
  await ui.goto(`chrome-extension://${id}/popup.html`);
  const call = (m) => ui.evaluate(async (m) => {
    const r = await chrome.runtime.sendMessage(m);
    if (!r.ok) throw new Error(r.error);
    return r.value;
  }, m);
  await call({ type: "set-server", server: at("studio.test") });
  const { community } = await call({ type: "library", quick: true });
  const find = (n) => { const r = community.find((c) => c.id === `preset-${n}`); return { ref: { kind: "public", id: r.id }, theme: r.theme }; };
  const rgb = (hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;
  const nord = find("nord"), dracula = find("dracula"), paper = find("papertrail");
  const nordDark = rgb(nord.theme.modes.dark.background);
  const draculaDark = rgb(dracula.theme.modes.dark.background);
  const paperLight = rgb(paper.theme.modes.light.background);
  const open = async (host, path) => { const p = await context.newPage(); await p.goto(at(host, path)); return p; };
  const tabOf = (page) => ui.evaluate(async (url) => (await chrome.tabs.query({})).find((t) => t.url === url).id, page.url());

  const a = await open("a.test");
  const b = await open("b.test");
  await b.bringToFront();
  await check("switched on, every site shows it: open pages, new ones, and tabs when opened", async () => {
    await call({ type: "set-everywhere", everywhere: { ...nord, appearance: "dark" } });
    await shows(b, nordDark);
    await a.bringToFront();
    await shows(a, nordDark);
    const c = await open("c.test");
    await shows(c, nordDark);
    await c.close();
  });
  await check("ThemeSpace itself is never themed", async () => {
    const s = await open("studio.test");
    await s.waitForTimeout(800);
    assert.ok(!(await bg(s)).includes(nordDark), await bg(s));
    await s.close();
  });
  await check("a pin wins over every site, and unpinning falls back to it", async () => {
    await call({ type: "assign", origin: at("a.test").slice(0, -1), assignment: { ...dracula, appearance: "dark" } });
    await a.reload();
    await shows(a, draculaDark);
    await call({ type: "assign", origin: at("a.test").slice(0, -1), assignment: null });
    await a.reload();
    await shows(a, nordDark);
  });
  await check("a site can be left alone, at once and on later visits", async () => {
    const origin = at("b.test").slice(0, -1);
    await call({ type: "except", origin, on: true });
    await shows(b, nordDark, false);
    await b.reload();
    await b.waitForTimeout(800);
    assert.equal(await bg(b), "rgba(0, 0, 0, 0)|rgb(255, 255, 255)");
    await call({ type: "except", origin, on: false });
    await shows(b, nordDark);
  });
  await check("a person's own switch-off outlasts looking at another tab", async () => {
    await call({ type: "revert", tabId: await tabOf(b) });
    await shows(b, nordDark, false);
    await a.bringToFront();
    await b.bringToFront();
    await b.waitForTimeout(500);
    assert.ok(!(await bg(b)).includes(nordDark));
    await b.reload();
    await shows(b, nordDark);
  });
  await check("a page starts in the theme's colors, and is still read as its own", async () => {
    const p = await context.newPage();
    await p.goto(at("slow.test", "/slow"), { waitUntil: "commit" });
    // Well before the page has finished arriving, so before the engine runs.
    await p.waitForFunction((rgb) => document.body && getComputedStyle(document.body).backgroundColor !== "rgb(255, 255, 255)" && !document.body.textContent.includes("late"), nordDark, { timeout: 1400 });
    await p.waitForLoadState("load");
    await shows(p, nordDark);
    const picked = await call({ type: "scan", tabId: await tabOf(p) });
    assert.equal(picked.modes.light?.background, "#ffffff");
    await call({ type: "revert", tabId: await tabOf(p) });
    await p.waitForFunction(() => getComputedStyle(document.body).backgroundColor === "rgb(255, 255, 255)");
    await p.close();
  });
  const pair = { day: paper, night: dracula, when: { by: "system" } };
  await check("day & night follows the system, live and on load", async () => {
    await call({ type: "set-day-night", dayNight: pair });
    await call({ type: "set-everywhere", everywhere: { ref: { kind: "daynight" }, theme: paper.theme, appearance: "auto" } });
    await shows(b, paperLight);
    await b.emulateMedia({ colorScheme: "dark" });
    await shows(b, draculaDark);
    await b.reload();
    await shows(b, draculaDark);
    await b.emulateMedia({ colorScheme: "light" });
    await shows(b, paperLight);
  });
  await check("day & night follows the clock, and an alarm is set for the turn", async () => {
    const now = new Date();
    const t = (d) => { const x = new Date(now.getTime() + d * 3600e3); return `${String(x.getHours()).padStart(2, "0")}:${String(x.getMinutes()).padStart(2, "0")}`; };
    await call({ type: "set-day-night", dayNight: { ...pair, when: { by: "hours", day: t(5), night: t(-5) } } });
    await shows(b, draculaDark);
    const [alarm] = await ui.evaluate(() => chrome.alarms.getAll());
    assert.ok(alarm && Math.abs(alarm.scheduledTime - now.getTime() - 5 * 3600e3) < 90_000, JSON.stringify(alarm));
    await call({ type: "set-day-night", dayNight: { ...pair, when: { by: "hours", day: t(-5), night: t(5) } } });
    await shows(b, paperLight);
    await call({ type: "set-day-night", dayNight: pair });
    assert.equal((await ui.evaluate(() => chrome.alarms.getAll())).length, 0);
  });
  await check("editing one half's theme moves pages showing the pair", async () => {
    const own = { ...structuredClone(paper.theme), id: "mine", name: "Mine" };
    await call({ type: "save-custom", kind: "theme", item: own });
    await call({ type: "set-day-night", dayNight: { ...pair, day: { ref: { kind: "picked", id: "mine" }, theme: own } } });
    await shows(b, paperLight);
    own.modes.light.background = "#fff0f5";
    await call({ type: "save-custom", kind: "theme", item: own });
    await shows(b, rgb("#fff0f5"));
  });
  await check("the popup sets up day & night, shows it, and turns every site off", async () => {
    const p = await context.newPage();
    await p.setViewportSize({ width: 360, height: 600 });
    const tab = await tabOf(b);
    await p.goto(`chrome-extension://${id}/popup.html?tab=${tab}`);
    await p.getByRole("button", { name: "Change day and night" }).click();
    await p.locator("#dn-day").selectOption("public:preset-nord");
    await p.locator("#dn-night").selectOption("public:preset-dracula");
    await p.getByRole("button", { name: "By the clock" }).click();
    await p.locator("#dn-from").waitFor();
    if (process.env.SHOTS) await p.screenshot({ path: join(process.env.SHOTS, "daynight.png") });
    await p.getByRole("button", { name: "With the system" }).click();
    await p.getByRole("button", { name: "Use here" }).click();
    await shows(b, rgb(nord.theme.modes.light.background));
    await p.getByText("Nord by day, Dracula by night").waitFor();
    if (process.env.SHOTS) await p.screenshot({ path: join(process.env.SHOTS, "themes.png") });
    await p.getByLabel("Leave this site alone").waitFor();
    await p.getByRole("tab", { name: "Sites" }).click();
    await p.getByText("Day & night shows everywhere").waitFor();
    if (process.env.SHOTS) await p.screenshot({ path: join(process.env.SHOTS, "sites.png") });
    await call({ type: "revert", tabId: tab });
    await p.getByRole("switch", { name: "Theme every site" }).uncheck();
    await p.getByText(/Off\. Sites show/).waitFor();
    await b.reload();
    await b.waitForTimeout(600);
    assert.equal(await bg(b), "rgba(0, 0, 0, 0)|rgb(255, 255, 255)");
    await p.close();
  });
} finally {
  await context.close();
  server.close();
}
process.exit(failures ? 1 : 0);
