import { resolve, type Appearance, type Theme } from "../../../web/lib/theme";
import {
  bareHsl,
  channels,
  distance,
  formatColor,
  invertLightness,
  lightness,
  mixHex,
  toHex,
} from "./color";
import type { Anchor, Channel, ScanResult } from "./scan";

export type StyleRemap = {
  /** Target control radius in px, or null when unchanged from the site. */
  radius: number | null;
  /** Target CSS values for discovered :root --*radius* custom properties. */
  radiusTokens: Record<string, string>;
  /** Target CSS font-family strings for sans and mono when changed from the site. */
  sans: string | null;
  mono: string | null;
  /** Target CSS values for discovered :root --*font* custom properties. */
  fontTokens: Record<string, string>;
  /** Shadow intensity (0 = flat/none), or null when unchanged. */
  shadow: number | null;
  /** Target CSS values for discovered :root --*shadow* custom properties. */
  shadowTokens: Record<string, string>;
  /** Motion scale (0 = reduced/no transitions), or null when unchanged. */
  motion: number | null;
};

export type Remap = {
  appearance: Appearance;
  /** New color for a site color used as a background, text, or border. */
  color: (hex: string, channel: Channel) => string;
  /** New values for the site's own known design tokens (hex). */
  tokens: Record<string, string>;
  /** New values for any other discovered :root CSS color custom properties (formatted CSS value + hex). */
  customTokens: Record<string, { value: string; hex: string }>;
  /** Non-color style overrides (radius, fonts, shadows, motion). */
  style: StyleRemap;
};

/** Pick the appearance to show: the requested one if the theme has it. */
export function appearanceFor(theme: Theme, requested?: Appearance | "auto") {
  if (requested && requested !== "auto" && theme.modes[requested])
    return requested;
  return theme.defaultAppearance;
}

/**
 * Move every site color relative to its nearest scanned anchor: the anchor
 * lands exactly on the theme's role color and nearby shades keep their
 * offset. When the appearance flips, offsets flip too, so a card slightly
 * darker than a light page becomes slightly lighter than a dark one.
 *
 * Applying a site's own scan to it is the identity.
 */
export function planRemap(
  scan: ScanResult,
  theme: Theme,
  requested?: Appearance | "auto",
): Remap {
  const appearance = appearanceFor(theme, requested);
  const target = resolve(theme, appearance);
  const flip = appearance !== scan.appearance ? -1 : 1;
  const shift = (role: string, from: string, base: string) => {
    const to = target[role];
    if (!to) return from;
    const t = channels(to),
      a = channels(base),
      c = channels(from);
    // Flip only the lightness of the offset; the tint keeps its direction,
    // so a bluish chip stays bluish instead of turning brown.
    const d = c.map((v, i) => v - a[i]);
    const grey = (d[0] + d[1] + d[2]) / 3;
    return toHex(t.map((v, i) => v + d[i] - grey + flip * grey));
  };
  const byChannel: Record<Channel, Anchor[]> = { bg: [], text: [], border: [] };
  for (const anchor of scan.anchors) byChannel[anchor.channel].push(anchor);
  // Borders without their own anchor follow the nearest surface.
  if (!byChannel.border.length) byChannel.border = byChannel.bg;
  const cache = new Map<string, string>();
  const color = (hex: string, channel: Channel) => {
    const key = channel + hex;
    const hit = cache.get(key);
    if (hit) return hit;
    const pool = byChannel[channel].length ? byChannel[channel] : scan.anchors;
    let out = hex;
    if (pool.length) {
      const nearest = pool.reduce((a, b) =>
        distance(b.color, hex) < distance(a.color, hex) ? b : a,
      );
      const shifted = shift(nearest.role, hex, nearest.color);
      // Colors no anchor explains (alerts, brand bands) keep their own hue;
      // only their lightness follows the appearance.
      const far = Math.max(
        0,
        Math.min(1, (distance(nearest.color, hex) - 60) / 90),
      );
      out = far
        ? mixHex(
            shifted,
            flip < 0 ? toSide(hex, channel, appearance) : hex,
            far,
          )
        : shifted;
    }
    cache.set(key, out);
    return out;
  };
  const tokens = Object.fromEntries(
    scan.tokens.map((t) => [t.name, shift(t.role, t.color, t.base)]),
  );
  const onAccentToken =
    /(?:^|[-_])(?:on[-_](?:accent|primary|brand)|(?:accent|primary)[-_](?:fg|foreground|text|ink)|btn[-_]primary[-_](?:fg|foreground|text))$/i;
  const accentFgAnchor = scan.theme.modes[scan.appearance]?.overrides?.accentForeground;
  const customTokens: Record<string, { value: string; hex: string }> = {};
  for (const t of scan.customTokens ?? []) {
    const next =
      onAccentToken.test(t.name) && accentFgAnchor && target.accentForeground
        ? shift("accentForeground", t.color, accentFgAnchor)
        : color(t.color, t.channel);
    // Leave unchanged custom properties untouched so applying a site's own scan is exact.
    if (next === t.color) continue;
    const value =
      t.format === "bare-hsl" && t.alpha >= 1
        ? bareHsl(next)
        : formatColor({ hex: next, alpha: t.alpha });
    customTokens[t.name] = { value, hex: next };
  }
  const styleTokens = scan.styleTokens ?? {
    radius: {},
    fonts: { sans: [], mono: [] },
    shadows: [],
  };
  const baseRadius = scan.theme.style.radius;
  const targetRadius =
    theme.style.radius !== baseRadius
      ? Math.max(0, Math.min(24, Math.round(theme.style.radius)))
      : null;
  const radiusTokens: Record<string, string> = {};
  if (targetRadius !== null) {
    for (const name of Object.keys(styleTokens.radius)) {
      const lower = name.toLowerCase();
      let px = targetRadius;
      if (targetRadius === 0) px = 0;
      else if (/(?:^|-)(xs|sm)$/.test(lower))
        px = Math.max(1, Math.round(targetRadius * 0.65));
      else if (/(?:^|-)(card|lg)$/.test(lower))
        px = Math.round(targetRadius * 1.4);
      else if (/(?:^|-)(xl|2xl)$/.test(lower))
        px = Math.round(targetRadius * 1.8);
      radiusTokens[name] = `${px}px`;
    }
  }
  const sans =
    theme.fonts.sans && theme.fonts.sans !== scan.theme.fonts.sans
      ? theme.fonts.sans === "system-ui"
        ? "system-ui, -apple-system, BlinkMacSystemFont, sans-serif"
        : `"${theme.fonts.sans}", system-ui, -apple-system, sans-serif`
      : null;
  const mono =
    theme.fonts.mono && theme.fonts.mono !== scan.theme.fonts.mono
      ? theme.fonts.mono === "ui-monospace"
        ? "ui-monospace, SFMono-Regular, Menlo, monospace"
        : `"${theme.fonts.mono}", ui-monospace, SFMono-Regular, Menlo, monospace`
      : null;
  const fontTokens: Record<string, string> = {};
  if (sans) for (const name of styleTokens.fonts.sans) fontTokens[name] = sans;
  if (mono) for (const name of styleTokens.fonts.mono) fontTokens[name] = mono;

  const shadow =
    theme.style.shadow !== scan.theme.style.shadow ? theme.style.shadow : null;
  const shadowTokens: Record<string, string> = {};
  if (shadow === 0) {
    for (const name of styleTokens.shadows) shadowTokens[name] = "none";
  }
  const motion =
    theme.style.motion !== scan.theme.style.motion ? theme.style.motion : null;

  return {
    appearance,
    color,
    tokens,
    customTokens,
    style: {
      radius: targetRadius,
      radiusTokens,
      sans,
      mono,
      fontTokens,
      shadow,
      shadowTokens,
      motion,
    },
  };
}

/**
 * Put a far color on the right side for the appearance without inventing a
 * new hue: dark themes want dark backgrounds and light text, light themes the
 * reverse. A color already on the right side (a dark header in a dark theme)
 * stays as it is.
 */
function toSide(hex: string, channel: Channel, appearance: Appearance) {
  const wantLight = (channel === "text") === (appearance === "dark");
  const l = lightness(hex);
  return wantLight === l >= 0.5 ? hex : invertLightness(hex);
}
