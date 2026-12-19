import { apiFailure, database } from "@/lib/store";
import {
  publishedColumns,
  stillPublic,
  toPublished,
  type PublishedRow,
} from "@/lib/theme-codes";
export const dynamic = "force-dynamic";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params,
      db = await database();
    const row = await db
      .prepare(
        `SELECT ${publishedColumns} FROM published_themes p WHERE p.id = ? AND ${stillPublic}`,
      )
      .bind(id)
      .first<PublishedRow>();
    if (!row)
      return Response.json(
        { error: "This theme could not be found." },
        { status: 404 },
      );
    return Response.json((await toPublished([row]))[0]);
  } catch (error) {
    return apiFailure(error);
  }
}
