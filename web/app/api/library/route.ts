import { apiFailure, database, requireLibraryReader } from "@/lib/store";
import { sharingOf } from "@/lib/theme-codes";
import { parseLibraryItem, type LibraryKind } from "@/lib/library";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const user = await requireLibraryReader(request),
      db = await database();
    const rows = await db
      .prepare(
        "SELECT kind, item_id, body, revision FROM library_items WHERE owner_id = ? ORDER BY updated_at DESC",
      )
      .bind(user.userId)
      .all<{
        kind: LibraryKind;
        item_id: string;
        body: string;
        revision: number;
      }>();
    const sharing = await sharingOf(
      user.userId,
      rows.results
        .filter((row) => row.kind === "theme")
        .map((row) => ({ id: row.item_id, body: row.body })),
    );
    const items = rows.results.flatMap((row) => {
      try {
        return [
          {
            kind: row.kind,
            id: row.item_id,
            item: parseLibraryItem(row.kind, JSON.parse(row.body)),
            revision: row.revision,
            ...(row.kind === "theme" && { sharing: sharing.get(row.item_id) }),
          },
        ];
      } catch {
        return [];
      }
    });
    return Response.json(
      { owner: user.userId, items },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiFailure(error);
  }
}
