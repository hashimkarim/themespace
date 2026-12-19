import { apiFailure } from "@/lib/store";
import { themeByCode } from "@/lib/theme-codes";
export const dynamic = "force-dynamic";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  try {
    const found = await themeByCode((await params).code);
    return found
      ? Response.json(found)
      : Response.json({ error: "No theme has that code." }, { status: 404 });
  } catch (error) {
    return apiFailure(error);
  }
}
