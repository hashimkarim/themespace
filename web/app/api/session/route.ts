import {
  bearerToken,
  endTokenSession,
  getAccountUser,
  getTokenUser,
} from "@/lib/auth";
export const dynamic = "force-dynamic";
const noStore = { headers: { "Cache-Control": "no-store" } };

/** Whose account this is, for a browser or a signed-in device. */
export async function GET(request: Request) {
  const token = bearerToken(request);
  const user = !request.headers.has("authorization")
    ? await getAccountUser()
    : token
      ? await getTokenUser(token)
      : null;
  return Response.json({ user }, noStore);
}

/** Signs a device out. Browsers sign out through Better Auth. */
export async function DELETE(request: Request) {
  const token = bearerToken(request);
  if (!token)
    return Response.json({ error: "Send the device's token." }, { status: 401 });
  await endTokenSession(token);
  return Response.json({ ok: true }, noStore);
}
