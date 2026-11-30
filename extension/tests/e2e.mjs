// End-to-end check in a real Chromium with the built extension loaded.
// Usage: npm run build && node tests/e2e.mjs [path-to-chromium]
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const executablePath = process.argv[2] ?? "/usr/bin/chromium-browser";
const shots = process.env.SHOTS ?? (await mkdtemp(join(tmpdir(), "ts-e2e-")));
await mkdir(shots, { recursive: true });

const lightSite = `<!doctype html><html><head><title>Example News</title><style>
body{margin:0;background:#fff;color:#1f2328;font:16px system-ui}
header{background:#f6f8fa;border-bottom:1px solid #d1d9e0;padding:16px 24px}
main{padding:24px;max-width:720px}
.card{background:#f6f8fa;border:1px solid #d1d9e0;border-radius:6px;padding:16px;margin:16px 0}
.muted{color:#59636e}
a{color:#0969da}
button{background:#1f6feb;color:#fff;border:0;border-radius:6px;padding:8px 14px}
input{background:#fbfcfd;border:1px solid #d1d9e0;padding:6px}
body,a,button,.card,header{transition:color .4s,background-color .4s,border-color .4s}
.alert{background:#d1242f;color:#fff;padding:6px 10px;border-radius:6px}
footer{background:#24292f;color:#fff;padding:6px 24px;font-size:13px}
</style></head><body>
<header><strong>Example News</strong> <a href="#">Home</a> <a href="#">World</a></header>
<main><h1>Scanning a website into a theme</h1>
<p>Body text explains things at length so the scan has plenty of text to weigh, and it keeps going for a while longer.</p>
<p class="muted">Muted supporting text with a date and byline that is long enough to count.</p>
<div class="card"><p>A card with <a href="#">a link inside it</a> and more body copy for weighting purposes.</p>
<button>Subscribe</button> <input placeholder="Email"></div>
<p class="alert" id="alert">Breaking: an alert banner with white text</p>
<div id="later"></div></main><footer id="footer">Footer text on a dark band</footer></body></html>`;

const tokenPage = (
  title,
  css,
  extra = "",
) => `<!doctype html><html><head><title>${title}</title><style>
${css}
main{padding:24px;font:16px system-ui}
.card{padding:16px;margin:16px 0;border-radius:8px}
</style></head><body><main><h1>${title}</h1>
<p>Body copy long enough to carry weight in the scan, and then a bit more so text is the heaviest color here.</p>
<div class="card"><p>Card content with more words to weigh.</p><button>Primary action</button> <a href="#">A hardcoded link</a></div>
${extra}</main></body></html>`;
const pages = {
  "/fonts": `<!doctype html><html><head><title>Fonts</title><style>
body{margin:24px;font:16px Georgia,serif,"Apple Color Emoji","Segoe UI Symbol"}span{display:inline-block}.material-icons{font-family:"Material Icons",monospace}
</style></head><body><h1><span id="h">Heading sample text</span></h1><p><span id="b">Body sample text mmmiii</span></p>
<button><span id="u">Button sample text</span></button><pre><span id="c">const code = 'mmmiii';</span></pre>
<i class="material-icons" id="icon">home</i><div id="host"></div><div id="more"></div></body></html>`,
  "/tokens-hsl": tokenPage(
    "Bare HSL tokens",
    `:root{--background:0 0% 100%;--foreground:222 47% 11%;--secondary:210 40% 96%;--primary:221 83% 53%;--primary-foreground:0 0% 100%;--border:214 32% 91%;--muted-foreground:215 16% 47%}
body{margin:0;background:hsl(var(--background));color:hsl(var(--foreground))}
.card{background:hsl(var(--secondary));border:1px solid hsl(var(--border))}
button{background:hsl(var(--primary));color:hsl(var(--primary-foreground));border:0;padding:8px 12px;border-radius:6px}
a{color:#7c3aed}`,
  ),
  "/tokens-oklch": tokenPage(
    "Oklch tokens",
    `:root{--background:oklch(1 0 0);--foreground:oklch(0.21 0.03 265);--secondary:oklch(0.97 0.01 265);--primary:oklch(0.55 0.22 265);--primary-foreground:oklch(0.99 0 0);--border:oklch(0.92 0.01 265)}
body{margin:0;background:var(--background);color:var(--foreground)}
.card{background:var(--secondary);border:1px solid var(--border)}
button{background:var(--primary);color:var(--primary-foreground);border:0;padding:8px 12px;border-radius:6px}
a{color:#7c3aed}`,
  ),
  "/tokens-partial": tokenPage(
    "Starter tokens",
    `:root{--background:#ffffff;--foreground:#171717}
body{margin:0;background:var(--background);color:var(--foreground)}
.card{background:#f5f5f5;border:1px solid #e5e5e5}
button{background:#0070f3;color:#fff;border:0;padding:8px 12px;border-radius:6px}
a{color:#0070f3}`,
  ),
};

const multiThemeSite = `<!doctype html><html data-theme="light"><head><title>Dual Theme App</title><style>
:root,:root[data-theme="light"]{--background:#ffffff;--foreground:#171717;--secondary:#f5f5f5;--primary:#0070f3;--primary-foreground:#ffffff;--border:#e5e5e5}
:root[data-theme="dark"]{--background:#0b1020;--foreground:#f1f5f9;--secondary:#162032;--primary:#38bdf8;--primary-foreground:#0b1020;--border:#2b3850}
body{margin:0;background:var(--background);color:var(--foreground);font:16px system-ui}
main{padding:24px;max-width:720px}
.card{background:var(--secondary);border:1px solid var(--border);border-radius:8px;padding:16px;margin:16px 0}
button{background:var(--primary);color:var(--primary-foreground);border:0;padding:8px 12px;border-radius:6px;cursor:pointer}
</style></head><body><main><h1>Dual Theme App</h1>
<p>Body copy long enough to carry weight in the scan, and then a bit more so text is the heaviest color here.</p>
<div class="card"><p>Card content with more words to weigh.</p>
<button id="site-toggle" type="button">Toggle theme</button></div>
</main><script>
document.getElementById("site-toggle").addEventListener("click", () => {
  const cur = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = cur === "dark" ? "light" : "dark";
});
</script></body></html>`;

const studio = `<!doctype html><html><head><title>ThemeSpace (fake)</title></head><body>
<p id="log">waiting</p><script>
window.received = [];
addEventListener("message", (e) => {
  if (e.source !== window || e.data?.source !== "themespace-companion") return;
  window.received.push(e.data);
  if (e.data.type === "hello" && window.draft) postMessage({source:"themespace-app",type:"draft",theme:window.draft}, location.origin);
  document.getElementById("log").textContent = JSON.stringify(window.received.map(m=>m.type));
});
postMessage({source:"themespace-app",type:"ready"}, location.origin);
</script></body></html>`;

const server = createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname.startsWith("/api/themes")) {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ themes: [] }));
  }
  if (url.pathname.startsWith("/api/session")) {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ user: null }));
  }
  if (url.pathname.startsWith("/api/draft")) {
    res.writeHead(401, { "content-type": "application/json" });
    return res.end("{}");
  }
  if (url.pathname === "/fonts") {
    // No font source is allowed: fonts must not depend on the page's network or CSP.
    res.writeHead(200, {
      "content-type": "text/html",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
    });
    return res.end(pages["/fonts"]);
  }
  res.writeHead(200, { "content-type": "text/html" });
  res.end(
    pages[url.pathname] ??
      (url.pathname === "/site"
        ? lightSite
        : url.pathname === "/multi-theme"
          ? multiThemeSite
          : studio),
  );
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const site = `http://127.0.0.1:${port}/site`;
const studioUrl = `http://localhost:${port}`;

const extension = join(root, "dist/chrome");
const context = await chromium.launchPersistentContext(
  await mkdtemp(join(tmpdir(), "ts-profile-")),
  {
    executablePath,
    headless: true,
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
    ],
    viewport: { width: 900, height: 700 },
  },
);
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
try {
  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent("serviceworker"));
  const id = new URL(worker.url()).host;
  const page = await context.newPage();
  await page.goto(site);
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${id}/popup.html`);
  const tabId = await popup.evaluate(
    async (url) => (await chrome.tabs.query({ url })).at(0).id,
    site,
  );
  const call = (message) =>
    popup.evaluate(async (m) => {
      const r = await chrome.runtime.sendMessage(m);
      if (!r.ok) throw new Error(r.error);
      return r.value;
    }, message);
  await call({ type: "set-server", server: studioUrl });

  const original = await page.screenshot({
    path: join(shots, "1-original.png"),
  });
  let picked;
  await check("scan picks up the site's own colors", async () => {
    picked = await call({ type: "scan", tabId });
    const p = picked.modes[picked.defaultAppearance];
    assert.equal(picked.defaultAppearance, "light");
    assert.equal(p.background, "#ffffff");
    assert.equal(p.foreground, "#1f2328");
    assert.equal(p.surface, "#f6f8fa");
    assert.equal(p.accent, "#0969da");
    assert.equal(p.overrides.accentFill, "#1f6feb");
    assert.equal(p.overrides.border, "#d1d9e0");
  });
  await check(
    "applying the site's own theme leaves it pixel-identical",
    async () => {
      await call({
        type: "preview",
        tabId,
        entry: { ref: { kind: "picked", id: picked.id }, theme: picked },
        appearance: "auto",
      });
      const same = await page.screenshot({
        path: join(shots, "2-identity.png"),
      });
      assert.ok(same.equals(original), "screenshots differ");
    },
  );
  const dark = structuredClone(picked);
  dark.id = "night";
  dark.name = "Night";
  dark.defaultAppearance = "dark";
  dark.modes.dark = {
    background: "#10131a",
    surface: "#1a1f2b",
    foreground: "#e8ebf2",
    accent: "#9ab4ff",
    muted: "#9aa3b5",
    success: "#63ce9b",
    warning: "#e6bd71",
    error: "#ed8a96",
    overrides: {
      accentFill: "#c9f438",
      accentForeground: "#101320",
      border: "#2c3343",
    },
  };
  await check("another theme recolors the page onto its roles", async () => {
    await call({
      type: "preview",
      tabId,
      entry: { ref: { kind: "picked", id: "night" }, theme: dark },
      appearance: "dark",
    });
    await page.screenshot({ path: join(shots, "3-night.png") });
    const colors = await page.evaluate(() => ({
      page: getComputedStyle(document.documentElement).backgroundColor,
      text: getComputedStyle(document.querySelector("h1")).color,
      button: getComputedStyle(document.querySelector("button"))
        .backgroundColor,
      link: getComputedStyle(document.querySelector("a")).color,
    }));
    assert.equal(colors.page, "rgb(16, 19, 26)");
    assert.equal(colors.text, "rgb(232, 235, 242)");
    assert.equal(colors.button, "rgb(201, 244, 56)");
    assert.equal(colors.link, "rgb(154, 180, 255)");
  });
  await check(
    "alerts keep their hue and every text stays readable",
    async () => {
      await call({
        type: "preview",
        tabId,
        entry: { ref: { kind: "picked", id: "night" }, theme: dark },
        appearance: "dark",
      });
      await page.waitForTimeout(100);
      const read = await page.evaluate(() => {
        const rgb = (v) => v.match(/\d+/g).slice(0, 3).map(Number);
        const lum = (c) => {
          const [r, g, b] = c.map((x) => {
            x /= 255;
            return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const ratio = (a, b) => {
          const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
          return (x + 0.05) / (y + 0.05);
        };
        const pair = (sel) => {
          const s = getComputedStyle(document.querySelector(sel));
          return {
            bg: rgb(s.backgroundColor),
            fg: rgb(s.color),
            ratio: ratio(rgb(s.backgroundColor), rgb(s.color)),
          };
        };
        return { alert: pair("#alert"), footer: pair("#footer") };
      });
      const [r, g, b] = read.alert.bg;
      assert.ok(r > g + 60 && r > b + 60, `alert stays red: ${read.alert.bg}`);
      assert.ok(
        read.alert.ratio >= 4.5,
        `alert text contrast ${read.alert.ratio.toFixed(2)}`,
      );
      assert.ok(
        read.footer.ratio >= 4.5,
        `footer text contrast ${read.footer.ratio.toFixed(2)}`,
      );
      await page.screenshot({ path: join(shots, "3b-night-alerts.png") });
    },
  );
  await check(
    "switching themes and scanning while themed use the site's own colors",
    async () => {
      const rose = structuredClone(dark);
      rose.id = "rose";
      rose.name = "Rose";
      rose.modes.dark = {
        ...dark.modes.dark,
        background: "#1d1015",
        surface: "#2a1820",
        overrides: { ...dark.modes.dark.overrides, accentFill: "#ff7ab6" },
      };
      await call({
        type: "preview",
        tabId,
        entry: { ref: { kind: "picked", id: "rose" }, theme: rose },
        appearance: "dark",
      });
      const colors = await page.evaluate(() => ({
        page: getComputedStyle(document.documentElement).backgroundColor,
        button: getComputedStyle(document.querySelector("button"))
          .backgroundColor,
        text: getComputedStyle(document.querySelector("h1")).color,
      }));
      assert.equal(colors.page, "rgb(29, 16, 21)");
      assert.equal(colors.button, "rgb(255, 122, 182)");
      assert.equal(
        colors.text,
        "rgb(232, 235, 242)",
        "text isn't remapped twice",
      );
      const again = await call({ type: "scan", tabId });
      assert.deepEqual(
        again.modes.light,
        picked.modes.light,
        "a scan while themed matches the original scan",
      );
      const stillThemed = await page.evaluate(
        () => getComputedStyle(document.documentElement).backgroundColor,
      );
      assert.equal(
        stillThemed,
        "rgb(29, 16, 21)",
        "scanning doesn't revert the theme",
      );
    },
  );
  await check("content added later is themed too", async () => {
    await page.evaluate(() => {
      document.getElementById("later").innerHTML =
        '<div class="card"><p>Late card</p></div>';
    });
    await page.waitForTimeout(150);
    const bg = await page.evaluate(
      () =>
        getComputedStyle(document.querySelector("#later .card"))
          .backgroundColor,
    );
    assert.notEqual(bg, "rgb(246, 248, 250)");
  });
  await check("revert restores the page exactly", async () => {
    await page.evaluate(
      () => (document.getElementById("later").innerHTML = ""),
    );
    await call({ type: "revert", tabId });
    const back = await page.screenshot({ path: join(shots, "4-reverted.png") });
    assert.ok(back.equals(original), "screenshots differ after revert");
  });
  await check(
    "the editor's live draft reaches the library and updates previews",
    async () => {
      const studioPage = await context.newPage();
      await studioPage.goto(studioUrl);
      await studioPage.evaluate((theme) => {
        window.postMessage(
          { source: "themespace-app", type: "draft", theme },
          location.origin,
        );
      }, dark);
      await studioPage.waitForTimeout(400);
      const lib = await call({ type: "library" });
      assert.equal(lib.studio?.theme.name, "Night");
      assert.equal(lib.studio.live, true);
      await call({
        type: "preview",
        tabId,
        entry: { ref: { kind: "studio" }, theme: lib.studio.theme },
        appearance: "dark",
      });
      const edited = structuredClone(dark);
      edited.modes.dark.background = "#2a0f1f";
      await studioPage.evaluate((theme) => {
        window.postMessage(
          { source: "themespace-app", type: "draft", theme },
          location.origin,
        );
      }, edited);
      await page.waitForTimeout(700);
      const bg = await page.evaluate(
        () => getComputedStyle(document.documentElement).backgroundColor,
      );
      assert.equal(
        bg,
        "rgb(42, 15, 31)",
        "live edit reached the previewed site",
      );
      await call({ type: "revert", tabId });
      await studioPage.close();
    },
  );
  await check(
    "open in ThemeSpace hands the picked theme to the site",
    async () => {
      const opened = context.waitForEvent("page");
      await call({ type: "publish", theme: picked });
      const tab = await opened;
      await tab.waitForLoadState();
      await tab.waitForFunction(
        () => window.received?.some((m) => m.type === "import"),
        null,
        { timeout: 5000 },
      );
      const imported = await tab.evaluate(
        () => window.received.find((m) => m.type === "import").theme,
      );
      assert.equal(imported.name, picked.name);
      assert.ok(tab.url().includes("companion=import"));
    },
  );
  for (const path of Object.keys(pages).filter((p) => p !== "/fonts")) {
    await check(`token site ${path}: identity, theme, and revert`, async () => {
      const tab = await context.newPage();
      const url = `http://127.0.0.1:${port}${path}`;
      await tab.goto(url);
      await tab.bringToFront();
      const id2 = await popup.evaluate(
        async (u) => (await chrome.tabs.query({ url: u })).at(0).id,
        url,
      );
      const before = await tab.screenshot();
      const own = await call({ type: "scan", tabId: id2 });
      await call({
        type: "preview",
        tabId: id2,
        entry: { ref: { kind: "picked", id: own.id }, theme: own },
        appearance: "auto",
      });
      assert.ok(
        (await tab.screenshot()).equals(before),
        "own theme is pixel-identical",
      );
      const status = await call({
        type: "preview",
        tabId: id2,
        entry: { ref: { kind: "picked", id: "night" }, theme: dark },
        appearance: "dark",
      });
      assert.equal(status.tier, "tokens");
      await tab.waitForTimeout(100);
      const c = await tab.evaluate(() => ({
        body: getComputedStyle(document.body).backgroundColor,
        button: getComputedStyle(document.querySelector("button"))
          .backgroundColor,
        link: getComputedStyle(document.querySelector("a")).color,
        text: getComputedStyle(document.querySelector("h1")).color,
      }));
      await tab.screenshot({
        path: join(shots, `7${path.replace(/\//g, "-")}.png`),
      });
      assert.equal(
        c.body,
        "rgb(16, 19, 26)",
        "page token rewritten in a valid format",
      );
      assert.equal(c.text, "rgb(232, 235, 242)");
      assert.notEqual(c.button, "rgb(0, 112, 243)", "buttons are themed");
      assert.notEqual(
        c.link,
        "rgb(124, 58, 237)",
        "hardcoded links are themed too",
      );
      await call({ type: "revert", tabId: id2 });
      assert.ok(
        (await tab.screenshot()).equals(before),
        "revert is pixel-identical",
      );
      await tab.close();
    });
  }
  await check(
    "multi-theme site injects both modes and syncs website ⇄ extension toggles",
    async () => {
      const dual = structuredClone(dark);
      dual.id = "dual-demo";
      dual.name = "Dual Demo";
      dual.modes.light = {
        background: "#fdf6e3",
        surface: "#eee8d5",
        foreground: "#073642",
        accent: "#268bd2",
        muted: "#586e75",
        success: "#859900",
        warning: "#b58900",
        error: "#dc322f",
        overrides: {
          accentFill: "#cb4b16",
          accentForeground: "#fdf6e3",
          border: "#d3cbb8",
        },
      };
      const tab = await context.newPage();
      const url = `http://127.0.0.1:${port}/multi-theme`;
      await tab.goto(url);
      await tab.bringToFront();
      const tab2Id = await popup.evaluate(
        async (u) => (await chrome.tabs.query({ url: u })).at(0).id,
        url,
      );
      const before = await tab.screenshot();

      // Identity round-trip on multi-theme site.
      const own = await call({ type: "scan", tabId: tab2Id });
      await call({
        type: "preview",
        tabId: tab2Id,
        entry: { ref: { kind: "picked", id: own.id }, theme: own },
        appearance: "auto",
      });
      assert.ok(
        (await tab.screenshot()).equals(before),
        "own theme on multi-theme site is pixel-identical",
      );

      // Apply dual-mode theme in auto mode: follows site's current light mode.
      await call({
        type: "preview",
        tabId: tab2Id,
        entry: { ref: { kind: "picked", id: "dual-demo" }, theme: dual },
        appearance: "auto",
      });
      assert.equal(
        await tab.evaluate(() => getComputedStyle(document.body).backgroundColor),
        "rgb(253, 246, 227)",
        "auto follows the site's current light mode",
      );

      // Open popup bound to this tab to test live bidirectional sync.
      const ui = await context.newPage();
      await ui.setViewportSize({ width: 360, height: 600 });
      await ui.goto(`chrome-extension://${id}/popup.html?tab=${tab2Id}`);
      await ui.getByText("Dual Demo").first().waitFor();

      // 1) Website → Extension: clicking the site's own toggle switches to ThemeSpace Dark & updates popup.
      await tab.locator("#site-toggle").click();
      await tab.waitForFunction(
        () =>
          getComputedStyle(document.body).backgroundColor === "rgb(16, 19, 26)",
        null,
        { timeout: 3000 },
      );
      await ui.waitForFunction(
        () =>
          document
            .querySelector('[data-appearance="dark"]')
            ?.getAttribute("aria-pressed") === "true",
        null,
        { timeout: 3000 },
      );

      // 2) Extension → Website: clicking Light in popup switches both ThemeSpace palette & site's data-theme.
      await ui.getByRole("button", { name: "Light", exact: true }).click();
      await tab.waitForFunction(
        () =>
          document.documentElement.dataset.theme === "light" &&
          getComputedStyle(document.body).backgroundColor ===
            "rgb(253, 246, 227)",
        null,
        { timeout: 3000 },
      );

      // 3) Extension → Website (Dark) then Website → Extension (Light).
      await ui.getByRole("button", { name: "Dark", exact: true }).click();
      await tab.waitForFunction(
        () =>
          document.documentElement.dataset.theme === "dark" &&
          getComputedStyle(document.body).backgroundColor === "rgb(16, 19, 26)",
        null,
        { timeout: 3000 },
      );
      await tab.locator("#site-toggle").click();
      await tab.waitForFunction(
        () =>
          document.documentElement.dataset.theme === "light" &&
          getComputedStyle(document.body).backgroundColor ===
            "rgb(253, 246, 227)",
        null,
        { timeout: 3000 },
      );
      await ui.waitForFunction(
        () =>
          document
            .querySelector('[data-appearance="light"]')
            ?.getAttribute("aria-pressed") === "true",
        null,
        { timeout: 3000 },
      );

      // Revert restores original site colors pixel-identically.
      await call({ type: "revert", tabId: tab2Id });
      assert.equal(
        await tab.evaluate(() => document.documentElement.dataset.theme),
        "light",
      );
      assert.ok(
        (await tab.screenshot()).equals(before),
        "revert restores multi-theme site pixel-identically",
      );

      await ui.close();
      await tab.close();
    },
  );
  await check(
    "pinning a theme loads it on every visit, and unpinning stops it",
    async () => {
      const origin = new URL(site).origin;
      await call({
        type: "assign",
        origin,
        assignment: {
          ref: { kind: "picked", id: "night" },
          theme: dark,
          appearance: "dark",
        },
      });
      await page.reload();
      await page.waitForFunction(
        () =>
          getComputedStyle(document.documentElement).backgroundColor ===
          "rgb(16, 19, 26)",
        null,
        { timeout: 5000 },
      );
      const scanned = await call({ type: "scan", tabId });
      assert.deepEqual(
        scanned.modes.light,
        picked.modes.light,
        "scanning a pinned site reads the site",
      );
      assert.equal(
        await page.evaluate(
          () => getComputedStyle(document.documentElement).backgroundColor,
        ),
        "rgb(16, 19, 26)",
        "and leaves the pinned theme on",
      );
      await call({ type: "assign", origin, assignment: null });
      await page.reload();
      await page.waitForTimeout(600);
      assert.ok(
        (await page.screenshot()).equals(original),
        "unpinned site loads with its own colors",
      );
    },
  );
  await check("other localhost pages can't set the studio draft", async () => {
    const other = await context.newPage();
    await other.goto(`http://127.0.0.1:${port}/`);
    await other.evaluate(
      (theme) =>
        window.postMessage(
          {
            source: "themespace-app",
            type: "draft",
            theme: { ...theme, name: "Imposter" },
          },
          location.origin,
        ),
      dark,
    );
    await other.waitForTimeout(500);
    const lib = await call({ type: "library" });
    assert.notEqual(lib.studio?.theme.name, "Imposter");
    await other.close();
  });
  await check("other pages can't drive the bridge", async () => {
    // A cross-origin frame posting app messages is ignored.
    const studioPage = await context.newPage();
    await studioPage.goto(studioUrl);
    await studioPage.evaluate((port) => {
      const f = document.createElement("iframe");
      f.src = `http://127.0.0.1:${port}/site`;
      document.body.append(f);
    }, port);
    await studioPage.waitForTimeout(300);
    await studioPage.frames()[1].evaluate(() => {
      window.parent.postMessage(
        { source: "themespace-app", type: "draft", theme: { name: "evil" } },
        "*",
      );
    });
    await studioPage.waitForTimeout(400);
    const lib = await call({ type: "library" });
    assert.equal(lib.studio.theme.name, "Night");
  });
  await check(
    "the popup drives preview, appearance, pin, scan, save, and open",
    async () => {
      await call({ type: "revert", tabId });
      await call({
        type: "assign",
        origin: new URL(site).origin,
        assignment: null,
      });
      await page.reload();
      await call({ type: "save-picked", theme: dark });
      const ui = await context.newPage();
      await ui.setViewportSize({ width: 360, height: 600 });
      await ui.goto(`chrome-extension://${id}/popup.html?tab=${tabId}`);
      await ui.getByRole("button", { name: "Yours" }).click();
      await ui.getByRole("button", { name: /Night Picked up|Night Picked from/ }).first().click();
      await page.waitForFunction(
        () =>
          getComputedStyle(document.documentElement).backgroundColor ===
          "rgb(16, 19, 26)",
      );
      await ui.getByText("Night", { exact: true }).first().waitFor();
      assert.equal(await ui.locator("#state").textContent(), "Night");
      // Holding Peek temporarily shows original colors and releasing re-applies the theme.
      await ui.locator("#peek").dispatchEvent("pointerdown");
      await page.waitForFunction(
        () =>
          getComputedStyle(document.documentElement).backgroundColor !==
          "rgb(16, 19, 26)",
      );
      await ui.locator("#peek").dispatchEvent("pointerup");
      await page.waitForFunction(
        () =>
          getComputedStyle(document.documentElement).backgroundColor ===
          "rgb(16, 19, 26)",
      );
      // Backup restore merges picked themes and pinned sites cleanly.
      const backupRes = await call({
        type: "import-backup",
        picked: [{ ...dark, id: "restored-backup-theme", name: "Restored Night" }],
        sites: {},
      });
      assert.equal(backupRes.pickedCount, 1);
      const afterBackup = await call({ type: "library" });
      assert.ok(afterBackup.picked.some((t) => t.id === "restored-backup-theme"));
      // Reopening the popup during an unpinned preview restores the active theme and enables pinning.
      await ui.reload();
      assert.equal(await ui.locator("#state").textContent(), "Night");
      assert.equal(await ui.locator("#pin").isDisabled(), false);
      // Night has no light mode of its own here, so Light falls back to its default; Auto/Dark keep it dark.
      await ui.getByRole("button", { name: "Dark", exact: true }).click();
      assert.equal(
        await ui
          .getByRole("button", { name: "Dark", exact: true })
          .getAttribute("aria-pressed"),
        "true",
      );
      await ui.locator("#pin").check();
      await ui.getByText(/loads every time you visit/).waitFor();
      // The Sites tab lists pinned origins and supports filtering and unpinning.
      await ui.getByRole("tab", { name: "Sites" }).click();
      await ui.locator("#list").getByText(new URL(site).host).waitFor();
      await ui.locator("#search").fill("no-such-site-zzz");
      await ui.locator("#list").getByText(/No pinned sites match/).waitFor();
      await ui.locator("#search").fill("");
      await ui.locator("#list").getByText(new URL(site).host).waitFor();
      await page.reload();
      await page.waitForFunction(
        () =>
          getComputedStyle(document.documentElement).backgroundColor ===
          "rgb(16, 19, 26)",
        null,
        { timeout: 5000 },
      );
      await ui.reload();
      await ui.getByRole("tab", { name: "Sites" }).click();
      await ui.getByRole("button", { name: new RegExp(`Unpin ${new URL(site).host}`) }).click();
      await ui.getByText(/Unpinned/).waitFor();
      assert.equal(await ui.locator("#pin").isChecked(), false);
      await ui.locator("#scan").click();
      await ui.locator("#picked-result").waitFor({ state: "visible" });
      assert.equal(await ui.locator("#picked-name").inputValue(), "127.0.0.1");
      await ui.locator("#picked-name").fill("Local Demo");
      await ui.getByRole("button", { name: "Save", exact: true }).click();
      await ui.getByText(/Saved Local Demo/).waitFor();
      // Close any existing studio tab so Open in ThemeSpace opens a fresh tab with ?companion=import.
      for (const p of context.pages())
        if (p.url().startsWith(studioUrl)) await p.close();
      await ui.locator("#scan").click();
      await ui.locator("#picked-name").fill("Local Demo");
      await ui.locator("#publish-picked").click();
      // ThemeSpace opens in a new tab, or reuses one that's already open.
      let tab;
      for (let i = 0; i < 50 && !tab; i++) {
        await ui.waitForTimeout(100);
        tab = context.pages().find((p) => p.url().includes("companion=import"));
      }
      assert.ok(tab, "a ThemeSpace tab opened for the import");
      await tab.waitForFunction(
        (name) =>
          window.received?.some(
            (m) => m.type === "import" && m.theme.name === name,
          ),
        "Local Demo",
        { timeout: 5000 },
      );
      await ui.screenshot({ path: join(shots, "5b-popup-themed.png") });
      await tab.close();
      // Pages the extension can't theme hide every control.
      const blank = await context.newPage();
      await blank.goto(`chrome-extension://${id}/popup.html`);
      const blankId = await popup.evaluate(
        async (url) =>
          (await chrome.tabs.query({})).find((t) => t.url === url)?.id,
        `chrome-extension://${id}/popup.html`,
      );
      await ui.goto(`chrome-extension://${id}/popup.html?tab=${blankId}`);
      await ui.locator("#unsupported").waitFor({ state: "visible" });
      assert.equal(await ui.locator("#controls").isVisible(), false);
      assert.equal(await ui.locator("#pickup").isVisible(), false);
      await blank.close();
      await ui.close();
    },
  );
  await check("font overwrites: sync, single, multi, icons, CSP, and revert", async () => {
    const tab = await context.newPage();
    const url = `http://127.0.0.1:${port}/fonts`;
    await tab.goto(url);
    await tab.evaluate(() => {
      document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = "<span id=s>Shadow sample text</span>";
    });
    const id3 = await popup.evaluate(async (u) => (await chrome.tabs.query({ url: u })).at(0).id, url);
    const before = await tab.screenshot();
    const read = () =>
      tab.evaluate(() => {
        const out = {};
        const add = (el) => {
          if (!el) return;
          out[el.id] = { family: getComputedStyle(el).fontFamily, width: el.getBoundingClientRect().width };
        };
        ["h", "b", "u", "c", "icon", "late"].forEach((id) => add(document.getElementById(id)));
        add(document.getElementById("host").shadowRoot.getElementById("s"));
        out.loaded = [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/"/g, ""));
        return out;
      });
    const plain = await read();
    const own = await call({ type: "scan", tabId: id3 });
    assert.deepEqual(own.fonts, {}, "an unknown site font isn't replaced by a made-up one");
    const show = (theme) =>
      call({ type: "preview", tabId: id3, entry: { ref: { kind: "picked", id: theme.id }, theme }, appearance: "auto" });
    await show(own);
    assert.ok((await tab.screenshot()).equals(before), "sync with a theme without fonts changes nothing");

    const ui = await context.newPage();
    await ui.setViewportSize({ width: 360, height: 600 });
    await ui.goto(`chrome-extension://${id}/popup.html?tab=${id3}`);
    await ui.getByRole("tab", { name: "Fonts" }).click();
    const source = (name) => ui.getByRole("group", { name: "Fonts come from" }).getByRole("button", { name, exact: true });
    const pickFont = async (field, name) => {
      await ui.getByRole("button", { name: `${field} font`, exact: true }).click();
      await ui.getByRole("combobox", { name: /Search fonts/ }).pressSequentially(name);
      await ui.keyboard.press("Enter");
      await ui.locator(".fb").waitFor({ state: "detached" });
    };
    assert.equal(await source("Theme").getAttribute("aria-pressed"), "true", "the theme's fonts are the default");
    await source("Custom").click();
    await ui.getByLabel("One font for everything").check();
    // Looking previews on the page; Escape leaves nothing behind.
    await ui.getByRole("button", { name: "Everything font" }).click();
    await ui.getByRole("combobox", { name: /Search fonts/ }).waitFor();
    await ui.waitForTimeout(500);
    const inView = await ui.evaluate(() => [...document.fonts].length);
    assert.ok(inView > 3 && inView < 60, `only rows in view load a face: ${inView}`);
    await ui.screenshot({ path: join(shots, "8-font-browser.png") });
    await ui.getByRole("combobox", { name: /Search fonts/ }).pressSequentially("Playfair");
    await ui.waitForTimeout(150);
    await ui.keyboard.press("ArrowDown");
    await ui.keyboard.press("ArrowUp");
    await tab.waitForFunction(() => /Playfair/.test(getComputedStyle(document.getElementById("b")).fontFamily));
    await ui.keyboard.press("Escape");
    await tab.waitForFunction(() => !/Playfair/.test(getComputedStyle(document.getElementById("b")).fontFamily));
    await pickFont("Everything", "Space Grotesk");
    await tab.waitForTimeout(500);
    const single = await read();
    assert.ok(single.loaded.includes("ThemeSpace Space Grotesk"), `font really loaded: ${single.loaded}`);
    for (const key of ["h", "b", "u", "c", "s"]) {
      assert.match(single[key].family, /Space Grotesk/, key);
      assert.notEqual(single[key].width, plain[key].width, `${key} renders differently`);
    }
    assert.deepEqual(single.icon, plain.icon, "icons keep their font");
    await tab.evaluate(() => (document.getElementById("more").innerHTML = "<p><span id=late>Late text</span></p>"));
    await tab.waitForTimeout(200);
    assert.match((await read()).late.family, /Space Grotesk/, "late content follows");
    await tab.screenshot({ path: join(shots, "8-font-single.png") });

    // A serif and a single-weight display face really render, with no font source allowed.
    for (const name of ["Lora", "Bebas Neue"]) {
      await pickFont("Everything", name);
      await tab.waitForTimeout(400);
      const now = await read();
      assert.ok(now.loaded.includes(`ThemeSpace ${name}`), `${name} loaded`);
      assert.notEqual(now.b.width, single.b.width, `${name} renders`);
    }
    await ui.getByLabel("One font for everything").uncheck();
    for (const [field, none] of [["Body text", "Website default"], ["Buttons & controls", "Website default"]]) {
      await ui.getByRole("button", { name: `${field} font` }).click();
      await ui.getByRole("option", { name: none }).click();
    }
    await pickFont("Headings", "Rubik");
    await pickFont("Code", "Fira Code");
    await ui.screenshot({ path: join(shots, "8-font-custom.png") });
    await tab.waitForTimeout(500);
    const multi = await read();
    assert.match(multi.h.family, /Rubik/);
    assert.match(multi.c.family, /Fira Code/);
    assert.equal(multi.b.family, plain.b.family, "unset kinds keep the website's font");
    assert.equal(multi.u.family, plain.u.family);
    await tab.screenshot({ path: join(shots, "8-font-multi.png") });
    await ui.screenshot({ path: join(shots, "8-font-popup.png") });

    const other = { ...structuredClone(own), id: "other-theme", name: "Other" };
    await show(other);
    assert.match((await read()).h.family, /Rubik/, "switching themes keeps the fonts");
    await ui.reload();
    await ui.getByRole("tab", { name: "Fonts" }).click();
    assert.equal(await source("Custom").getAttribute("aria-pressed"), "true", "the setting persists");
    await source("Pack").click();
    await ui.getByRole("button", { name: "Use Storybook" }).click();
    await tab.waitForFunction(() => /Young Serif/.test(getComputedStyle(document.getElementById("h")).fontFamily));
    await ui.screenshot({ path: join(shots, "8-font-packs.png") });
    await source("Theme").click();
    await show({ ...other, fonts: { body: "Inter", mono: "JetBrains Mono" } });
    await tab.waitForTimeout(400);
    const sync = await read();
    assert.match(sync.b.family, /Inter/);
    assert.match(sync.c.family, /JetBrains Mono/);
    await tab.evaluate(() => (document.getElementById("more").innerHTML = ""));
    await call({ type: "revert", tabId: id3 });
    // With no theme on, a choice still shows on the page it was made on.
    await ui.reload();
    await ui.getByRole("tab", { name: "Fonts" }).click();
    await source("Pack").click();
    await ui.getByRole("button", { name: "Use Headliner" }).click();
    await tab.waitForFunction(() => /Bebas Neue/.test(getComputedStyle(document.getElementById("h")).fontFamily));
    assert.deepEqual((await call({ type: "scan", tabId: id3 })).fonts, {}, "a scan reads the site's font, not ours");
    await source("Theme").click();
    await tab.waitForTimeout(300);
    assert.equal(await tab.evaluate(() => document.querySelectorAll("[data-ts-font]").length), 0);
    await tab.bringToFront();
    assert.ok((await tab.screenshot()).equals(before), "revert is pixel-identical");
    await ui.close();
    await tab.close();
  });
  await check("other scripts load only when used; a person's own fonts stay with them", async () => {
    const tab = await context.newPage();
    const url = `http://127.0.0.1:${port}/fonts`;
    await tab.goto(url);
    const id4 = await popup.evaluate(async (u) => (await chrome.tabs.query({ url: u })).at(0).id, url);
    const faces = () =>
      tab.evaluate(() => [...document.fonts].map((f) => `${f.family.replace(/"/g, "")} ${f.unicodeRange.split(",")[0]}`));
    await call({ type: "set-fonts", tabId: id4, fonts: { mode: "single", single: "Inter", multi: {} } });
    await tab.waitForFunction(() => [...document.fonts].some((f) => f.status === "loaded"));
    assert.deepEqual(await faces(), ["ThemeSpace Inter U+0-FF"], "Latin text loads Latin alone");
    const width = (text) => tab.evaluate(async (text) => {
      document.getElementById("more").innerHTML = `<p><span id=late>${text}</span></p>`;
      await new Promise((r) => setTimeout(r, 700));
      const el = document.getElementById("late");
      const ours = el.getBoundingClientRect().width;
      el.removeAttribute("data-ts-font");
      const stack = `font-family:system-ui,sans-serif!important`;
      el.style.cssText = stack;
      return [ours, el.getBoundingClientRect().width];
    }, text);
    for (const [text, first] of [["Съешь ещё этих мягких булок", "U+301"], ["Ξεσκεπάζω την ψυχοφθόρα", "U+370-377"]]) {
      const [ours, system] = await width(text);
      assert.ok((await faces()).some((f) => f === `ThemeSpace Inter ${first}`), `${text}: ${await faces()}`);
      assert.notEqual(ours, system, `${text} renders in Inter`);
    }
    assert.ok(!(await faces()).some((f) => /U\+(1EA0|102)/.test(f)), "scripts nobody uses aren't loaded");

    const ui = await context.newPage();
    await ui.setViewportSize({ width: 360, height: 600 });
    await ui.goto(`chrome-extension://${id}/popup.html?tab=${id4}`);
    await ui.getByRole("tab", { name: "Fonts" }).click();
    const open = () => ui.getByRole("button", { name: "Everything font" }).click();
    await open();
    await ui.getByLabel("Language").focus();
    await ui.keyboard.type("Thai");
    await ui.getByRole("option", { name: "Sarabun" }).waitFor();
    assert.equal(await ui.getByRole("option", { name: "Rubik", exact: true }).count(), 0);
    await ui.keyboard.press("Home");
    await ui.getByRole("button", { name: "Yours", exact: true }).click();
    const woff = await readFile(join(root, "dist/chrome/fonts/press-start-2p-latin-400-normal.woff2"));
    const add = async (name, buffer) => {
      const [chooser] = await Promise.all([ui.waitForEvent("filechooser"), ui.getByRole("button", { name: "Add font files" }).click()]);
      await chooser.setFiles({ name, mimeType: "font/woff2", buffer });
    };
    await add("Fake-Bold.woff2", Buffer.from("not a font"));
    await ui.getByText(/can't read that font/).waitFor();
    await add("Corner_Store-Bold.woff2", woff);
    await ui.getByRole("option", { name: "Corner Store" }).waitFor();
    await ui.screenshot({ path: join(shots, "8-own-fonts.png") });
    await ui.getByRole("option", { name: "Corner Store" }).click();
    await tab.waitForFunction(() => [...document.fonts].some((f) => f.family.includes("Corner Store") && f.status === "loaded" && f.weight === "700"));
    assert.match(await tab.evaluate(() => getComputedStyle(document.getElementById("b")).fontFamily), /Corner Store/);
    await open();
    await ui.getByRole("combobox", { name: /Search fonts/ }).pressSequentially("Some Installed Font");
    await ui.getByText("If installed").waitFor();
    await ui.keyboard.press("Enter");
    await tab.waitForFunction(() => /"Some Installed Font"/.test(getComputedStyle(document.getElementById("b")).fontFamily));
    await open();
    await ui.getByRole("button", { name: "Yours", exact: true }).click();
    await ui.getByRole("button", { name: "Remove Corner Store" }).click();
    await ui.getByRole("option", { name: "Corner Store" }).waitFor({ state: "detached" });
    assert.deepEqual(await call({ type: "own-fonts" }), []);
    await assert.rejects(call({ type: "font-file", file: "../manifest.json" }), /Unknown font/);
    await call({ type: "set-fonts", fonts: { mode: "sync", multi: {} } });
    await ui.close();
    await tab.close();
  });
  await check("custom mode: floats, survives the page, edits live, and stays out of the theme", async () => {
    const tab = await context.newPage();
    // The strict-CSP page, made tall, with a hotkey, hostile CSS, and a click counter.
    const url = `http://127.0.0.1:${port}/fonts?panel`;
    await tab.goto(url);
    const tall = () =>
      tab.evaluate(() => {
        document.body.style.minHeight = "3000px";
        window.keys = 0;
        document.addEventListener("keydown", () => window.keys++);
      });
    await tall();
    const id4 = await popup.evaluate(async (u) => (await chrome.tabs.query({ url: u })).at(0).id, url);
    await call({ type: "set-fonts", fonts: { mode: "sync", multi: {} } });
    const before = await tab.screenshot();
    const own = await call({ type: "scan", tabId: id4 });
    const community = (await call({ type: "library" })).community;
    const dracula = community.find((e) => e.id === "preset-dracula");
    const picks = (await call({ type: "library" })).picked.length;

    const ui = await context.newPage();
    await ui.goto(`chrome-extension://${id}/popup.html?tab=${id4}`);
    await ui.locator("#customize").click();
    await tab.bringToFront();
    const panel = tab.locator("themespace-panel");
    const region = panel.getByRole("region", { name: "ThemeSpace custom mode" });
    await region.waitFor();
    // Real keystrokes: the panel ignores the synthetic events selectOption sends.
    const choose = async (select, text) => {
      await select.focus();
      await tab.keyboard.type(text);
      await tab.waitForTimeout(150);
    };
    assert.deepEqual(await call({ type: "scan", tabId: id4 }), own, "a scan doesn't see the panel");
    await choose(panel.getByLabel("Theme", { exact: true }), "Dracula");
    await tab.waitForFunction(() => getComputedStyle(document.documentElement).backgroundColor === "rgb(40, 42, 54)");
    const look = () =>
      panel.evaluate((host) => {
        const box = host.shadowRoot.querySelector(".panel");
        const s = getComputedStyle(box);
        return [s.backgroundColor, s.color, s.fontFamily, host.getAttribute("style"), box.getAttribute("data-ts-font")].join();
      });
    const face = await look();
    await panel.getByLabel("Page hex").fill("#112233");
    await tab.waitForFunction(() => getComputedStyle(document.documentElement).backgroundColor === "rgb(17, 34, 51)");
    await tab.waitForTimeout(800);
    let lib = await call({ type: "library" });
    assert.equal(lib.picked.length, picks + 1, "the first edit makes one copy");
    assert.equal(lib.picked[0].name, "Dracula (custom)");
    assert.equal(lib.picked[0].modes.dark.background, "#112233");
    assert.equal(lib.community.find((e) => e.id === "preset-dracula").theme.modes.dark.background, dracula.theme.modes.dark.background, "the preset itself is untouched");
    // Readability is judged as you edit, fixed in one step, and undone in one.
    const text = await panel.getByLabel("Text hex", { exact: true }).inputValue();
    await panel.getByLabel("Text hex", { exact: true }).fill("#334455");
    await panel.getByText(/hard to read/).waitFor();
    await panel.screenshot({ path: join(shots, "9-panel-readability.png") }).catch(() => {});
    await panel.getByRole("button", { name: "Fix" }).click();
    await panel.getByText("Good for everyone").waitFor();
    assert.notEqual(await panel.getByLabel("Text hex", { exact: true }).inputValue(), "#334455");
    await panel.getByRole("button", { name: "Undo" }).click();
    await panel.getByText(/hard to read/).waitFor();
    await panel.getByRole("button", { name: "Undo" }).click();
    assert.equal(await panel.getByLabel("Text hex", { exact: true }).inputValue(), text);
    await panel.getByLabel("Buttons hex").fill("#ff00aa");
    await panel.getByLabel("Theme name").fill("My Dracula");
    assert.equal(await tab.evaluate(() => window.keys), 0, "typing doesn't reach page hotkeys");
    await tab.waitForTimeout(800);
    lib = await call({ type: "library" });
    assert.equal(lib.picked.length, picks + 1, "later edits change the same copy");
    assert.equal(lib.picked[0].name, "My Dracula");
    assert.equal(lib.picked[0].modes.dark.overrides.accentFill, "#ff00aa");
    assert.equal(lib.sync.waiting, 1);

    // Fonts: a starter pack forks on edit and attaches to the theme.
    await panel.getByRole("tab", { name: "Fonts" }).click();
    await panel.getByRole("button", { name: "Pack", exact: true }).click();
    await panel.getByRole("button", { name: "Use Blueprint" }).click();
    await tab.screenshot({ path: join(shots, "9-custom-packs.png") });
    await panel.getByRole("button", { name: "Customize Blueprint" }).click();
    await panel.getByRole("button", { name: "Headings font" }).click();
    await tab.keyboard.type("Rubi");
    await tab.waitForTimeout(6000);
    assert.equal(await panel.getByRole("combobox", { name: /Search fonts/ }).inputValue(), "Rubi", "a refresh doesn't pull the list away");
    await tab.screenshot({ path: join(shots, "9-custom-browser.png") });
    assert.equal(await tab.evaluate(() => window.keys), 0, "typing a font name doesn't reach the page");
    await tab.keyboard.press("Enter");
    await tab.waitForFunction(() => /Rubik/.test(getComputedStyle(document.getElementById("h")).fontFamily));
    await panel.getByRole("button", { name: "Save pack" }).click();
    await tab.waitForFunction(() => /IBM Plex Sans/.test(getComputedStyle(document.getElementById("b")).fontFamily));
    assert.equal(await look(), face, "neither theme nor fonts reach the panel");
    await panel.getByRole("button", { name: "Attach to My Dracula" }).click();
    await panel.getByRole("button", { name: "Remove from My Dracula" }).waitFor();
    await tab.waitForTimeout(800);
    lib = await call({ type: "library" });
    assert.equal(lib.packs[0].name, "Blueprint (custom)");
    assert.deepEqual(lib.picked[0].fonts, { body: "IBM Plex Sans", mono: "IBM Plex Mono", heading: "Rubik" });
    assert.equal(lib.picked[0].fontPack.name, "Blueprint (custom)");
    await tab.screenshot({ path: join(shots, "9-custom-fonts.png") });
    await panel.getByRole("button", { name: "Theme", exact: true }).click();
    await tab.waitForTimeout(300);
    assert.match(await tab.evaluate(() => getComputedStyle(document.getElementById("h")).fontFamily), /Rubik/, "sync uses the theme's pack");

    // It stays put: scrolling, clicking the page, reloading.
    await panel.getByRole("tab", { name: "Colors" }).click();
    const spot = await region.boundingBox();
    await tab.mouse.click(60, 120);
    await tab.mouse.wheel(0, 900);
    await tab.waitForTimeout(300);
    assert.ok((await tab.evaluate(() => scrollY)) > 400, "the page scrolls");
    assert.deepEqual(await region.boundingBox(), spot, "the panel doesn't move or close");
    const head = panel.locator("header strong");
    const grip = await head.boundingBox();
    await tab.mouse.move(grip.x + 10, grip.y + 8);
    await tab.mouse.down();
    await tab.mouse.move(grip.x - 290, grip.y + 60, { steps: 5 });
    await tab.mouse.up();
    const moved = await region.boundingBox();
    assert.ok(Math.abs(moved.x - (spot.x - 300)) < 4, `dragged: ${spot.x} to ${moved.x}`);
    await tab.screenshot({ path: join(shots, "9-custom-colors.png") });
    await panel.getByRole("button", { name: "Undo" }).click();
    await tab.waitForTimeout(800);
    assert.deepEqual((await call({ type: "library" })).picked[0].fonts, {}, "undo takes back the attach");
    await tab.reload();
    await region.waitFor({ timeout: 5000 });
    await tab.waitForFunction(() => getComputedStyle(document.documentElement).backgroundColor === "rgb(17, 34, 51)", null, { timeout: 5000 });
    await tall();
    assert.ok(Math.abs((await region.boundingBox()).x - moved.x) < 4, "and keeps its place after a reload");
    await panel.getByRole("button", { name: "Collapse" }).click();
    assert.equal(await region.isVisible(), false);
    await tab.screenshot({ path: join(shots, "9-custom-bubble.png") });
    await panel.getByRole("button", { name: "Open ThemeSpace custom mode" }).click();
    await region.waitFor();
    // A page can't press its buttons.
    await panel.evaluate((host) => host.shadowRoot.querySelector("[aria-label='Close custom mode']").click());
    assert.equal(await region.isVisible(), true, "untrusted clicks are ignored");
    await panel.getByRole("button", { name: "Close custom mode" }).click();
    await tab.waitForTimeout(300);
    assert.equal(await panel.count(), 0);
    await call({ type: "revert", tabId: id4 });
    await tab.evaluate(() => {
      document.body.style.minHeight = "";
      scrollTo(0, 0);
    });
    assert.ok((await tab.screenshot()).equals(before), "closing and reverting leaves the page as it was");
    await tab.reload();
    await tab.waitForTimeout(500);
    assert.equal(await panel.count(), 0, "closed means closed");
    await ui.close();
    await tab.close();
  });
  for (const [tier, path] of [["computed", "/site"], ["tokens", "/tokens-hsl"]])
    await check(`picker and overrides on a ${tier}-tier page`, async () => {
      const tab = await context.newPage();
      const url = `http://127.0.0.1:${port}${path}?pick`;
      await tab.goto(url);
      await tab.evaluate(() => {
        window.clicks = 0;
        document.querySelector("button").addEventListener("click", () => window.clicks++);
        const host = document.createElement("div");
        host.id = "shady";
        document.querySelector("main").append(host);
        host.attachShadow({ mode: "open" }).innerHTML = '<p class="inner">Shadow text</p>';
      });
      const tid = await popup.evaluate(async (u) => (await chrome.tabs.query({ url: u })).at(0).id, url);
      await call({ type: "set-fonts", fonts: { mode: "sync", multi: {} } });
      await tab.mouse.move(890, 690);
      await tab.waitForTimeout(600);
      const before = await tab.screenshot();
      const own = await call({ type: "scan", tabId: tid });
      const theme = { ...structuredClone(dark), id: `pick-${tier}`, name: "Pickable", fonts: {} };
      await call({ type: "save-picked", theme });
      const status = await call({ type: "preview", tabId: tid, entry: { ref: { kind: "picked", id: theme.id }, theme }, appearance: "dark" });
      assert.equal(status.tier, tier);
      await call({ type: "open-panel", tabId: tid });
      await tab.bringToFront();
      const panel = tab.locator("themespace-panel");
      const pick = async (selector) => {
        await panel.getByRole("button", { name: "Pick an element" }).click();
        const box = await tab.locator(selector).first().boundingBox();
        await tab.mouse.move(box.x + 6, box.y + box.height / 2, { steps: 3 });
        assert.equal(await panel.locator(".pick-box").isVisible(), true);
        await tab.mouse.click(box.x + 6, box.y + box.height / 2);
        await panel.getByRole("button", { name: "Back" }).waitFor();
      };
      const css = (selector, prop) => tab.evaluate(([s, p]) => getComputedStyle(document.querySelector(s))[p], [selector, prop]);
      const choose = async (label, text) => {
        await panel.getByLabel(label, { exact: true }).focus();
        await tab.keyboard.type(text);
        await tab.waitForTimeout(300);
      };
      const settle = () => tab.waitForTimeout(700);

      // Whatever the picker names must be what actually moves that element.
      const saved = async () => (await call({ type: "library" })).picked.find((x) => x.id === theme.id).modes.dark;
      for (const [selector, label, name, prop, value, want] of [
        ["button", "Background", "Buttons", "backgroundColor", "#1188aa", "rgb(17, 136, 170)"],
        ["button", "Text", "Button text", "color", "#fff0f5", "rgb(255, 240, 245)"],
        ["h1", "Text", "Text", "color", "#ddeeff", "rgb(221, 238, 255)"],
        [".card", "Background", "Panels", "backgroundColor", "#222a44", "rgb(34, 42, 68)"],
        [".card", "Border", "Borders", "borderTopColor", "#445566", "rgb(68, 85, 102)"],
        [".card a", "Text", "Links & accents", "color", "#ffcc88", "rgb(255, 204, 136)"],
      ]) {
        await pick(selector);
        const field = panel.getByLabel(`${label}, from ${name} hex`);
        assert.equal(await field.count(), 1, `${selector} ${label} should name ${name}: ${await panel.locator("main").innerText()}`);
        await field.fill(value);
        await settle();
        const got = await css(selector, prop);
        const close = got.match(/\d+/g).every((c, i) => Math.abs(c - want.match(/\d+/g)[i]) <= 2);
        assert.ok(close, `changing ${name} moves ${selector} ${prop}: ${got}`);
        await panel.getByRole("button", { name: "Back" }).click();
      }
      assert.equal((await saved()).overrides.accentFill, "#1188aa");
      await pick("h1");
      assert.equal(await panel.getByLabel("Behind it, from Page hex").count(), 1, "what's behind a transparent element counts");
      await panel.getByRole("button", { name: "Back" }).click();
      assert.equal(await tab.evaluate(() => window.clicks), 0, "picking never presses the page's buttons");
      await panel.getByRole("button", { name: "Pick an element" }).click();
      await tab.keyboard.press("Escape");
      assert.equal(await panel.locator(".pick-box").isVisible(), false, "Escape stops picking");
      await tab.locator("button").first().click();
      assert.equal(await tab.evaluate(() => window.clicks), 1, "and the page works again");

      // Overrides win over theming, in every state, and theming gets the rest.
      await pick("button");
      await choose("Override Background", "Custom color");
      await panel.getByLabel("Override Background hex").fill("#aa2200");
      await panel.getByLabel("Override Corners").fill("17");
      await panel.getByLabel("Override Text size").fill("19");
      assert.match(await panel.locator("pre.css").innerText(), /button[^{]*\{\n  background-color: #aa2200 !important;/);
      await settle();
      assert.equal(await css("button", "backgroundColor"), "rgb(170, 34, 0)");
      assert.equal(await css("button", "borderTopLeftRadius"), "17px");
      assert.equal(await css("button", "fontSize"), "19px");
      await choose("When", "Hover");
      await choose("Override Text", "Custom color");
      await panel.getByLabel("Override Text hex").fill("#00ff00");
      await settle();
      await tab.mouse.move(890, 690);
      await tab.waitForTimeout(600);
      assert.notEqual(await css("button", "color"), "rgb(0, 255, 0)", "hover overrides wait for hover");
      await tab.locator("button").first().hover();
      await tab.waitForTimeout(600);
      assert.equal(await css("button", "color"), "rgb(0, 255, 0)", "and apply on hover");
      await tab.screenshot({ path: join(shots, `10-override-${tier}.png`) });
      await panel.getByRole("button", { name: "Back" }).click();
      // A theme color stays linked to the theme.
      await pick(".card");
      await choose("Override Background", "Links & accents");
      await settle();
      assert.equal(await css(".card", "backgroundColor"), "rgb(255, 204, 136)");
      await panel.getByRole("button", { name: "Back" }).click();
      await panel.getByRole("tab", { name: "Colors" }).click();
      await panel.getByLabel("Links & accents hex").fill("#88ccff");
      await settle();
      assert.equal(await css(".card", "backgroundColor"), "rgb(136, 204, 255)", "linked overrides follow the theme");
      // Inside a shadow root.
      await pick("#shady");
      await choose("Override Text", "Custom color");
      await panel.getByLabel("Override Text hex").fill("#ff00ff");
      await settle();
      assert.equal(await tab.evaluate(() => getComputedStyle(document.querySelector("#shady").shadowRoot.querySelector(".inner")).color), "rgb(255, 0, 255)");
      assert.notEqual(await css("main > p", "color"), "rgb(255, 0, 255)", "and never reaches the page outside it");
      const ring = await panel.locator(".pick-box").boundingBox();
      await panel.getByLabel("Override Text size").fill("40");
      await settle();
      assert.ok((await panel.locator(".pick-box").boundingBox()).height > ring.height + 8, "the outline follows the element");
      await panel.getByRole("button", { name: "Back" }).click();
      await panel.getByRole("tab", { name: "Overrides" }).click();
      assert.equal(await panel.locator(".rule").count(), 4);
      await tab.screenshot({ path: join(shots, `10-rules-${tier}.png`) });
      assert.deepEqual((await call({ type: "library" })).picked.find((x) => x.id === theme.id).rules, undefined, "rules stay out of the theme");
      assert.deepEqual(await call({ type: "scan", tabId: tid }), own, "a scan doesn't see overrides");

      // Scoped to the theme, kept across themes and reloads.
      const other = { ...structuredClone(theme), id: `other-${tier}`, name: "Other" };
      await call({ type: "preview", tabId: tid, entry: { ref: { kind: "picked", id: other.id }, theme: other }, appearance: "dark" });
      await settle();
      assert.notEqual(await css("button", "backgroundColor"), "rgb(170, 34, 0)", "another theme isn't affected");
      assert.notEqual(await css("button", "fontSize"), "19px");
      const back = (await call({ type: "library" })).picked.find((x) => x.id === theme.id);
      await call({ type: "preview", tabId: tid, entry: { ref: { kind: "picked", id: back.id }, theme: back }, appearance: "dark" });
      await settle();
      assert.equal(await css("button", "backgroundColor"), "rgb(170, 34, 0)");
      await tab.reload();
      await panel.getByRole("tab", { name: "Overrides" }).waitFor();
      await tab.waitForFunction(() => getComputedStyle(document.querySelector("button")).backgroundColor === "rgb(170, 34, 0)", null, { timeout: 5000 });
      await panel.getByRole("button", { name: "Close custom mode" }).click();
      await call({ type: "peek", tabId: tid, active: true });
      await tab.mouse.move(890, 690);
      await tab.waitForTimeout(600);
      // The shadow host was added by this test, so it's gone after the reload.
      const peeked = await tab.screenshot();
      await call({ type: "peek", tabId: tid, active: false });
      await settle();
      assert.equal(await css("button", "backgroundColor"), "rgb(170, 34, 0)");
      await call({ type: "revert", tabId: tid });
      await tab.waitForTimeout(600);
      const reverted = await tab.screenshot();
      assert.ok(reverted.equals(peeked), "peek and original match");
      await tab.reload();
      await tab.waitForTimeout(600);
      assert.ok((await tab.screenshot()).equals(reverted), "original is the untouched page, pixel for pixel");
      assert.equal(await tab.evaluate(() => document.querySelectorAll("[data-ts-state],[data-ts-font]").length), 0);
      assert.ok(before.length > 0);
      await call({ type: "save-rules", tabId: tid, rules: [{ selector: "button{}*", state: "", theme: null, values: { color: "#ffffff" } }, { selector: "p", state: "", theme: null, values: { color: "red;}*{color:blue", background: "url(//x)" } }] });
      assert.deepEqual((await call({ type: "tab-state", tabId: tid })).rules, [], "nothing unsafe is stored");
      await tab.close();
    });
  await popup.setViewportSize({ width: 360, height: 600 });
  await popup.goto(`chrome-extension://${id}/popup.html`);
  await popup.waitForTimeout(500);
  await popup.screenshot({ path: join(shots, "5-popup.png") });
} finally {
  await context.close();
  server.close();
}
console.log(`screenshots: ${shots}`);
process.exit(failures ? 1 : 0);
