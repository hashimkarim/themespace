import { readCode, showCode } from "../../../web/lib/codes";
import { parseTheme, type Theme } from "../../../web/lib/theme";

export const defaultServer = "https://themespace.app";
/** A theme and the code that stands for it. */
export type Found = { theme: Theme; code: string };

const unreadable = () =>
  new Error("ThemeSpace sent something this app can't read. Try updating it.");

/** What the server answered, or null for "not found". */
async function get(server: string, path: string, signal?: AbortSignal): Promise<unknown> {
  let response: Response;
  try {
    const limit = AbortSignal.timeout(15_000);
    response = await fetch(server.replace(/\/+$/, "") + path, {
      credentials: "omit",
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error("Couldn't reach ThemeSpace. Check your connection and try again.");
  }
  if (response.status === 404) return null;
  if (!response.ok)
    throw new Error("ThemeSpace couldn't answer just now. Try again in a minute.");
  return response.json().catch(() => {
    throw unreadable();
  });
}
function found(entry: unknown): Found | null {
  const { theme, code } = (entry ?? {}) as { theme?: unknown; code?: unknown };
  const read = typeof code === "string" ? readCode(code) : null;
  try {
    return read ? { theme: parseTheme(theme), code: read } : null;
  } catch {
    return null;
  }
}

/** The theme a code stands for. */
export async function lookUp(code: string, server = defaultServer): Promise<Found> {
  const answer = await get(server, `/api/codes/${code}`);
  if (!answer)
    throw new Error(`No theme has the code ${showCode(code)}, or it's private.`);
  const theme = found(answer);
  if (!theme) throw unreadable();
  return theme;
}

/** The newest published themes that match a search, or the newest of all. */
export async function explore(
  query: string,
  server = defaultServer,
  signal?: AbortSignal,
): Promise<Found[]> {
  const wanted = query.trim();
  const path = "/api/themes" + (wanted && `?q=${encodeURIComponent(wanted)}`);
  const { themes } = ((await get(server, path, signal)) ?? {}) as { themes?: unknown };
  if (!Array.isArray(themes)) throw unreadable();
  // One this version can't read doesn't hide the rest.
  return themes.map(found).filter((f) => f !== null);
}
