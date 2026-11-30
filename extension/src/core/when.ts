import type { When } from "../shared/messages";

const minutes = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};

/** Whether it's night: the system's dark setting, or the clock. */
export function isNight(when: When, systemDark: boolean, now: Date) {
  if (when.by === "system") return systemDark;
  const at = now.getHours() * 60 + now.getMinutes();
  const day = minutes(when.day),
    night = minutes(when.night);
  return day < night ? at < day || at >= night : at >= night && at < day;
}

/** When the clock next turns day or night; null when it isn't by the clock. */
export function nextTurn(when: When, now: Date): Date | null {
  if (when.by === "system") return null;
  const turns = [when.day, when.night].flatMap((time) =>
    [0, 1].map((days) => {
      const m = minutes(time);
      return new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + days,
        Math.floor(m / 60),
        m % 60,
      );
    }),
  );
  return turns
    .filter((t) => t > now)
    .sort((a, b) => a.getTime() - b.getTime())[0];
}

/** The first color a page paints, so a themed page doesn't flash its own. */
export type Paint = { background: string; foreground: string };
export type EarlyPaint = { night: Paint; day: Paint; when: When | null };
export type Early = {
  sites: Record<string, EarlyPaint>;
  everywhere: EarlyPaint | null;
  except: string[];
};
