import { parseTheme, resolve, type Appearance, type Theme } from "../../../web/lib/theme";
import type {
  AppearanceChoice,
  DayNight,
  Everywhere,
  SavedTheme,
  SiteAssignment,
  ThemeRef,
} from "../shared/messages";

import { isNight, type EarlyPaint, type Paint } from "./when";

export { isNight, nextTurn, type Early } from "./when";

/*
 * What a page should show. A look names a theme, or Day & night, which stands
 * for one of two themes depending on the moment.
 */

const isTime = (value: unknown): value is string =>
  typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** Day & night becomes the theme of the moment; any other look is itself. */
export function settle(
  look: SiteAssignment,
  pair: DayNight | null | undefined,
  systemDark: boolean,
  now = new Date(),
): SiteAssignment {
  if (look.ref.kind !== "daynight") return look;
  if (!pair)
    return {
      ref: { kind: "public", id: look.theme.id },
      theme: look.theme,
      appearance: look.appearance,
    };
  const night = isNight(pair.when, systemDark, now);
  const { ref, theme } = night ? pair.night : pair.day;
  return { ref, theme, appearance: night ? "dark" : "light" };
}

export function parseRef(raw: unknown, theme: Theme): ThemeRef {
  const ref = raw as { kind?: unknown; id?: unknown } | null;
  if (ref?.kind === "studio" || ref?.kind === "daynight")
    return { kind: ref.kind };
  if (
    (ref?.kind === "public" || ref?.kind === "picked") &&
    typeof ref.id === "string" &&
    ref.id.length <= 200
  )
    return { kind: ref.kind, id: ref.id };
  return { kind: "picked", id: theme.id };
}
export function parseLook(raw: unknown): SiteAssignment {
  const look = raw as { ref?: unknown; theme?: unknown; appearance?: unknown };
  const theme = parseTheme(look?.theme);
  const appearance: AppearanceChoice =
    look.appearance === "dark" || look.appearance === "light"
      ? look.appearance
      : "auto";
  return { ref: parseRef(look.ref, theme), theme, appearance };
}
function parseSaved(raw: unknown): SavedTheme {
  const { ref, theme } = parseLook(raw);
  // Day & night can't be one of its own halves.
  return {
    ref: ref.kind === "daynight" ? { kind: "picked", id: theme.id } : ref,
    theme,
  };
}
export function parseDayNight(raw: unknown): DayNight {
  const pair = raw as Partial<Record<keyof DayNight, unknown>>;
  const when = pair?.when as Partial<Record<string, unknown>> | undefined;
  return {
    day: parseSaved(pair?.day),
    night: parseSaved(pair?.night),
    when:
      when?.by === "hours" &&
      isTime(when.day) &&
      isTime(when.night) &&
      when.day !== when.night
        ? { by: "hours", day: when.day, night: when.night }
        : { by: "system" },
  };
}
export function parseEverywhere(raw: unknown): Everywhere {
  const { except } = raw as { except?: unknown };
  return {
    ...parseLook(raw),
    except: Array.isArray(except)
      ? except.filter((o): o is string => {
          try {
            return typeof o === "string" && new URL(o).origin === o;
          } catch {
            return false;
          }
        })
      : [],
  };
}

const paint = (theme: Theme, appearance: AppearanceChoice): Paint => {
  const c = resolve(
    theme,
    appearance !== "auto" && theme.modes[appearance as Appearance]
      ? (appearance as Appearance)
      : theme.defaultAppearance,
  );
  return { background: c.background, foreground: c.foreground };
};
export function earlyPaint(
  look: SiteAssignment,
  pair: DayNight | null | undefined,
): EarlyPaint {
  if (look.ref.kind === "daynight" && pair)
    return {
      day: paint(pair.day.theme, "light"),
      night: paint(pair.night.theme, "dark"),
      when: pair.when,
    };
  const one = paint(look.theme, look.appearance);
  return { day: one, night: one, when: null };
}
