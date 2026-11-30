import { fontCatalog, isOwnFont, scriptFile } from "../../../web/lib/theme";

const catalog = new Map(fontCatalog.map((f) => [f.name, f]));
const stacks: Record<string, string> = {
  "system-ui": "system-ui, sans-serif",
  "ui-serif": "ui-serif, Georgia, serif",
  "ui-monospace": "ui-monospace, SFMono-Regular, Menlo, monospace",
};
/** Our own name, so a font the site loads under the same name is untouched. */
export const faceStack = (family: string, fallback = "system-ui,sans-serif") =>
  stacks[family] ?? `"ThemeSpace ${family}","${family}",${fallback}`;

const tests = new Map<string, RegExp>();
/** Whether text has a character from a CSS unicode-range. */
export function inRange(text: string, range: string) {
  let test = tests.get(range);
  if (!test) {
    const set = range
      .split(",")
      .map((part) => {
        const [from, to = from] = part.replace(/^U\+/i, "").split("-");
        // Latin's punctuation and marks are in other ranges too; they alone
        // don't make a text Vietnamese or Greek.
        return parseInt(to, 16) < 0x100 ||
          (parseInt(from, 16) >= 0x300 && parseInt(to, 16) <= 0x36f) ||
          (parseInt(from, 16) >= 0x2000 && parseInt(to, 16) <= 0x20cf)
          ? ""
          : `\\u{${from}}-\\u{${to}}`;
      })
      .join("");
    tests.set(range, (test = set ? new RegExp(`[${set}]`, "u") : /(?!)/));
  }
  return test.test(text);
}

type Face = { data: string; weight: string; style?: string };
async function ask<T>(message: unknown): Promise<T | null> {
  const reply = await chrome.runtime.sendMessage(message);
  return reply?.ok ? (reply.value as T) : null;
}

/**
 * Loads typefaces into this document: the ones we ship, a script at a time, and
 * the person's own. The bytes come from the extension itself, so page CSP and
 * font hosts play no part.
 */
export class Faces {
  private loaded = new Map<string, FontFace[]>();
  /** `text` is what the family will show; only the scripts in it are loaded. */
  async load(family: string, text = ""): Promise<void> {
    const font = catalog.get(family);
    if (!font)
      return isOwnFont(family) ? this.add(family, family, () => this.own(family)) : undefined;
    await Promise.all(
      font.scripts
        .filter(([script, range]) => script === "latin" || inRange(text, range))
        .map(([script, range]) =>
          this.add(`${family}/${script}`, family, () =>
            Promise.all(
              font.files.map(async ([file, weight]) => ({
                weight,
                data:
                  (await ask<string>({
                    type: "font-file",
                    file: scriptFile(file, script),
                  })) ?? "",
              })),
            ),
            range,
          ),
        ),
    );
  }
  private async own(family: string) {
    const faces = await ask<Face[]>({ type: "own-font", family });
    // Nothing added under this name yet: look again next time.
    if (!faces?.length) this.loaded.delete(family);
    return faces ?? [];
  }
  private async add(
    key: string,
    family: string,
    read: () => Promise<Face[]>,
    unicodeRange?: string,
  ) {
    if (this.loaded.has(key)) return;
    const list: FontFace[] = [];
    this.loaded.set(key, list);
    try {
      const faces = await read();
      if (this.loaded.get(key) !== list) return;
      await Promise.all(
        faces.map(async ({ data, weight, style }) => {
          if (!data) return;
          const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
          const face = new FontFace(`ThemeSpace ${family}`, bytes.buffer, {
            weight,
            ...(style ? { style } : {}),
            ...(unicodeRange ? { unicodeRange } : {}),
          });
          list.push(face);
          document.fonts.add(face);
          await face.load().catch(() => {});
        }),
      );
    } catch {
      /* an installed copy or the generic family shows instead */
    }
  }
  /** Forget a family, so it's read again: its files changed. */
  forget(family: string) {
    for (const face of this.loaded.get(family) ?? []) document.fonts.delete(face);
    this.loaded.delete(family);
  }
  get size() {
    return this.loaded.size;
  }
  clear() {
    for (const list of this.loaded.values())
      for (const face of list) document.fonts.delete(face);
    this.loaded.clear();
  }
}
