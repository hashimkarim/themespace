import { apiFailure, readTheme, requireOwner } from "@/lib/store";
import { codeOf } from "@/lib/theme-codes";
export const dynamic = "force-dynamic";
/** A code for a theme that needn't be published. Anyone with it can open it. */
export async function POST(request: Request) {
  try {
    const user = await requireOwner(request),
      theme = await readTheme(request);
    return Response.json({ code: await codeOf(theme, user.userId) });
  } catch (error) {
    return apiFailure(error);
  }
}
