"use client";
import { useCallback, useEffect, useState } from "react";
import type { Access } from "@/lib/codes";
import type { LibraryItem, LibraryKind } from "@/lib/library";
import { parseLibraryItem } from "@/lib/library";
import type { FontPack } from "@/lib/fonts";
import type { Theme } from "@/lib/theme";

const GUEST_KEY = "themespace:guest-library";
type Stored = { kind: LibraryKind; item: unknown };
function readGuest(): LibraryItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(GUEST_KEY) ?? "[]") as Stored[];
    return raw.flatMap((entry) => {
      try {
        const item = parseLibraryItem(entry.kind, entry.item);
        return [
          { kind: entry.kind, id: item.id, item, revision: 0 } as LibraryItem,
        ];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}
async function send<T>(
  path: string,
  owner: string,
  init: RequestInit,
): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-ThemeSpace-Owner": owner,
    },
  });
  const data = (await response.json()) as { error?: string };
  if (!response.ok) throw new Error(data.error || "Please try again.");
  return data as T;
}

/** A person's own presets: in their account when signed in, else in this browser. */
export function useLibrary(userId: string | undefined, ready: boolean) {
  const [items, setItems] = useState<LibraryItem[]>([]),
    [error, setError] = useState("");
  const refresh = useCallback(async () => {
    if (!ready) return;
    if (!userId) {
      setItems(readGuest());
      return;
    }
    try {
      const response = await fetch("/api/library", { cache: "no-store" });
      const data = (await response.json()) as {
        items?: LibraryItem[];
        error?: string;
      };
      if (!response.ok) throw new Error(data.error);
      setItems(data.items ?? []);
      setError("");
    } catch {
      setError("Could not load your presets. Try again in a moment.");
    }
  }, [userId, ready]);
  useEffect(() => {
    // External storage is the source of truth; pick up edits synced meanwhile.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);
  const guest = (next: LibraryItem[]) => {
    localStorage.setItem(
      GUEST_KEY,
      JSON.stringify(next.map(({ kind, item }) => ({ kind, item }))),
    );
    setItems(next);
  };
  const save = async (kind: LibraryKind, item: Theme | FontPack) => {
    const known = items.find((i) => i.kind === kind && i.id === item.id);
    const rest = items.filter((i) => i !== known);
    if (!userId) {
      guest([{ kind, id: item.id, item, revision: 0 } as LibraryItem, ...rest]);
      return;
    }
    const { revision } = await send<{ revision: number }>(
      `/api/library/${kind}/${item.id}`,
      userId,
      {
        method: "PUT",
        body: JSON.stringify({ item, revision: known?.revision ?? null }),
      },
    );
    setItems([
      { ...known, kind, id: item.id, item, revision } as LibraryItem,
      ...rest,
    ]);
    // Its code, and whether others are behind.
    if (kind === "theme") await refresh();
  };
  /** Saves a theme, then sets who can open it. */
  const share = async (theme: Theme, access: Access) => {
    if (!userId) throw new Error("Sign in to share this theme.");
    await save("theme", theme);
    await send(`/api/sharing/${theme.id}`, userId, {
      method: "PUT",
      body: JSON.stringify({ access }),
    });
    await refresh();
  };
  const remove = async (kind: LibraryKind, id: string) => {
    const known = items.find((i) => i.kind === kind && i.id === id);
    if (!known) return;
    const rest = items.filter((i) => i !== known);
    if (!userId) return guest(rest);
    await send(
      `/api/library/${kind}/${id}?revision=${known.revision}`,
      userId,
      { method: "DELETE" },
    );
    setItems(rest);
  };
  return { items, error, refresh, save, share, remove };
}
