import { accesses, type Access } from "@/lib/codes";
import { ApiError, apiFailure, readJson, requireOwner } from "@/lib/store";
import { share } from "@/lib/theme-codes";
export const dynamic = "force-dynamic";
/** Who can open one of your saved themes. Shares it as it's saved now. */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireOwner(request),
      { id } = await params,
      raw = (await readJson(request)) as { access?: unknown } | null;
    if (!accesses.includes(raw?.access as Access))
      throw new ApiError("Choose who can open this theme.", 400);
    return Response.json(await share(user.userId, id, raw!.access as Access));
  } catch (error) {
    return apiFailure(error);
  }
}
