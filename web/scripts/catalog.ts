import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { catalogFrom, type Scheme } from "../lib/catalog-source";

/**
 * Writes data/catalog.json from a checkout of tinted-theming/schemes:
 *   npm run catalog -- <folder>
 * The committed file came from 6f92e2d42f1ecff784a7a7b2e1dc9da00a97b8b6.
 */
const read = (kind: string): Scheme[] => {
  const folder = join(process.argv[2] ?? "", kind);
  return readdirSync(folder)
    .sort()
    .filter((file) => /\.ya?ml$/.test(file))
    .map((file) => ({
      ...(parse(readFileSync(join(folder, file), "utf8")) as Omit<Scheme, "slug">),
      slug: file.replace(/\.ya?ml$/, ""),
    }));
};
// base24 is base16 with eight more terminal colours, which aren't used here.
const base16 = read("base16");
const names = new Set(base16.map((s) => s.slug));
const schemes = [...base16, ...read("base24").filter((s) => !names.has(s.slug))];
const { themes, left } = catalogFrom(schemes);
writeFileSync(
  new URL("../data/catalog.json", import.meta.url),
  "[\n" + themes.map((t) => JSON.stringify(t)).join(",\n") + "\n]\n",
);
console.log(`${themes.length} themes from ${schemes.length} schemes.`);
for (const [why, slugs] of Object.entries(left))
  console.log(`Left out, ${why}: ${slugs.join(", ")}`);
