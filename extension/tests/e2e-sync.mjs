// Signed-in sync between the Companion and a real ThemeSpace dev server.
// Usage: npm run build:dev && node tests/e2e-sync.mjs http://localhost:5391
import { chromium } from "playwright-core";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const base = process.argv[2] ?? "http://localhost:5173";
const extension = join(root, "dist/chrome");
const context = await chromium.launchPersistentContext(await mkdtemp(join(tmpdir(), "ts-sync-")), {
  executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium-browser",
  headless: true,
  viewport: { width: 1200, height: 900 },
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});
const ok = (text) => console.log("✔", text);
try {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  const popup = await context.newPage();
  await popup.goto(new URL("popup.html", worker.url()).href);
  const call = (message) =>
    popup.evaluate(async (m) => {
      const r = await chrome.runtime.sendMessage(m);
      if (!r.ok) throw new Error(r.error);
      return r.value;
    }, message);
  await call({ type: "set-server", server: base });
  const site = await context.newPage();
  await site.goto(base, { waitUntil: "load", timeout: 120_000 });
  await assert.rejects(call({ type: "sync" }), /Sign in/);
  ok("signed out, nothing syncs");
  const auth = (path, body) =>
    site.evaluate(
      async ([p, b]) => {
        const r = await fetch("/api/auth/" + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
        return [r.status, await r.text()];
      },
      [path, body],
    );
  const account = (n) => ({ name: `Sync ${n}`, email: `sync-${n}-${Date.now()}@example.invalid`, password: "correct-horse-battery" });
  const first = account("one");
  let [status, text] = await auth("sign-up/email", first);
  assert.equal(status, 200, text);
  const lib = () => call({ type: "library" });
  const remote = () => site.evaluate(async () => (await fetch("/api/library")).json());
  const api = (kind, item, revision) =>
    site.evaluate(
      async ([k, i, r]) => {
        const s = await fetch(`/api/library/${k}/${i.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ item: i, revision: r }) });
        return [s.status, await s.json()];
      },
      [kind, item, revision],
    );
  assert.equal((await lib()).user.displayName, "Sync one");
  ok("the extension sees the signed-in account");

  const start = (await lib()).community.find((e) => e.id === "preset-nord").theme;
  const theme = { ...start, id: "my-nord", name: "My Nord" };
  const pack = { schemaVersion: 1, kind: "fonts", id: "my-fonts", name: "My fonts", author: "Me", description: "", fonts: { body: "Rubik" } };
  await call({ type: "save-picked", theme: { ...start, id: "site-private-example", name: "private.example" } });
  await call({ type: "save-custom", kind: "theme", item: theme });
  await call({ type: "save-custom", kind: "fonts", item: pack });
  assert.equal((await remote()).items.length, 0, "auto sync is off by default");
  await call({ type: "sync" });
  let items = (await remote()).items;
  assert.deepEqual(items.map((i) => i.id).sort(), ["my-fonts", "my-nord"], "only custom presets upload; scans stay");
  assert.equal((await lib()).sync.waiting, 0);
  ok("Sync now uploads custom themes and packs, and nothing else");

  await site.goto(base + "/fonts", { waitUntil: "load" });
  await site.getByText("My fonts", { exact: true }).waitFor({ timeout: 30_000 });
  await site.goto(base + "/explore", { waitUntil: "load" });
  await site.getByRole("region", { name: "Your presets" }).getByText("My Nord").waitFor({ timeout: 30_000 });
  ok("they appear on the site");

  const of = async (id) => (await remote()).items.find((i) => i.id === id);
  let row = await of("my-nord");
  [status] = await api("theme", { ...row.item, name: "Renamed on site" }, row.revision);
  assert.equal(status, 200);
  await call({ type: "sync" });
  assert.equal((await lib()).picked.find((t) => t.id === "my-nord").name, "Renamed on site");
  ok("site edits come down");

  await call({ type: "set-auto-sync", on: true });
  const mine = (await lib()).picked.find((t) => t.id === "my-nord");
  await call({ type: "save-custom", kind: "theme", item: { ...mine, name: "Auto" } });
  for (let i = 0; i < 40 && (await of("my-nord")).item.name !== "Auto"; i++) await site.waitForTimeout(250);
  assert.equal((await of("my-nord")).item.name, "Auto");
  ok("auto sync uploads by itself, with no ThemeSpace action");

  await call({ type: "set-auto-sync", on: false });
  row = await of("my-nord");
  await api("theme", { ...row.item, name: "Site side" }, row.revision);
  await call({ type: "save-custom", kind: "theme", item: { ...mine, name: "My side" } });
  await call({ type: "sync" });
  let local = await lib();
  assert.deepEqual(local.sync.conflicts, [{ key: "theme:my-nord", name: "My side" }]);
  assert.equal((await of("my-nord")).item.name, "Site side", "neither side is overwritten");
  await call({ type: "sync", resolution: { key: "theme:my-nord", keep: "mine" } });
  assert.equal((await of("my-nord")).item.name, "My side");
  row = await of("my-nord");
  await api("theme", { ...row.item, name: "Site again" }, row.revision);
  await call({ type: "save-custom", kind: "theme", item: { ...mine, name: "Mine again" } });
  await call({ type: "sync" });
  await call({ type: "sync", resolution: { key: "theme:my-nord", keep: "theirs" } });
  local = await lib();
  assert.equal(local.picked.find((t) => t.id === "my-nord").name, "Site again");
  assert.deepEqual(local.sync.conflicts, []);
  ok("conflicts keep both sides until you choose");

  await call({ type: "delete-pack", id: "my-fonts" });
  await call({ type: "sync" });
  assert.equal(await of("my-fonts"), undefined);
  assert.equal((await lib()).packs.length, 0);
  ok("deletions sync");

  await auth("sign-out", {});
  [status, text] = await auth("sign-up/email", account("two"));
  assert.equal(status, 200, text);
  await call({ type: "sync" });
  assert.deepEqual((await remote()).items, [], "nothing of the first account is uploaded to the second");
  local = await lib();
  assert.ok(!local.picked.some((t) => t.id === "my-nord"), "synced presets leave with their account");
  assert.ok(local.picked.some((t) => t.id === "site-private-example"), "device-only presets stay");
  await auth("sign-out", {});
  [status] = await auth("sign-in/email", first);
  assert.equal(status, 200);
  await call({ type: "sync" });
  assert.equal((await lib()).picked.find((t) => t.id === "my-nord").name, "Site again");
  ok("accounts stay separate, and signing back in restores");

  // The site's own pack editor and Studio.
  await site.goto(base + "/fonts", { waitUntil: "load" });
  await site.waitForTimeout(3000);
  await site.getByRole("button", { name: "New pack" }).click();
  await site.getByLabel("Pack name").fill("Site made");
  await site.getByRole("button", { name: "Headings font", exact: true }).click();
  await site.getByRole("combobox", { name: /Search fonts/ }).fill("Space Grotesk");
  await site.getByRole("option", { name: "Space Grotesk", exact: true }).click();
  await site.getByRole("button", { name: "Save pack" }).click();
  await site.getByRole("button", { name: "Try Site made" }).first().waitFor();
  await site.getByRole("button", { name: "Publish", exact: true }).click();
  await site.getByRole("heading", { name: "Community" }).waitFor();
  await site.getByRole("button", { name: "Use on this site" }).click();
  assert.match(await site.evaluate(() => getComputedStyle(document.querySelector("h1")).fontFamily), /Space Grotesk/);
  await site.getByRole("button", { name: /^Attach to/ }).click();
  await site.screenshot({ path: process.env.SHOT ?? join(tmpdir(), "fonts-page.png"), fullPage: true });
  await call({ type: "sync" });
  assert.equal((await lib()).packs[0].name, "Site made");
  ok("packs made on the site publish, apply, attach, and reach the extension");
} finally {
  await context.close();
}
