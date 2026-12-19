import { headers } from "next/headers";
import { getRuntimeConfig } from "@/db";
import { randomCode, readCode, type Access, type Sharing } from "./codes";
import { shippedCodes } from "./shipped-codes";
import { ApiError, database, type PublishedTheme } from "./store";
import { parseTheme, type Theme } from "./theme";

/*
 * Who a code opens for. The rules are in
 * specs/themespace-everywhere/slices/10-codes-and-library.md.
 */
type Row = {
  code: string;
  owner_id: string;
  item_id: string;
  access: Access;
  body: string | null;
};

const read = (body: string) => parseTheme(JSON.parse(body));

const misses = new Map<string, number[]>();
/** Slows down anyone trying codes to see what opens. */
async function countMisses() {
  const sent = await headers();
  const address = getRuntimeConfig()
    .ipAddressHeaders.map((name) => sent.get(name))
    .find(Boolean);
  const since = Date.now() - 60_000;
  for (const [key, times] of misses)
    if (times.at(-1)! < since) misses.delete(key);
  const recent = (address ? misses.get(address) : [])?.filter((t) => t > since);
  if (recent && recent.length >= 30)
    throw new ApiError("Too many wrong codes. Try again in a minute.", 429);
  return () => {
    if (address) misses.set(address, [...(recent ?? []), Date.now()]);
  };
}

/** The theme a code opens for this person, or for anyone when there's none. */
export async function themeByCode(
  text: string,
  userId?: string,
): Promise<{
  code: string;
  theme: Theme;
  access: Access;
  mine: boolean;
} | null> {
  const code = readCode(text);
  if (!code) return null;
  const shipped = (await shippedCodes()).get(code);
  if (shipped) return { code, theme: shipped, access: "public", mine: false };
  const miss = await countMisses();
  const db = await database();
  const row = await db
    .prepare("SELECT * FROM theme_sharing WHERE code = ?")
    .bind(code)
    .first<Row>();
  const mine = !!row && row.owner_id === userId;
  let body = row && row.access !== "private" ? row.body : null;
  if (row && mine && row.access === "private")
    body =
      (
        await db
          .prepare(
            "SELECT body FROM library_items WHERE owner_id = ? AND kind = 'theme' AND item_id = ?",
          )
          .bind(row.owner_id, row.item_id)
          .first<{ body: string }>()
      )?.body ?? null;
  if (!row || !body) {
    miss();
    return null;
  }
  return { code, theme: read(body), access: row.access, mine };
}

/** A theme's row, made now if it has none. One published before codes is public. */
async function rowOf(ownerId: string, itemId: string): Promise<Row> {
  const db = await database(),
    shipped = await shippedCodes();
  const find = () =>
    db
      .prepare("SELECT * FROM theme_sharing WHERE owner_id = ? AND item_id = ?")
      .bind(ownerId, itemId)
      .first<Row>();
  const published = `FROM published_themes WHERE owner_id = ? AND source_id = ?`;
  for (let attempt = 0; attempt < 20; attempt++) {
    const row = await find();
    if (row) return row;
    const code = randomCode();
    if (shipped.has(code)) continue;
    // Ignored when the code is taken, or another request got here first.
    await db
      .prepare(
        `INSERT OR IGNORE INTO theme_sharing (code, owner_id, item_id, access, body) SELECT ?, ?, ?, CASE WHEN EXISTS (SELECT 1 ${published}) THEN 'public' ELSE 'private' END, (SELECT body ${published} ORDER BY version DESC LIMIT 1)`,
      )
      .bind(code, ownerId, itemId, ownerId, itemId, ownerId, itemId)
      .run();
  }
  const row = await find();
  if (row) return row;
  throw new ApiError("Couldn't make a code for this theme. Try again.", 503);
}

const toSharing = (row: Row, saved: string): Sharing => ({
  code: row.code,
  access: row.access,
  changed: row.access !== "private" && row.body !== saved,
});

/** How each of a person's saved themes is shared. */
export async function sharingOf(
  ownerId: string,
  saved: { id: string; body: string }[],
): Promise<Map<string, Sharing>> {
  const db = await database();
  const rows = await db
    .prepare("SELECT * FROM theme_sharing WHERE owner_id = ?")
    .bind(ownerId)
    .all<Row>();
  const known = new Map(rows.results.map((row) => [row.item_id, row]));
  const out = new Map<string, Sharing>();
  for (const { id, body } of saved)
    out.set(id, toSharing(known.get(id) ?? (await rowOf(ownerId, id)), body));
  return out;
}

/** Sets who can open a saved theme, and shares it as it is now. */
export async function share(
  ownerId: string,
  itemId: string,
  access: Access,
): Promise<Sharing> {
  const db = await database();
  const saved = await db
    .prepare(
      "SELECT body FROM library_items WHERE owner_id = ? AND kind = 'theme' AND item_id = ?",
    )
    .bind(ownerId, itemId)
    .first<{ body: string }>();
  if (!saved) throw new ApiError("Save this theme first.", 404);
  if (access === "public") await publish(ownerId, read(saved.body));
  else await setAccess(ownerId, itemId, access, saved.body);
  return toSharing(await rowOf(ownerId, itemId), saved.body);
}

async function setAccess(
  ownerId: string,
  itemId: string,
  access: Access,
  body: string,
) {
  await rowOf(ownerId, itemId);
  await (
    await database()
  )
    .prepare(
      "UPDATE theme_sharing SET access = ?, body = ? WHERE owner_id = ? AND item_id = ?",
    )
    .bind(access, access === "private" ? null : body, ownerId, itemId)
    .run();
}

/** Closes a deleted theme to everyone. Saving it again brings its code back. */
export const unshare = (ownerId: string, itemId: string) =>
  setAccess(ownerId, itemId, "private", "");

/** Makes a theme public, with a new version unless the last one is the same. */
export async function publish(
  ownerId: string,
  theme: Theme,
): Promise<PublishedTheme> {
  const db = await database(),
    body = JSON.stringify(theme);
  const last = await db
    .prepare(
      `SELECT ${publishedColumns} FROM published_themes p WHERE owner_id = ? AND source_id = ? ORDER BY version DESC LIMIT 1`,
    )
    .bind(ownerId, theme.id)
    .first<PublishedRow>();
  const row =
    last?.body === body
      ? last
      : await db
          .prepare(
            "INSERT INTO published_themes (id, owner_id, source_id, body, version, published_at) SELECT ?, ?, ?, ?, COALESCE(MAX(version), 0) + 1, ? FROM published_themes WHERE owner_id = ? AND source_id = ? RETURNING id, owner_id, source_id, body, version, published_at",
          )
          .bind(
            crypto.randomUUID(),
            ownerId,
            theme.id,
            body,
            new Date().toISOString(),
            ownerId,
            theme.id,
          )
          .first<PublishedRow>();
  if (!row) throw new Error("Could not publish theme.");
  await setAccess(ownerId, theme.id, "public", body);
  return (await toPublished([row]))[0];
}

export type PublishedRow = {
  id: string;
  owner_id: string;
  source_id: string;
  body: string;
  version: number;
  published_at: string;
  code?: string | null;
};
/** For `published_themes p`. */
export const publishedColumns =
  "p.id, p.owner_id, p.source_id, p.body, p.version, p.published_at, (SELECT code FROM theme_sharing s WHERE s.owner_id = p.owner_id AND s.item_id = p.source_id) AS code";
/** For `published_themes p`: leaves out themes that are no longer public. */
export const stillPublic =
  "NOT EXISTS (SELECT 1 FROM theme_sharing s WHERE s.owner_id = p.owner_id AND s.item_id = p.source_id AND s.access <> 'public')";

/** Published themes as the site and the apps read them. */
export async function toPublished(
  rows: PublishedRow[],
): Promise<PublishedTheme[]> {
  const out: PublishedTheme[] = [];
  for (const row of rows)
    out.push({
      id: row.id,
      theme: read(row.body),
      version: row.version,
      publishedAt: row.published_at,
      code: row.code ?? (await rowOf(row.owner_id, row.source_id)).code,
    });
  return out;
}
