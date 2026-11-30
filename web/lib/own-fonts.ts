/*
 * A person's own fonts: files they added, kept in this browser only. Themes and
 * packs remember just the name, so nothing here is ever uploaded. The website
 * and the Companion each keep their own copy.
 */
export type OwnFace = {
  id: string;
  family: string;
  weight: string;
  style: "normal" | "italic";
};
type StoredFace = OwnFace & { data: ArrayBuffer };
export const maxFontBytes = 10_000_000;

const weights: [RegExp, string][] = [
  [/(extra|ultra)[ _-]?light/i, "200"],
  [/(semi|demi)[ _-]?bold/i, "600"],
  [/(extra|ultra)[ _-]?bold/i, "800"],
  [/hairline|\bthin/i, "100"],
  [/light/i, "300"],
  [/medium/i, "500"],
  [/black|heavy/i, "900"],
  [/bold/i, "700"],
];
const styleWords =
  /[ _-]*(variable( ?font)?|vf|wght|opsz|(extra|ultra|semi|demi)?[ _-]?(light|bold)|hairline|thin|regular|normal|book|medium|black|heavy|italic|oblique|roman)+$/i;
/** What a font file's name says it is: "Foo_Sans-SemiBoldItalic.woff2". */
export function describeFontFile(file: string): Omit<OwnFace, "id"> {
  const base = file
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/\[[^\]]*\]/g, " variable")
    .replace(/\([^)]*\)/g, " ")
    .trim();
  const variable = /variable|\bvf\b|wght/i.test(base);
  const weight = variable
    ? "100 900"
    : (weights.find(([word]) =>
        word.test(base.replace(/([a-z])([A-Z])/g, "$1 $2")),
      )?.[1] ?? "400");
  let family = base
    .replace(/([a-z])(?=(Thin|Light|Regular|Medium|Semi|Demi|Bold|Extra|Ultra|Black|Heavy|Italic)\b)/g, "$1 ")
    .replace(/[^\p{L}\p{N}\p{M} ._+-]/gu, " ");
  for (let last = ""; last !== family; )
    [last, family] = [family, family.replace(styleWords, "")];
  family = family
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .trim()
    .slice(0, 60)
    .trim();
  return {
    family: family || "My font",
    weight,
    style: /italic|oblique/i.test(base) ? "italic" : "normal",
  };
}
/** The first bytes of the font formats browsers read. */
export function isFontFile(data: ArrayBuffer) {
  const [a, b, c, d] = new Uint8Array(data.slice(0, 4));
  const tag = String.fromCharCode(a, b, c, d);
  return (
    ["wOF2", "wOFF", "OTTO", "true"].includes(tag) ||
    (a === 0 && b === 1 && c === 0 && d === 0)
  );
}

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("This browser won't keep fonts."));
  });
async function store(mode: IDBTransactionMode) {
  const request = indexedDB.open("themespace-fonts", 1);
  request.onupgradeneeded = () =>
    request.result
      .createObjectStore("faces", { keyPath: "id" })
      .createIndex("family", "family");
  const db = await done(request);
  const tx = db.transaction("faces", mode);
  const close = () => db.close();
  tx.oncomplete = tx.onabort = tx.onerror = close;
  return tx.objectStore("faces");
}
/** Keep a font file. Adding the same one again replaces it. */
export async function addFontFile(
  name: string,
  data: ArrayBuffer,
): Promise<OwnFace> {
  if (data.byteLength > maxFontBytes)
    throw new Error("Choose font files under 10 MB.");
  if (!isFontFile(data))
    throw new Error("Choose a WOFF2, WOFF, TTF, or OTF font file.");
  const face = describeFontFile(name);
  const id = `${face.family}/${face.weight}/${face.style}`.toLowerCase();
  const faces = await store("readwrite");
  if ((await done(faces.count())) >= 300)
    throw new Error("Remove a font before adding another.");
  await done(faces.put({ ...face, id, data } satisfies StoredFace));
  return { ...face, id };
}
export async function listFonts(): Promise<OwnFace[]> {
  const all = (await done((await store("readonly")).getAll())) as StoredFace[];
  return all.map(({ data: _data, ...face }) => face);
}
export async function facesOf(family: string): Promise<StoredFace[]> {
  const faces = (await store("readonly")).index("family");
  return (await done(faces.getAll(family))) as StoredFace[];
}
export async function removeFont(family: string) {
  const faces = await store("readwrite");
  for (const key of await done(faces.index("family").getAllKeys(family)))
    await done(faces.delete(key));
}
/** The browser's own check: anything it can't read never gets kept. */
export async function checkFont(data: ArrayBuffer) {
  try {
    await new FontFace("check", data.slice(0)).load();
  } catch {
    throw new Error("This browser can't read that font file.");
  }
}
