/** What `apply` may touch. It never widens beyond what the person named. */
export type Choice =
  | { apps: string[] }
  | { ask: true }
  | { refuse: string };

export function chooseApps(input: {
  /** Supported apps installed here, in display order. */
  found: string[];
  /** From --app, if given. */
  named?: string[];
  all?: boolean;
  yes?: boolean;
  /** Someone is at a terminal to pick. */
  canAsk: boolean;
}): Choice {
  const { found, named, all, yes, canAsk } = input;
  if (named && all)
    return { refuse: "Use --app or --all, not both." };
  if (named) {
    const missing = named.find((id) => !found.includes(id));
    return missing
      ? { refuse: `${missing} isn't installed here.` }
      : { apps: named };
  }
  if (all) return { apps: found };
  if (yes)
    return {
      refuse:
        "--yes needs the apps named: --app ghostty,vscode, or --all for every app here.",
    };
  if (canAsk) return { ask: true };
  return { refuse: "Say which apps: --app ghostty,vscode, or --all for every app here." };
}

/** A picker answer: numbers like "1,3", or "all". Unknown parts make it null. */
export function readPick(answer: string, found: string[]): string[] | null {
  const text = answer.trim().toLowerCase();
  if (!text) return [];
  if (text === "all") return found;
  const picked: string[] = [];
  for (const part of text.split(/[\s,]+/).filter(Boolean)) {
    const n = Number(part);
    const id = Number.isInteger(n) ? found[n - 1] : found.find((f) => f === part);
    if (!id) return null;
    if (!picked.includes(id)) picked.push(id);
  }
  return picked;
}
