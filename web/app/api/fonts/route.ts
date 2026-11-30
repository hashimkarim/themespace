import {
  apiFailure,
  database,
  readJson,
  requireOwner,
  valid,
} from "@/lib/store";
import { parseFontPack, type PublishedFontPack } from "@/lib/fonts";
export const dynamic = "force-dynamic";
type Row = { id: string; body: string; version: number; published_at: string };
const toPublished = (row: Row): PublishedFontPack => ({
  id: row.id,
  pack: parseFontPack(JSON.parse(row.body)),
  version: row.version,
  publishedAt: row.published_at,
});
export async function GET() {
  try {
    const db = await database();
    const rows = await db
      .prepare(
        "SELECT id, body, version, published_at FROM published_fonts ORDER BY published_at DESC LIMIT 100",
      )
      .all<Row>();
    return Response.json(
      { packs: rows.results.map(toPublished) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiFailure(error);
  }
}
/** Published packs never change; publishing again adds a version. */
export async function POST(request: Request) {
  try {
    const user = await requireOwner(request),
      raw = await readJson(request),
      pack = valid(() => parseFontPack(raw)),
      db = await database();
    const row = await db
      .prepare(
        "INSERT INTO published_fonts (id, owner_id, source_id, body, version, published_at) SELECT ?, ?, ?, ?, COALESCE(MAX(version), 0) + 1, ? FROM published_fonts WHERE owner_id = ? AND source_id = ? RETURNING id, body, version, published_at",
      )
      .bind(
        crypto.randomUUID(),
        user.userId,
        pack.id,
        JSON.stringify(pack),
        new Date().toISOString(),
        user.userId,
        pack.id,
      )
      .first<Row>();
    if (!row) throw new Error("Could not publish font pack.");
    return Response.json(toPublished(row), { status: 201 });
  } catch (error) {
    return apiFailure(error);
  }
}
