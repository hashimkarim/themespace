// Builds unpacked extensions for Chromium (dist/chrome) and Firefox (dist/firefox).
// Pass --pack [dir] to also write zip archives (themespace-companion-{chrome,firefox}.zip).
import { build, context } from "esbuild";
import { watch as fsWatch } from "node:fs";
import {
  cp,
  mkdir,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const watch = process.argv.includes("--watch");
// Development builds also sync with local ThemeSpace servers and expose test hooks.
const dev = watch || process.argv.includes("--dev");
const packArg = process.argv.findIndex((a) => a === "--pack");
const packDir =
  packArg !== -1
    ? resolve(
        root,
        process.argv[packArg + 1] && !process.argv[packArg + 1].startsWith("--")
          ? process.argv[packArg + 1]
          : "dist",
      )
    : null;
const sourceArg = process.argv.findIndex((a) => a === "--source");
const sourceZip =
  sourceArg !== -1
    ? resolve(
        root,
        process.argv[sourceArg + 1] &&
          !process.argv[sourceArg + 1].startsWith("--")
          ? process.argv[sourceArg + 1]
          : "dist/store/themespace-companion-source.zip",
      )
    : null;
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const sites = [
  "https://themespace.app/*",
  ...(dev ? ["http://localhost/*", "http://127.0.0.1/*"] : []),
];

const manifest = (browser) => ({
  manifest_version: 3,
  name: dev ? "ThemeSpace Companion (Dev)" : "ThemeSpace Companion",
  version: pkg.version,
  homepage_url: "https://themespace.app",
  description:
    "See websites in your ThemeSpace themes, pick up a site's colors as a theme, and sync with themespace.app.",
  icons: {
    16: "icons/icon-16.png",
    32: "icons/icon-32.png",
    48: "icons/icon-48.png",
    128: "icons/icon-128.png",
  },
  action: {
    default_title: "ThemeSpace",
    default_popup: "popup.html",
    default_icon: { 16: "icons/icon-16.png", 32: "icons/icon-32.png" },
  },
  // activeTab covers one-off previews and scans; per-site access is asked for only when pinning.
  permissions: ["storage", "activeTab", "scripting", "contextMenus", "alarms"],
  host_permissions: sites,
  optional_host_permissions: ["https://*/*", "http://*/*"],
  content_scripts: [
    { matches: sites, js: ["bridge.js"], run_at: "document_start" },
  ],
  commands: {
    "toggle-theme": {
      suggested_key: { default: "Alt+Shift+T" },
      description: "Toggle ThemeSpace theme on the current tab",
    },
    "pick-site": {
      suggested_key: { default: "Alt+Shift+P" },
      description: "Pick up this site's theme and open in ThemeSpace",
    },
  },
  ...(browser === "firefox"
    ? {
        background: { scripts: ["background.js"] },
        browser_specific_settings: {
          gecko: {
            id: "companion@themespace.app",
            strict_min_version: "128.0",
            data_collection_permissions: {
              required: ["none"],
              // Only with sync on: an edited scan can hold a site's colors and name.
              optional: ["websiteContent", "browsingActivity"],
            },
          },
        },
      }
    : {
        background: { service_worker: "background.js" },
        minimum_chrome_version: "116",
      }),
});

const options = {
  entryPoints: {
    background: join(root, "src/background.ts"),
    early: join(root, "src/content/early.ts"),
    engine: join(root, "src/content/engine.ts"),
    panel: join(root, "src/content/panel.ts"),
    bridge: join(root, "src/bridge.ts"),
    popup: join(root, "src/popup/popup.ts"),
  },
  bundle: true,
  format: "iife",
  target: ["chrome116", "firefox128"],
  minify: !dev,
  define: { __DEV__: String(dev) },
  sourcemap: watch ? "inline" : false,
  logLevel: "info",
};

async function stampDevBuild(outdir) {
  if (!dev) return;
  await writeFile(
    join(outdir, "dev-build.json"),
    JSON.stringify({ id: Date.now() }),
  );
}

async function copyStatic(outdir) {
  await cp(join(root, "static"), outdir, { recursive: true });
  // Typefaces ship with the extension, each with its license, so showing one
  // never contacts a font host.
  await cp(join(root, "../web/public/typefaces"), join(outdir, "fonts"), {
    recursive: true,
  });
  await cp(join(root, "src/popup/popup.html"), join(outdir, "popup.html"));
  await cp(join(root, "src/popup/popup.css"), join(outdir, "popup.css"));
}

async function assemble(browser) {
  const out = join(root, "dist", browser);
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  await copyStatic(out);
  await writeFile(
    join(out, "manifest.json"),
    JSON.stringify(manifest(browser), null, 2),
  );
  return out;
}

const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[i] = c >>> 0;
}
function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++)
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
async function collectFiles(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await collectFiles(full)));
    else if (entry.isFile()) out.push(full);
  }
  return out.sort();
}
async function writeZipEntries(entries, destFile) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name: entryName, raw } of entries) {
    const name = Buffer.from(entryName.replace(/\\/g, "/"), "utf8");
    const data = deflateRawSync(raw, { level: 9 });
    const crc = crc32(raw);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    locals.push(local, data);
    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    centrals.push(central);
    offset += local.length + data.length;
  }
  const centralSize = centrals.reduce((n, b) => n + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  await mkdir(dirname(destFile), { recursive: true });
  await writeFile(destFile, Buffer.concat([...locals, ...centrals, eocd]));
}
async function writeZip(srcDir, destFile) {
  const files = await collectFiles(srcDir);
  const entries = [];
  for (const file of files)
    entries.push({ name: relative(srcDir, file), raw: await readFile(file) });
  await writeZipEntries(entries, destFile);
}
async function writeSourceZip(destFile) {
  const repoRoot = resolve(root, "..");
  const entries = [];
  const addFile = async (relPath) => {
    entries.push({ name: relPath, raw: await readFile(join(repoRoot, relPath)) });
  };
  const addDir = async (relDir) => {
    for (const file of await collectFiles(join(repoRoot, relDir)))
      entries.push({
        name: relative(repoRoot, file),
        raw: await readFile(file),
      });
  };
  for (const f of [
    "extension/package.json",
    "extension/package-lock.json",
    "extension/tsconfig.json",
    "extension/README.md",
  ])
    await addFile(f);
  await addDir("extension/scripts");
  await addDir("extension/src");
  await addDir("extension/static");
  await addDir("web/lib");
  await addDir("web/public/typefaces");
  entries.push({
    name: "BUILD.md",
    raw: Buffer.from(
      `# Reproducing ThemeSpace Companion (${pkg.version})\n\n` +
        `Requirements: Node.js 22.13+ (or 24.x) and npm.\n\n` +
        `\`\`\`bash\n` +
        `cd extension\n` +
        `npm ci\n` +
        `npm run build\n` +
        `\`\`\`\n\n` +
        `Outputs:\n` +
        `- Firefox: \`extension/dist/firefox/\`\n` +
        `- Chromium: \`extension/dist/chrome/\`\n\n` +
        `The shared theme schema and palette helpers are imported directly from \`web/lib/\`.\n`,
      "utf8",
    ),
  });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  await writeZipEntries(entries, destFile);
}

const outdirs = [];
for (const browser of ["chrome", "firefox"]) {
  const outdir = await assemble(browser);
  outdirs.push(outdir);
  const plugins = dev
    ? [
        {
          name: "dev-reload-stamp",
          setup(b) {
            b.onEnd(async (res) => {
              if (!res.errors.length) await stampDevBuild(outdir);
            });
          },
        },
      ]
    : [];
  if (watch) await (await context({ ...options, outdir, plugins })).watch();
  else {
    await build({ ...options, outdir, plugins });
    if (packDir) {
      await writeZip(
        outdir,
        join(packDir, `themespace-companion-${browser}.zip`),
      );
    }
  }
}
if (watch) {
  // Also re-copy popup HTML/CSS and static assets and trigger dev auto-reload.
  let timer = null;
  const syncAssets = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      for (const outdir of outdirs) {
        await copyStatic(outdir);
        await stampDevBuild(outdir);
      }
      console.log("[watch] Updated static/popup assets");
    }, 80);
  };
  for (const target of [
    join(root, "src/popup/popup.html"),
    join(root, "src/popup/popup.css"),
    join(root, "static"),
  ]) {
    fsWatch(target, { recursive: target.endsWith("static") }, syncAssets);
  }
  console.log(
    "[watch] Watching extension/src & static — Chrome unpacked dist/chrome will auto-reload on edits.",
  );
}
if (!watch && sourceZip) {
  await writeSourceZip(sourceZip);
}
