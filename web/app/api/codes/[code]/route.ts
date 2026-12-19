import { bearerToken, getAccountUser, getTokenUser } from "@/lib/auth";
import { apiFailure, forAnySite } from "@/lib/store";
import { themeByCode } from "@/lib/theme-codes";
export const dynamic = "force-dynamic";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  try {
    const token = bearerToken(request);
    // An ended sign-in still opens what anyone can.
    const user = token ? await getTokenUser(token) : await getAccountUser();
    const found = await themeByCode((await params).code, user?.id);
    const headers = { "Cache-Control": "private, no-store" };
    const answer = found
      ? Response.json(found, { headers })
      : Response.json(
          {
            error: user
              ? "No theme has that code, or it's private."
              : "No theme has that code, or it's private. Sign in if it's yours.",
          },
          { status: 404, headers },
        );
    return forAnySite(answer);
  } catch (error) {
    return forAnySite(apiFailure(error));
  }
}
