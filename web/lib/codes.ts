import { parseTheme, type Theme } from "./theme";

/**
 * Theme codes: five letters that name a theme. What they promise is in
 * specs/themespace-everywhere/slices/10-codes-and-library.md.
 */
const letters = "BCDFGHJKLMNPQRSTVWXYZ";
const length = 5;

/** A code as someone typed it, or null when it can't be one. */
export function readCode(text: string): string | null {
  const code = text.replace(/[\s-]/g, "").toUpperCase();
  return code.length >= 5 &&
    code.length <= 8 &&
    [...code].every((letter) => letters.includes(letter))
    ? code
    : null;
}

/** Who can open a theme with its code: its owner, anyone, or anyone and Explore. */
export const accesses = ["private", "code", "public"] as const;
export type Access = (typeof accesses)[number];
export type Sharing = {
  code: string;
  access: Access;
  /** Saved edits that nobody else sees yet. */
  changed: boolean;
};

/** A code for a person's theme. It says nothing about the theme. */
export function randomCode(): string {
  let code = "";
  while (code.length < length) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1));
    // Past the last whole run of letters, some would be likelier than others.
    if (byte < 252) code += letters[byte % letters.length];
  }
  return code;
}

/** The text a shipped theme's code is made from. */
export const canonical = (theme: Theme) => JSON.stringify(parseTheme(theme));

/** The code to try for a shipped theme; each attempt gives another. */
export async function codeFor(body: string, attempt = 0): Promise<string> {
  const bytes = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(attempt ? `${attempt}:${body}` : body),
    ),
  );
  // Far more bits than the letters need, so no letter is likelier than another.
  let rest = bytes
    .slice(0, 16)
    .reduce((n, b) => n * BigInt(256) + BigInt(b), BigInt(0));
  let code = "";
  for (let i = 0; i < length; i++) {
    code += letters[Number(rest % BigInt(letters.length))];
    rest /= BigInt(letters.length);
  }
  return code;
}
