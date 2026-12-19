import { canonical, codeFor, readCode } from "./codes";
import { shippedCodes } from "./shipped-codes";
import { ApiError, database, type PublishedTheme } from "./store";
import { parseTheme, type Theme } from "./theme";

/** The theme a code stands for. */
export async function themeByCode(
  text: string,
): Promise<{ code: string; theme: Theme } | null> {
  const code = readCode(text);
  if (!code) return null;
  const theme = (await shippedCodes()).get(code);
  if (theme) return { code, theme };
  const db = await database();
  const row = await db
    .prepare("SELECT body FROM theme_codes WHERE code = ?")
    .bind(code)
    .first<{ body: string }>();
  return row ? { code, theme: parseTheme(JSON.parse(row.body)) } : null;
}

/** The theme's code, made now if it has none. */
export async function codeOf(theme: Theme, ownerId: string): Promise<string> {
  const body = canonical(theme),
    shipped = await shippedCodes(),
    db = await database();
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = await codeFor(body, attempt);
    const taken = shipped.get(code);
    if (taken && canonical(taken) === body) return code;
    if (taken) continue;
    await db
      .prepare(
        "INSERT OR IGNORE INTO theme_codes (code, body, owner_id, created_at) VALUES (?, ?, ?, ?)",
      )
      .bind(code, body, ownerId, new Date().toISOString())
      .run();
    const row = await db
      .prepare("SELECT body FROM theme_codes WHERE code = ?")
      .bind(code)
      .first<{ body: string }>();
    if (row?.body === body) return code;
  }
  throw new ApiError("Couldn't make a code for this theme. Try again.", 503);
}

/** Codes for a list of themes, mostly with one query. */
export async function codesOf(
  list: { theme: Theme; ownerId: string }[],
): Promise<string[]> {
  if (!list.length) return [];
  const bodies = list.map(({ theme }) => canonical(theme));
  const first = await Promise.all(bodies.map((body) => codeFor(body)));
  const db = await database();
  const known = new Map<string, string>();
  // SQLite on Workers takes at most 100 values at once.
  for (let i = 0; i < first.length; i += 50) {
    const some = first.slice(i, i + 50);
    const rows = await db
      .prepare(
        `SELECT code, body FROM theme_codes WHERE code IN (${some.map(() => "?").join(", ")})`,
      )
      .bind(...some)
      .all<{ code: string; body: string }>();
    for (const row of rows.results) known.set(row.code, row.body);
  }
  const out: string[] = [];
  for (const [i, { theme, ownerId }] of list.entries())
    out.push(
      known.get(first[i]) === bodies[i]
        ? first[i]
        : await codeOf(theme, ownerId),
    );
  return out;
}

export type PublishedRow = {
  id: string;
  owner_id: string;
  body: string;
  version: number;
  published_at: string;
};
export const publishedColumns = "id, owner_id, body, version, published_at";
/** Published themes as the site and the apps read them. */
export async function toPublished(
  rows: PublishedRow[],
): Promise<PublishedTheme[]> {
  const themes = rows.map((row) => ({
    theme: parseTheme(JSON.parse(row.body)),
    ownerId: row.owner_id,
  }));
  const codes = await codesOf(themes);
  return rows.map((row, i) => ({
    id: row.id,
    theme: themes[i].theme,
    version: row.version,
    publishedAt: row.published_at,
    code: codes[i],
  }));
}
