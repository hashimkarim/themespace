import { getStorage } from "@/db";
import { bearerToken, getAccountUser, getTokenUser } from "./auth";
import { parseTheme, type Theme } from "./theme";
import { targets } from "./targets";

export type PublishedTheme = {
  id: string;
  theme: Theme;
  version: number;
  publishedAt: string;
  code: string;
};
let initialization: Promise<unknown> | undefined;
export async function database() {
  const db = getStorage();
  initialization ??= db
    .batch([
      "CREATE TABLE IF NOT EXISTS theme_drafts (owner_id TEXT PRIMARY KEY NOT NULL, body TEXT NOT NULL, updated_at TEXT NOT NULL)",
      "CREATE TABLE IF NOT EXISTS published_themes (id TEXT PRIMARY KEY NOT NULL, owner_id TEXT NOT NULL, source_id TEXT NOT NULL, body TEXT NOT NULL, version INTEGER NOT NULL, published_at TEXT NOT NULL)",
      "CREATE INDEX IF NOT EXISTS idx_themes_published_at ON published_themes(published_at)",
      "CREATE UNIQUE INDEX IF NOT EXISTS idx_themes_owner_source_version ON published_themes(owner_id, source_id, version)",
      "CREATE TABLE IF NOT EXISTS theme_sharing (code TEXT PRIMARY KEY NOT NULL, owner_id TEXT NOT NULL, item_id TEXT NOT NULL, access TEXT NOT NULL, body TEXT)",
      "CREATE UNIQUE INDEX IF NOT EXISTS idx_sharing_owner_item ON theme_sharing(owner_id, item_id)",
      "CREATE TABLE IF NOT EXISTS library_items (owner_id TEXT NOT NULL, kind TEXT NOT NULL, item_id TEXT NOT NULL, body TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (owner_id, kind, item_id))",
      "CREATE TABLE IF NOT EXISTS published_fonts (id TEXT PRIMARY KEY NOT NULL, owner_id TEXT NOT NULL, source_id TEXT NOT NULL, body TEXT NOT NULL, version INTEGER NOT NULL, published_at TEXT NOT NULL)",
      "CREATE INDEX IF NOT EXISTS idx_fonts_published_at ON published_fonts(published_at)",
      "CREATE UNIQUE INDEX IF NOT EXISTS idx_fonts_owner_source_version ON published_fonts(owner_id, source_id, version)",
    ])
    .catch((error) => {
      initialization = undefined;
      throw error;
    });
  await initialization;
  return db;
}
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function requireOwner(request?: Request) {
  if (request) {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin)
      throw new ApiError("This request must come from ThemeSpace.", 403);
  }
  const user = await getAccountUser();
  if (!user) throw new ApiError("Sign in to save or publish your theme.", 401);
  const expectedOwner = request?.headers.get("x-themespace-owner");
  if (expectedOwner && expectedOwner !== user.id)
    throw new ApiError(
      "Your account changed in another tab. Reload before saving.",
      409,
    );
  return { ...user, userId: user.id };
}
/** Reading the library also works with a signed-in device's token. */
export async function requireLibraryReader(request: Request) {
  if (!request.headers.has("authorization")) return requireOwner();
  const token = bearerToken(request);
  const user = token && (await getTokenUser(token));
  if (!user) throw new ApiError("Sign in again: themespace login", 401);
  return { ...user, userId: user.id };
}
/**
 * The library also accepts ThemeSpace Companion, whose requests carry the
 * browser's extension origin. A web page can't send that origin, and the
 * custom header can't be added across sites without a preflight this server
 * never answers. The signed-in account must be named, so a device never writes
 * one person's presets into another's account. Drafts and publishing stay
 * same-origin only.
 */
export async function requireLibraryOwner(request: Request) {
  const origin = request.headers.get("origin");
  const extension = /^(chrome|moz)-extension:\/\/[a-z0-9-]+$/i.test(
    origin ?? "",
  );
  if (!extension) return requireOwner(request);
  if (
    request.headers.get("x-themespace-companion") !== "1" ||
    !request.headers.get("x-themespace-owner")
  )
    throw new ApiError("This request must come from ThemeSpace.", 403);
  const user = await getAccountUser();
  if (!user) throw new ApiError("Sign in to sync your presets.", 401);
  if (request.headers.get("x-themespace-owner") !== user.id)
    throw new ApiError("Your account changed. Sync again.", 409);
  return { ...user, userId: user.id };
}
export async function readJson(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError("Choose a theme to save.", 400);
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    total += next.value.length;
    if (total > 65_536) {
      await reader.cancel();
      throw new ApiError("Theme files must be under 64 KB.", 413);
    }
    chunks.push(next.value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new ApiError("That file isn't valid JSON.", 400);
  }
}
/** Run a parser, reporting its message to the person who sent the data. */
export function valid<T>(parse: () => T): T {
  try {
    return parse();
  } catch (error) {
    throw new ApiError(
      error instanceof Error ? error.message : "Invalid file.",
      400,
    );
  }
}
export function checkTargets(theme: Theme) {
  if (
    theme.targets.some(
      (id) => !targets.some((t) => t.id === id && t.status === "export"),
    )
  )
    throw new ApiError(
      "One of the selected export targets is unavailable.",
      400,
    );
  return theme;
}
export async function readTheme(request: Request) {
  const raw = await readJson(request);
  return checkTargets(valid(() => parseTheme(raw)));
}
/**
 * Lets pages on other sites read an answer, for the theme panels in people's
 * apps. Browsers keep cookies out of it, so it only ever shows what anyone can see.
 */
export function forAnySite(response: Response) {
  response.headers.set("Access-Control-Allow-Origin", "*");
  return response;
}
export function apiFailure(error: unknown) {
  if (error instanceof ApiError)
    return Response.json({ error: error.message }, { status: error.status });
  console.error(
    "ThemeSpace storage request failed:",
    error instanceof Error ? error.message : error,
  );
  return Response.json(
    {
      error:
        "Could not reach theme storage. Your current edits are still open; please try again.",
    },
    { status: 503 },
  );
}
