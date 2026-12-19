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

/** Nothing opens with this code, unless it's private and the person owns it. */
export class NoTheme extends Error {
  constructor(readonly code: string) {
    super(`No theme has the code ${showCode(code)}, or it's private.`);
  }
}

/** The theme a code stands for. */
export async function lookUp(code: string, server = defaultServer): Promise<Found> {
  const answer = await get(server, `/api/codes/${code}`);
  if (!answer) throw new NoTheme(code);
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

/** Whether ThemeSpace can hand this page a private theme. It can't in other shells. */
export const canOpenPrivate = () =>
  typeof location !== "undefined" && /^https?:$/.test(location.protocol);

/**
 * Asks the person to hand over one of their private themes, in a ThemeSpace
 * window. Null when they closed it. Call it straight from a click, or the browser
 * blocks the window.
 */
export function openPrivate(
  code: string,
  server = defaultServer,
  signal?: AbortSignal,
): Promise<Found | null> {
  const there = new URL(server);
  const page = new URL(`${server.replace(/\/+$/, "")}/open/${code}`);
  page.searchParams.set("to", location.origin);
  const opened = window.open(page, "_blank", "popup,width=520,height=680");
  if (!opened)
    return Promise.reject(
      new Error("The ThemeSpace window was blocked. Allow pop-ups for this page and try again."),
    );
  return new Promise((resolve, reject) => {
    let closed = 0;
    const watch = setInterval(() => {
      // The theme may arrive just after the window closes.
      if (opened.closed && ++closed > 2) done(() => resolve(null));
    }, 300);
    const listen = (event: MessageEvent) => {
      if (event.source !== opened || event.origin !== there.origin) return;
      if (event.data?.type !== "themespace:theme") return;
      const theme = found(event.data);
      if (theme?.code === code) done(() => resolve(theme));
      else done(() => reject(unreadable()));
    };
    const stop = () => {
      opened.close();
      done(() => resolve(null));
    };
    function done(settle: () => void) {
      clearInterval(watch);
      window.removeEventListener("message", listen);
      signal?.removeEventListener("abort", stop);
      settle();
    }
    window.addEventListener("message", listen);
    signal?.addEventListener("abort", stop);
  });
}
