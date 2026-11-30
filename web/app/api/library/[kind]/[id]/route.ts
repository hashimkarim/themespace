import {
  ApiError,
  apiFailure,
  checkTargets,
  database,
  readJson,
  requireLibraryOwner,
  valid,
} from "@/lib/store";
import { parseLibraryItem, type LibraryKind } from "@/lib/library";
import type { Theme } from "@/lib/theme";
export const dynamic = "force-dynamic";
const LIMIT = 200;
type Context = { params: Promise<{ kind: string; id: string }> };
async function address({ params }: Context) {
  const { kind, id } = await params;
  if (
    (kind !== "theme" && kind !== "fonts") ||
    !/^[a-z0-9-]{1,100}$/.test(id)
  )
    throw new ApiError("This preset could not be found.", 404);
  return { kind: kind as LibraryKind, id };
}
/** Save over exactly the revision the sender last saw, or create when there is none. */
export async function PUT(request: Request, context: Context) {
  try {
    const user = await requireLibraryOwner(request),
      { kind, id } = await address(context),
      raw = (await readJson(request)) as {
        item?: unknown;
        revision?: unknown;
      } | null,
      db = await database(),
      now = new Date().toISOString();
    const item = valid(() => parseLibraryItem(kind, raw?.item));
    if (item.id !== id) throw new ApiError("The preset ID doesn't match.", 400);
    if (kind === "theme") checkTargets(item as Theme);
    const revision =
      typeof raw?.revision === "number" ? raw.revision : null;
    const row =
      revision === null
        ? await db
            .prepare(
              "INSERT INTO library_items (owner_id, kind, item_id, body, revision, updated_at) SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM library_items WHERE owner_id = ?) < ? ON CONFLICT(owner_id, kind, item_id) DO NOTHING RETURNING revision",
            )
            .bind(
              user.userId,
              kind,
              id,
              JSON.stringify(item),
              // Starts at the clock, so a preset deleted and made again never
              // repeats a revision another device remembers.
              Date.now(),
              now,
              user.userId,
              LIMIT,
            )
            .first<{ revision: number }>()
        : await db
            .prepare(
              "UPDATE library_items SET body = ?, revision = revision + 1, updated_at = ? WHERE owner_id = ? AND kind = ? AND item_id = ? AND revision = ? RETURNING revision",
            )
            .bind(
              JSON.stringify(item),
              now,
              user.userId,
              kind,
              id,
              revision,
            )
            .first<{ revision: number }>();
    if (!row) {
      const count = await db
        .prepare("SELECT COUNT(*) AS n FROM library_items WHERE owner_id = ?")
        .bind(user.userId)
        .first<{ n: number }>();
      if (revision === null && (count?.n ?? 0) >= LIMIT)
        throw new ApiError(
          `You can keep ${LIMIT} presets. Delete one to make room.`,
          409,
        );
      throw new ApiError("This preset changed somewhere else.", 409);
    }
    return Response.json({ revision: row.revision });
  } catch (error) {
    return apiFailure(error);
  }
}
export async function DELETE(request: Request, context: Context) {
  try {
    const user = await requireLibraryOwner(request),
      { kind, id } = await address(context),
      revision = Number(new URL(request.url).searchParams.get("revision")),
      db = await database();
    const row = await db
      .prepare(
        "DELETE FROM library_items WHERE owner_id = ? AND kind = ? AND item_id = ? AND revision = ? RETURNING revision",
      )
      .bind(user.userId, kind, id, revision)
      .first<{ revision: number }>();
    if (!row)
      throw new ApiError("This preset changed somewhere else.", 409);
    return Response.json({ deleted: true });
  } catch (error) {
    return apiFailure(error);
  }
}
