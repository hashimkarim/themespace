"use client";
import { useSyncExternalStore } from "react";
import { isFamily, isOwnFont } from "@/lib/theme";
import {
  addFontFile,
  checkFont,
  facesOf,
  listFonts,
  removeFont,
} from "@/lib/own-fonts";

/** Fonts of the person's own, in this browser: files they added, and installed ones. */
type OwnFonts = { added: string[]; installed: string[] };
const INSTALLED = "themespace:installed-fonts";
const none: OwnFonts = { added: [], installed: [] };
let fonts = none;
let started = false;
const listeners = new Set<() => void>();
const shown = new Map<string, FontFace[]>();

function readInstalled() {
  try {
    const list = JSON.parse(localStorage.getItem(INSTALLED) ?? "[]") as unknown;
    return Array.isArray(list) ? list.filter(isFamily) : [];
  } catch {
    return [];
  }
}
async function refresh() {
  const faces = await listFonts().catch(() => []);
  const added = [...new Set(faces.map((f) => f.family))].sort();
  for (const [family, list] of shown)
    if (!added.includes(family)) {
      for (const face of list) document.fonts.delete(face);
      shown.delete(family);
    }
  for (const family of added)
    if (!shown.has(family)) {
      shown.set(family, []);
      for (const face of await facesOf(family)) {
        // Read only when text uses it, like any other face.
        const url = URL.createObjectURL(new Blob([face.data]));
        const font = new FontFace(family, `url(${url})`, {
          weight: face.weight,
          style: face.style,
          display: "swap",
        });
        shown.get(family)?.push(font);
        document.fonts.add(font);
      }
    }
  fonts = { added, installed: readInstalled() };
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!started) {
    started = true;
    void refresh();
  }
  return () => void listeners.delete(listener);
}
export const useOwnFonts = () =>
  useSyncExternalStore(
    subscribe,
    () => fonts,
    () => none,
  );

/** Add font files; answers with the family of the last one. */
export async function addFonts(files: Iterable<File>) {
  let family: string | undefined;
  for (const file of files) {
    const data = await file.arrayBuffer();
    await checkFont(data);
    family = (await addFontFile(file.name, data)).family;
    // A new weight of a family already showing has to be read again.
    for (const face of shown.get(family) ?? []) document.fonts.delete(face);
    shown.delete(family);
  }
  await refresh();
  return family;
}
export async function deleteFont(family: string) {
  await removeFont(family);
  await refresh();
}
type LocalFonts = { queryLocalFonts?: () => Promise<{ family: string }[]> };
export const canListInstalled = () =>
  typeof window !== "undefined" && "queryLocalFonts" in window;
/** Asks the browser, which asks the person. The names stay in this browser. */
export async function listInstalled() {
  const found = await (window as LocalFonts).queryLocalFonts!();
  const names = [...new Set(found.map((f) => f.family))]
    .filter((name) => isFamily(name) && isOwnFont(name))
    .sort((a, b) => a.localeCompare(b));
  localStorage.setItem(INSTALLED, JSON.stringify(names));
  await refresh();
  return names.length;
}
