import { faceStack } from "../ui/faces";
import { allFonts } from "../../../web/lib/fonts";
import { resolve, type Appearance, type Theme } from "../../../web/lib/theme";

/** The theme values a person can edit, in the order the panel lists them. */
export const themeColors: [role: string, label: string][] = [
  ["background", "Page"],
  ["surface", "Panels"],
  ["foreground", "Text"],
  ["muted", "Quiet text"],
  ["accent", "Links & accents"],
  ["accentFill", "Buttons"],
  ["accentForeground", "Button text"],
  ["border", "Borders"],
  ["success", "Success"],
  ["warning", "Warning"],
  ["error", "Error"],
];
const roles = new Set(themeColors.map(([role]) => role));

/** What an override may change. Each value is checked, so a rule can only ever style. */
export const overrideProps = {
  background: "Background",
  color: "Text",
  border: "Border",
  icon: "Icon",
  radius: "Corners",
  size: "Text size",
  weight: "Weight",
  font: "Font",
  padding: "Padding",
  hidden: "Hide",
} as const;
export type OverrideProp = keyof typeof overrideProps;
export const colorProps: OverrideProp[] = [
  "background",
  "color",
  "border",
  "icon",
];
export const overrideStates = {
  "": "Normal",
  hover: "Hover",
  "focus-visible": "Focus",
  active: "Pressed",
} as const;
export type OverrideState = keyof typeof overrideStates;
export type OverrideRule = {
  selector: string;
  state: OverrideState;
  /** The theme it belongs to, or null for every theme. */
  theme: string | null;
  values: Partial<Record<OverrideProp, string>>;
};
const range = (value: string, min: number, max: number) =>
  /^\d{1,3}$/.test(value) && +value >= min && +value <= max;
export function validValue(
  prop: OverrideProp,
  value: unknown,
): value is string {
  if (typeof value !== "string") return false;
  if (colorProps.includes(prop))
    return (
      /^#[0-9a-f]{6}$/.test(value) ||
      value === "transparent" ||
      (value.startsWith("@") && roles.has(value.slice(1)))
    );
  if (prop === "radius") return range(value, 0, 100);
  if (prop === "size") return range(value, 6, 120);
  if (prop === "padding") return range(value, 0, 100);
  if (prop === "weight") return /^[1-9]00$/.test(value);
  if (prop === "font") return allFonts.includes(value);
  return value === "yes";
}
/** A selector only: nothing that could end the rule and start another. */
const validSelector = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= 400 &&
  !/[{}<;@]|\/\*/.test(value);
export function parseRules(raw: unknown): OverrideRule[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 200).flatMap((r): OverrideRule[] => {
    if (!r || typeof r !== "object" || !validSelector(r.selector)) return [];
    const values: OverrideRule["values"] = {};
    for (const prop of Object.keys(overrideProps) as OverrideProp[])
      if (validValue(prop, r.values?.[prop])) values[prop] = r.values[prop];
    if (!Object.keys(values).length) return [];
    return [
      {
        selector: r.selector,
        state: Object.hasOwn(overrideStates, r.state) ? r.state : "",
        theme: typeof r.theme === "string" ? r.theme.slice(0, 100) : null,
        values,
      },
    ];
  });
}
export const sameTarget = (a: OverrideRule, b: OverrideRule) =>
  a.selector === b.selector && a.state === b.state && a.theme === b.theme;

/** CSS properties each override sets, which theming then leaves alone. */
const sets: Record<OverrideProp, string[]> = {
  background: ["background-color", "background-image"],
  color: ["color", "-webkit-text-fill-color"],
  border: [
    "border-top-color",
    "border-right-color",
    "border-bottom-color",
    "border-left-color",
  ],
  icon: ["fill", "stroke"],
  radius: ["border-radius"],
  size: ["font-size"],
  weight: ["font-weight"],
  font: ["font-family"],
  padding: ["padding"],
  hidden: ["display"],
};
export const ownedProps = (rule: OverrideRule) =>
  (Object.keys(rule.values) as OverrideProp[]).flatMap((p) => sets[p]);
const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

function declarations(
  rule: OverrideRule,
  color: (role: string) => string,
  family: (name: string) => string,
): string[] {
  return (Object.entries(rule.values) as [OverrideProp, string][]).flatMap(
    ([prop, value]) => {
      const shown = value.startsWith("@") ? color(value.slice(1)) : value;
      switch (prop) {
        case "background":
          return [`background-color: ${shown}`, "background-image: none"];
        case "color":
          return [`color: ${shown}`, "-webkit-text-fill-color: currentcolor"];
        case "border":
          return [`border-color: ${shown}`];
        case "icon":
          return [`fill: ${shown}`, `stroke: ${shown}`];
        case "radius":
          return [`border-radius: ${value}px`];
        case "size":
          return [`font-size: ${value}px`];
        case "weight":
          return [`font-weight: ${value}`];
        case "font":
          return [`font-family: ${family(value)}`];
        case "padding":
          return [`padding: ${value}px`];
        default:
          return ["display: none"];
      }
    },
  );
}
const block = (rule: OverrideRule, lines: string[]) =>
  `${rule.selector
    .split(/,(?![^([]*[)\]])/)
    .map((s) => s.trim() + (rule.state ? `:${rule.state}` : ""))
    .join(", ")} {\n${lines.map((l) => `  ${l} !important;`).join("\n")}\n}`;

/** What the page gets: theme colors stay live through variables. */
export function overrideCss(
  rules: OverrideRule[],
  theme: Theme,
  appearance: Appearance,
): string {
  const now = resolve(theme, appearance);
  const vars = themeColors
    .map(([role]) => `--tsc-${kebab(role)}:${now[role]};`)
    .join("");
  // States come after their resting rules, so hover wins while hovering.
  const order = Object.keys(overrideStates);
  return [
    `:root,:host{${vars}}`,
    ...[...rules]
      .sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state))
      .map((rule) =>
        block(
          rule,
          declarations(
            rule,
            (role) => `var(--tsc-${kebab(role)})`,
            (name) => faceStack(name),
          ),
        ),
      ),
  ].join("\n");
}
/** What a person copies: plain CSS that works anywhere. */
export function readableCss(
  rules: OverrideRule[],
  theme: Theme,
  appearance: Appearance,
): string {
  const now = resolve(theme, appearance);
  return rules
    .map((rule) =>
      block(
        rule,
        declarations(
          rule,
          (role) => now[role],
          (name) => `"${name}", sans-serif`,
        ),
      ),
    )
    .join("\n\n");
}
