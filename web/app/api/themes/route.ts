import {
  apiFailure,
  database,
  forAnySite,
  readTheme,
  requireOwner,
} from "@/lib/store";
import {
  publish,
  publishedColumns,
  stillPublic,
  toPublished,
  type PublishedRow,
} from "@/lib/theme-codes";
export const dynamic = "force-dynamic";
const listed = `SELECT ${publishedColumns} FROM published_themes p WHERE ${stillPublic} AND NOT EXISTS (SELECT 1 FROM published_themes n WHERE n.owner_id = p.owner_id AND n.source_id = p.source_id AND n.version > p.version)`;
/** The newest version of each public theme; `?q=` looks through names and authors. */
export async function GET(request: Request) {
  try {
    const db = await database(),
      query = new URL(request.url).searchParams.get("q")?.trim().slice(0, 80);
    const rows = await (
      query
        ? db
            .prepare(
              // Not LIKE: Workers refuse patterns over 50 bytes.
              `${listed} AND (instr(lower(json_extract(p.body, '$.name')), lower(?)) OR instr(lower(json_extract(p.body, '$.author')), lower(?))) ORDER BY p.published_at DESC LIMIT 100`,
            )
            .bind(query, query)
        : db.prepare(`${listed} ORDER BY p.published_at DESC LIMIT 100`)
    ).all<PublishedRow>();
    return forAnySite(
      Response.json(
        { themes: await toPublished(rows.results) },
        { headers: { "Cache-Control": "no-store" } },
      ),
    );
  } catch (error) {
    return forAnySite(apiFailure(error));
  }
}
export async function POST(request: Request) {
  try {
    const user = await requireOwner(request),
      theme = await readTheme(request);
    return Response.json(await publish(user.userId, theme), { status: 201 });
  } catch (error) {
    return apiFailure(error);
  }
}
