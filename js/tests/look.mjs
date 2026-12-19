/**
 * Drives the built panel in Chromium, as someone would, and saves pictures:
 *   npm run look -- <folder>
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { chromium } from "playwright-core";
import { presets } from "../../web/lib/theme.ts";

const folder = process.argv[2] ?? "look";
mkdirSync(folder, { recursive: true });
const published = ["Harbour", "Lantern"].map((name, i) => ({
  code: ["KQMXHTZR", "KQMXHTZS"][i],
  theme: { ...structuredClone(presets[i ? 11 : 7]), id: name.toLowerCase(), name, author: "Ada" },
}));
let broken = false;
const asked = [];
const site = createServer((request, response) => {
  asked.push(request.url);
  const url = new URL(request.url, "http://x");
  const send = (status, body) =>
    response
      .writeHead(status, { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" })
      .end(JSON.stringify(body));
  if (broken) return send(503, {});
  // Stands in for the page where an owner hands over a private theme.
  if (url.pathname === "/open/BCDFGHJK") {
    const theme = { ...structuredClone(presets[8]), id: "secret", name: "Secret", author: "Ada" };
    const give = (code) => `opener.postMessage(${JSON.stringify({ type: "themespace:theme", code, theme })},${JSON.stringify(url.searchParams.get("to"))});window.close()`;
    return response
      .writeHead(200, { "Content-Type": "text/html" })
      .end(`<button onclick='${give("BCDFGHJK")}'>Send</button><button onclick="window.close()">Cancel</button>`);
  }
  const found = published.find((p) => url.pathname.endsWith(p.code));
  if (url.pathname === "/api/themes")
    return setTimeout(() => send(200, { themes: published.filter((p) => p.theme.name.toLowerCase().includes(url.searchParams.get("q") ?? "")) }), 400);
  return found ? send(200, found) : send(404, {});
}).listen(0, "127.0.0.1");
const demo = spawn(process.execPath, ["demo/serve.mjs"], { env: { ...process.env, PORT: "0" }, stdio: ["ignore", "pipe", "inherit"] });
const address = await new Promise((ready) => demo.stdout.once("data", (text) => ready(String(text).trim())));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium-browser" });
try {
  for (const [scheme, width] of [["light", 1000], ["dark", 1000], ["light", 375], ["dark", 375]]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => m.type() === "error" && !/503|404/.test(m.text()) && errors.push(m.text()));
    const shot = async (name) => {
      await page.waitForTimeout(200);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${name} is too wide`);
      await page.screenshot({ path: `${folder}/${scheme}-${width}-${name}.png`, fullPage: true });
    };
    const button = (name) => page.getByRole("button", { name, exact: true });
    const says = (text) => page.getByRole("status").filter({ hasText: text }).waitFor();
    const variable = (name) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);

    asked.length = 0;
    await page.goto(`${address}/?server=http://127.0.0.1:${site.address().port}`);
    await button("Add theme").waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), scheme);
    await shot("1main");

    // A circle changes one half, a card both.
    await button("Use Afterglow for dark").click();
    await button("Use Tideline for light").click();
    await page.getByLabel("Contrast").fill("120");
    await button("Reset contrast").waitFor();
    await shot("2mixed");
    const worn = await variable("--background");
    await page.reload();
    assert.equal(await variable("--background"), worn, "it's remembered");
    const early = await context.newPage();
    await early.route("**/app.js", (route) => route.abort());
    await early.goto(address);
    assert.equal(await early.evaluate(() => document.documentElement.style.getPropertyValue("--background")), worn, "before the app runs");
    // Another tab follows.
    await early.unroute("**/app.js");
    await early.goto(address);
    await page.getByRole("radio", { name: scheme === "dark" ? "Light" : "Dark" }).check();
    await early.waitForFunction((was) => document.documentElement.dataset.theme !== was, scheme);
    await page.getByRole("radio", { name: "System" }).check();
    await early.close();

    // The menu, from the keyboard.
    await button("More for Matcha").focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: "Make a copy" }).waitFor();
    await shot("3menu");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await says("Copied");
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "TSQMT");
    await button("More for Matcha").press("Enter");
    await page.keyboard.press("Escape");
    assert.equal(await page.getByRole("menuitem", { name: "Make a copy" }).isVisible(), false);
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "More for Matcha");

    // Making one.
    await button("Create theme").click();
    await page.getByLabel("Name").fill("");
    await button("Save theme").click();
    await says("Give the theme a name.");
    await shot("4problem");
    await page.getByLabel("Name").fill("My blossom");
    assert.equal(await page.getByText("Give the theme a name.").count(), 0, "the problem is gone once it's fixed");
    await page.getByLabel("Accent code").fill("#d6336c");
    await shot("5create");
    await button("Save theme").click();
    await says("Saved My blossom.");
    assert.equal(await variable("--ts-accent"), "#d6336c");

    // Adding one.
    assert.deepEqual(asked, [], "nothing is asked early");
    await button("Add theme").click();
    await page.getByRole("button", { name: /^Show more/ }).waitFor();
    await page.getByText("By Filip Janevski").waitFor();
    await shot("6all");
    await page.getByLabel("Search themes").fill("no such");
    await says("No themes found");
    await page.getByLabel("Search themes").fill("");
    await button("Mine").click();
    await button("My blossom").waitFor();
    await shot("7mine");
    await page.getByLabel("Code", { exact: true }).fill("hello");
    await button("Add").click();
    await says("That isn't a theme code");
    await shot("8wrong");
    await page.getByLabel("Code", { exact: true }).fill("bbbb-bbbb");
    await button("Add").click();
    await says("No theme has the code BBBB-BBBB, or it's private.");
    // A private one comes from a ThemeSpace window, if its owner sends it.
    await page.getByLabel("Code", { exact: true }).fill("bcdf-ghjk");
    await button("Add").click();
    await button("Get it from ThemeSpace").waitFor();
    await shot("8private");
    const inWindow = async (name) => {
      const [popup] = await Promise.all([page.waitForEvent("popup"), button("Get it from ThemeSpace").click()]);
      await popup.getByRole("button", { name }).click().catch((e) => assert.match(String(e), /closed/));
    };
    await inWindow("Cancel");
    await says("Nothing was added.");
    await button("Add").click();
    await inWindow("Send");
    await says("Now using Secret.");
    await button("More for Secret").click();
    await page.getByRole("menuitem", { name: "Copy code BCDF-GHJK" }).waitFor();
    await page.getByRole("menuitem", { name: "Remove" }).click();
    await button("Use Afterglow for dark").click();
    await button("Add theme").click();
    broken = true;
    await button("Explore").click();
    await says("couldn't answer");
    await shot("9failed");
    broken = false;
    await button("Try again").click();
    await says("Loading");
    await button("Use Lantern for dark").waitFor();
    await shot("10explore");
    await button("Use Lantern for dark").click();
    await page.getByLabel("Code", { exact: true }).fill("kqmx-htzr");
    await button("Add").click();
    await says("Now using Harbour.");
    await shot("11added");
    await button("More for Harbour").click();
    await page.getByRole("menuitem", { name: "Copy code KQMX-HTZR" }).waitFor();
    await page.getByRole("menuitem", { name: "Remove" }).click();
    await says("Removed Harbour.");
    assert.deepEqual(errors, []);
    console.log(`${scheme} ${width}: passed`);
    await context.close();
  }
} finally {
  await browser.close();
  demo.kill();
  site.close();
}
