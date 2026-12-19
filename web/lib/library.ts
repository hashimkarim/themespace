import type { Sharing } from "./codes";
import { parseFontPack, type FontPack } from "./fonts";
import { parseTheme, type Theme } from "./theme";

/** A person's own presets, kept apart from the Studio draft and from publishing. */
export type LibraryItem =
  | {
      kind: "theme";
      id: string;
      item: Theme;
      revision: number;
      /** Its code and who can open it; none for themes kept in a browser. */
      sharing?: Sharing;
    }
  | { kind: "fonts"; id: string; item: FontPack; revision: number };
export type LibraryKind = LibraryItem["kind"];

export function parseLibraryItem(
  kind: LibraryKind,
  raw: unknown,
): Theme | FontPack {
  return kind === "theme" ? parseTheme(raw) : parseFontPack(raw);
}

/** What one device knows about an item since it last matched the account. */
export type SyncState = {
  /** The account revision this device last saw; null before the first upload. */
  revision: number | null;
  dirty: boolean;
  deleted?: boolean;
};
export type SyncStep = {
  key: string;
  action: "push" | "pull" | "drop" | "delete" | "forget" | "conflict";
};

/**
 * Compare a device with the account. An item changed on both sides is a
 * conflict and is left alone on both until the person chooses.
 */
export function planSync(
  local: Record<string, SyncState>,
  remote: Record<string, number>,
): SyncStep[] {
  const steps: SyncStep[] = [];
  for (const key of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const mine = local[key],
      theirs = remote[key];
    if (!mine) steps.push({ key, action: "pull" });
    else if (mine.deleted) {
      if (theirs === undefined) steps.push({ key, action: "forget" });
      else
        steps.push({
          key,
          // Deleted here but edited elsewhere: the edit is worth more.
          action: theirs === mine.revision ? "delete" : "pull",
        });
    } else if (theirs === undefined) {
      if (mine.dirty) steps.push({ key, action: "push" });
      else if (mine.revision !== null) steps.push({ key, action: "drop" });
    } else if (mine.dirty)
      steps.push({
        key,
        action: theirs === mine.revision ? "push" : "conflict",
      });
    else if (theirs !== mine.revision) steps.push({ key, action: "pull" });
  }
  return steps;
}
