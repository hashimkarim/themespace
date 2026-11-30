import { fontCatalog } from "../../../web/lib/theme";

const files = new Map(fontCatalog.map((f) => [f.name, f.files]));
const stacks: Record<string, string> = {
  "system-ui": "system-ui, sans-serif",
  "ui-serif": "ui-serif, Georgia, serif",
  "ui-monospace": "ui-monospace, SFMono-Regular, Menlo, monospace",
};
/** Our own name, so a font the site loads under the same name is untouched. */
export const faceStack = (family: string, fallback = "system-ui,sans-serif") =>
  stacks[family] ?? `"ThemeSpace ${family}","${family}",${fallback}`;

/**
 * Loads shipped typefaces into this document. The bytes come from the extension
 * itself, so page CSP and font hosts play no part.
 */
export class Faces {
  private loaded = new Map<string, FontFace[]>();
  load(family: string): Promise<void> {
    const list: FontFace[] = [];
    if (this.loaded.has(family) || !files.get(family)?.length)
      return Promise.resolve();
    this.loaded.set(family, list);
    return Promise.all(
      files.get(family)!.map(async ([file, weight]) => {
        try {
          const reply = await chrome.runtime.sendMessage({
            type: "font-file",
            file,
          });
          if (!reply?.ok || this.loaded.get(family) !== list) return;
          const bytes = Uint8Array.from(atob(reply.value), (c) =>
            c.charCodeAt(0),
          );
          const face = new FontFace(`ThemeSpace ${family}`, bytes.buffer, {
            weight,
          });
          list.push(face);
          document.fonts.add(face);
          await face.load();
        } catch {
          /* an installed copy or the generic family shows instead */
        }
      }),
    ).then(() => {});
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
