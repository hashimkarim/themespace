import keptCodes from "../data/kept-codes.json";
import { canonical, codeFor } from "./codes";
import type { Theme } from "./theme";

/** Codes released before a theme was corrected. They stay the theme's code. */
const kept: Record<string, string | undefined> = keptCodes;

/** A shipped theme's code, worked out from that theme alone. */
export const shippedCode = async (theme: Theme) =>
  kept[theme.id] ?? codeFor(canonical(theme));
