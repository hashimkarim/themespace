import {
  apiFailure,
  database,
  readTheme,
  requireOwner,
} from "@/lib/store";
import {
  publishedColumns,
  toPublished,
  type PublishedRow,
} from "@/lib/theme-codes";
export const dynamic = "force-dynamic";
/** The newest published themes; `?q=` looks through names and authors. */
export async function GET(request: Request) {
  try {
    const db = await database(),
      query = new URL(request.url).searchParams.get("q")?.trim().slice(0, 80);
    const rows = await (
      query
        ? db
            .prepare(
              // Not LIKE: Workers refuse patterns over 50 bytes.
              `SELECT ${publishedColumns} FROM published_themes WHERE instr(lower(json_extract(body, '$.name')), lower(?)) OR instr(lower(json_extract(body, '$.author')), lower(?)) ORDER BY published_at DESC LIMIT 100`,
            )
            .bind(query, query)
        : db.prepare(
            `SELECT ${publishedColumns} FROM published_themes ORDER BY published_at DESC LIMIT 100`,
          )
    ).all<PublishedRow>();
    return Response.json(
      { themes: await toPublished(rows.results) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiFailure(error);
  }
}
export async function POST(request: Request) {
  try {
    const user = await requireOwner(request),
      theme = await readTheme(request),
      db = await database();
    const id = crypto.randomUUID(),
      now = new Date().toISOString();
    const row = await db
      .prepare(
        "INSERT INTO published_themes (id, owner_id, source_id, body, version, published_at) SELECT ?, ?, ?, ?, COALESCE(MAX(version), 0) + 1, ? FROM published_themes WHERE owner_id = ? AND source_id = ? RETURNING id, owner_id, body, version, published_at",
      )
      .bind(
        id,
        user.userId,
        theme.id,
        JSON.stringify(theme),
        now,
        user.userId,
        theme.id,
      )
      .first<PublishedRow>();
    if (!row) throw new Error("Could not publish theme.");
    const [entry] = await toPublished([row]);
    return Response.json(entry, { status: 201 });
  } catch (error) {
    return apiFailure(error);
  }
}
