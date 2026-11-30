import { parseFontPack, type FontPack } from "../../web/lib/fonts";
import {
  parseLibraryItem,
  planSync,
  type LibraryItem,
  type LibraryKind,
  type SyncState,
} from "../../web/lib/library";
import { parseTheme, type Theme } from "../../web/lib/theme";

/**
 * Two-way sync of a person's presets with their ThemeSpace account. Only
 * presets they customized or saved to their account take part: scans, pinned
 * sites, and the sites they visit never do.
 */
export type SyncEntry = SyncState & {
  /** Counts local edits, so an edit made during an upload stays unsynced. */
  stamp: number;
};
type Stored = {
  server?: string;
  picked?: Theme[];
  packs?: FontPack[];
  syncEntries?: Record<string, SyncEntry>;
  syncOwner?: string;
  syncAt?: string;
  syncError?: string;
  syncConflicts?: string[];
  autoSync?: boolean;
};
const keys = [
  "picked",
  "packs",
  "syncEntries",
  "syncOwner",
  "syncConflicts",
] as const;
export const syncKey = (kind: LibraryKind, id: string) => `${kind}:${id}`;
const split = (key: string) => {
  const at = key.indexOf(":");
  return { kind: key.slice(0, at) as LibraryKind, id: key.slice(at + 1) };
};

/** Storage edits run one at a time, so none is lost to another's read-modify-write. */
let queue: Promise<unknown> = Promise.resolve();
export function locked<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work, work);
  queue = next.catch(() => {});
  return next;
}
const read = () =>
  chrome.storage.local.get([...keys]) as Promise<
    Pick<Stored, (typeof keys)[number]>
  >;
const write = (value: Stored) => chrome.storage.local.set(value);

function upsert<T extends { id: string }>(list: T[] = [], item: T) {
  return list.some((x) => x.id === item.id)
    ? list.map((x) => (x.id === item.id ? item : x))
    : [item, ...list];
}
/** Call inside locked(). */
export async function storeItem(
  kind: LibraryKind,
  raw: unknown,
  sync: boolean,
): Promise<Theme | FontPack> {
  const s = await read();
  const item = parseLibraryItem(kind, raw);
  const entries = s.syncEntries ?? {};
  const key = syncKey(kind, item.id);
  if (sync || entries[key])
    entries[key] = {
      revision: entries[key]?.revision ?? null,
      dirty: true,
      stamp: (entries[key]?.stamp ?? 0) + 1,
    };
  await write({
    ...(kind === "theme"
      ? { picked: upsert(s.picked, item as Theme).slice(0, 200) }
      : { packs: upsert(s.packs, item as FontPack).slice(0, 200) }),
    syncEntries: entries,
  });
  return item;
}
/** Call inside locked(). */
export async function removeItem(kind: LibraryKind, id: string) {
  const s = await read();
  const entries = s.syncEntries ?? {};
  const key = syncKey(kind, id);
  if (entries[key]) {
    // Remember the deletion until the account hears about it.
    if (entries[key].revision === null) delete entries[key];
    else entries[key] = { ...entries[key], dirty: false, deleted: true };
  }
  await write({
    picked: (s.picked ?? []).filter((t) => kind !== "theme" || t.id !== id),
    packs: (s.packs ?? []).filter((p) => kind !== "fonts" || p.id !== id),
    syncEntries: entries,
    syncConflicts: (s.syncConflicts ?? []).filter((k) => k !== key),
  });
}

export async function syncStatus() {
  const s = (await chrome.storage.local.get([
    ...keys,
    "autoSync",
    "syncAt",
    "syncError",
  ])) as Stored;
  const name = (key: string) => {
    const { kind, id } = split(key);
    const list: { id: string; name: string }[] =
      (kind === "theme" ? s.picked : s.packs) ?? [];
    return list.find((x) => x.id === id)?.name ?? id;
  };
  return {
    auto: s.autoSync === true,
    waiting: Object.values(s.syncEntries ?? {}).filter(
      (e) => e.dirty || e.deleted,
    ).length,
    at: s.syncAt ?? null,
    error: s.syncError ?? null,
    conflicts: (s.syncConflicts ?? []).map((key) => ({ key, name: name(key) })),
  };
}

type Request = <T>(path: string, init?: RequestInit) => Promise<T>;
export type Resolution = { key: string; keep: "mine" | "theirs" };
let running: Promise<Changed> | null = null;
export type Changed = { kind: LibraryKind; item: Theme | FontPack }[];

/** What preset sync can send, in Firefox's terms. */
export const syncData = ["websiteContent", "browsingActivity"];
/** Firefox asks people before an extension sends data; other browsers don't have this. */
export async function syncAllowed(): Promise<boolean> {
  const declared = (
    chrome.runtime.getManifest() as {
      browser_specific_settings?: {
        gecko?: { data_collection_permissions?: unknown };
      };
    }
  ).browser_specific_settings?.gecko?.data_collection_permissions;
  if (!declared) return true;
  const granted = (
    (await chrome.permissions.getAll()) as { data_collection?: string[] }
  ).data_collection;
  // Firefox before 140 has no such permission to hold.
  return !granted || syncData.every((type) => granted.includes(type));
}

/** Returns the items that changed on this device, so what's showing can follow. */
export function syncNow(
  request: Request,
  resolution?: Resolution,
): Promise<Changed> {
  if (running) return running.then(() => syncNow(request, resolution));
  running = run(request, resolution)
    .catch(async (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      await write({ syncError: message });
      throw error;
    })
    .finally(() => (running = null));
  return running;
}
async function run(
  request: Request,
  resolution?: Resolution,
): Promise<Changed> {
  const { owner, items } = await request<{
    owner: string;
    items: LibraryItem[];
  }>("/api/library");
  const remote = new Map(items.map((i) => [syncKey(i.kind, i.id), i]));
  const start = await locked(async () => {
    const s = await read();
    let entries = s.syncEntries ?? {};
    // Another account: what this device synced before belongs to the first one.
    if (s.syncOwner && s.syncOwner !== owner) {
      const mine = (key: string) =>
        Object.hasOwn(entries, key) && entries[key].revision !== null;
      await write({
        picked: (s.picked ?? []).filter((t) => !mine(syncKey("theme", t.id))),
        packs: (s.packs ?? []).filter((p) => !mine(syncKey("fonts", p.id))),
      });
      entries = Object.fromEntries(
        Object.entries(entries).filter(([, e]) => e.revision === null),
      );
    }
    if (resolution && entries[resolution.key]) {
      const entry = entries[resolution.key];
      const theirs = remote.get(resolution.key)?.revision ?? null;
      entries[resolution.key] =
        resolution.keep === "mine"
          ? { ...entry, revision: theirs, dirty: true }
          : { ...entry, revision: null, dirty: false };
    }
    await write({ syncEntries: entries, syncOwner: owner });
    return entries;
  });
  const headers = {
    "Content-Type": "application/json",
    "X-ThemeSpace-Companion": "1",
    "X-ThemeSpace-Owner": owner,
  };
  const changed: Changed = [];
  const conflicts: string[] = [];
  const problems: string[] = [];
  for (const { key, action } of planSync(
    start,
    Object.fromEntries([...remote].map(([k, i]) => [k, i.revision])),
  )) {
    const { kind, id } = split(key);
    const path = `/api/library/${kind}/${id}`;
    if (action === "conflict") {
      conflicts.push(key);
      continue;
    }
    if (action === "push") {
      const s = await read();
      const list: { id: string }[] =
        (kind === "theme" ? s.picked : s.packs) ?? [];
      const item = list.find((x) => x.id === id);
      const entry = s.syncEntries?.[key];
      if (!item || !entry || entry.deleted) continue;
      try {
        const { revision } = await request<{ revision: number }>(path, {
          method: "PUT",
          headers,
          body: JSON.stringify({
            item,
            // Gone from the account but edited here: create it again.
            revision: remote.has(key) ? entry.revision : null,
          }),
        });
        await locked(async () => {
          const now = (await read()).syncEntries ?? {};
          if (now[key])
            now[key] = {
              ...now[key],
              revision,
              dirty: now[key].stamp !== entry.stamp,
            };
          await write({ syncEntries: now });
        });
      } catch (error) {
        problems.push(error instanceof Error ? error.message : String(error));
      }
      continue;
    }
    if (action === "delete") {
      try {
        await request(`${path}?revision=${start[key].revision}`, {
          method: "DELETE",
          headers,
        });
      } catch (error) {
        problems.push(error instanceof Error ? error.message : String(error));
        continue;
      }
    }
    await locked(async () => {
      const s = await read();
      const entries = s.syncEntries ?? {};
      // Edited while we were talking to the account: look again next time.
      if ((entries[key]?.stamp ?? 0) !== (start[key]?.stamp ?? 0)) return;
      if (action === "pull") {
        const theirs = remote.get(key)!;
        const item =
          kind === "theme"
            ? parseTheme(theirs.item)
            : parseFontPack(theirs.item);
        entries[key] = {
          revision: theirs.revision,
          dirty: false,
          stamp: entries[key]?.stamp ?? 0,
        };
        await write({
          ...(kind === "theme"
            ? { picked: upsert(s.picked, item as Theme) }
            : { packs: upsert(s.packs, item as FontPack) }),
          syncEntries: entries,
        });
        changed.push({ kind, item });
        return;
      }
      delete entries[key];
      await write({
        syncEntries: entries,
        ...(action === "drop"
          ? kind === "theme"
            ? { picked: (s.picked ?? []).filter((t) => t.id !== id) }
            : { packs: (s.packs ?? []).filter((p) => p.id !== id) }
          : {}),
      });
    });
  }
  await write({
    syncAt: new Date().toISOString(),
    syncConflicts: conflicts,
    syncError: problems[0] ?? "",
  });
  if (problems.length) throw new Error(problems[0]);
  return changed;
}
