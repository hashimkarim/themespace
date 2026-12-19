import catalog from "../data/catalog.json";
import { canonical, codeFor } from "./codes";
import { shippedCode } from "./shipped-code";
import { presets, type Theme } from "./theme";

/** Every theme ThemeSpace ships: the starters, then the catalogue. */
export const shipped: Theme[] = [
  ...presets,
  ...(catalog as unknown as Theme[]),
];

/** Codes of the shipped themes, which the Rust crate carries too. */
let codes: Promise<Map<string, Theme>> | undefined;
export const shippedCodes = () =>
  (codes ??= (async () => {
    const found = new Map<string, Theme>();
    for (const theme of shipped) {
      const body = canonical(theme);
      let attempt = 0,
        code = await shippedCode(theme);
      while (found.has(code)) code = await codeFor(body, ++attempt);
      found.set(code, theme);
    }
    return found;
  })());
