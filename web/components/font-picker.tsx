"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Check, ChevronDown, Search, X } from "lucide-react";
import {
  fontCatalog,
  isFamily,
  isOwnFont,
  languages,
  type FontCategory,
} from "@/lib/theme";
import { fontVariable } from "@/lib/preferences";
import {
  addFonts,
  canListInstalled,
  deleteFont,
  listInstalled,
  useOwnFonts,
} from "./use-own-fonts";

type Group = FontCategory | "all" | "own";
export const fontCategories: [id: Group, label: string][] = [
  ["all", "All"],
  ["sans", "Sans"],
  ["serif", "Serif"],
  ["display", "Display"],
  ["hand", "Script"],
  ["mono", "Mono"],
  ["own", "Yours"],
];
const RECENT = "themespace:recent-fonts";
const readRecent = () => {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT) ?? "[]") as unknown;
    return Array.isArray(list) ? list.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
};
export const fontLabel = (name: string) =>
  ({
    "system-ui": "System sans",
    "ui-serif": "System serif",
    "ui-monospace": "System mono",
  })[name] ?? name;

/** A font chooser where every name is set in its own face. */
export function FontPicker({
  label,
  value,
  none,
  category = "all",
  onValueChange,
}: {
  label: string;
  value?: string;
  /** What having no font means here. */
  none: string;
  category?: FontCategory | "all";
  onValueChange: (family?: string) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState(""),
    [group, setGroup] = useState<Group>(category),
    [script, setScript] = useState(""),
    [problem, setProblem] = useState(""),
    [cursor, setCursor] = useState(0),
    [recent, setRecent] = useState<string[]>([]);
  const list = useRef<HTMLDivElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const own = useOwnFonts();
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const shipped = fontCatalog
      .filter(
        (f) =>
          (q || group === "all" || f.category === group) &&
          (!script || f.scripts.some(([s]) => s === script)),
      )
      .map((f) => f.name);
    const theirs =
      group === "own" || q || group === "all"
        ? [...new Set([...own.added, ...own.installed])]
        : [];
    const match = [
      ...(group === "all" && !q ? own.added : theirs),
      ...shipped,
    ].filter((name) => `${name} ${fontLabel(name)}`.toLowerCase().includes(q));
    const first = q ? [] : recent.filter((name) => match.includes(name));
    // Any installed font works by name, even where the browser can't list them.
    const typed = query.trim();
    const exact = match.some((name) => name.toLowerCase() === q);
    return [
      ...(q || group === "own" ? [] : [undefined]),
      ...first,
      ...match.filter((name) => !first.includes(name)),
      ...(q && !exact && isFamily(typed) && isOwnFont(typed) ? [typed] : []),
    ];
  }, [query, group, script, recent, own]);
  const attempt = (work: () => Promise<unknown>) => {
    setProblem("");
    work().catch((cause: unknown) =>
      setProblem(
        cause instanceof Error ? cause.message : "That didn't work. Try again.",
      ),
    );
  };
  useEffect(() => {
    if (open)
      list.current
        ?.querySelector('[data-cursor="true"]')
        ?.scrollIntoView({ block: "nearest" });
  }, [open, cursor, rows]);
  const choose = (name?: string) => {
    if (name) {
      const next = [name, ...recent.filter((n) => n !== name)].slice(0, 4);
      try {
        localStorage.setItem(RECENT, JSON.stringify(next));
      } catch {}
    }
    onValueChange(name);
    setOpen(false);
  };
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setRecent(readRecent());
          setQuery("");
          setGroup(category);
          setCursor(0);
          setProblem("");
        }
        setOpen(next);
      }}
    >
      <Popover.Trigger
        className="app-select-trigger font-trigger"
        aria-label={label}
      >
        <span style={value ? { fontFamily: fontVariable(value) } : undefined}>
          {value ? fontLabel(value) : none}
        </span>
        <ChevronDown size={14} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="font-popover"
          align="end"
          sideOffset={6}
          collisionPadding={12}
          aria-label={label}
        >
          <div className="search-field compact">
            <Search size={13} />
            <input
              autoFocus
              role="combobox"
              aria-expanded
              aria-controls={`${id}-list`}
              aria-activedescendant={`${id}-${cursor}`}
              aria-label={`Search fonts for ${label}`}
              placeholder={`Search ${fontCatalog.length} fonts`}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setCursor(0);
              }}
              onKeyDown={(e) => {
                const move = {
                  ArrowDown: 1,
                  ArrowUp: -1,
                  PageDown: 8,
                  PageUp: -8,
                }[e.key];
                if (move) {
                  e.preventDefault();
                  setCursor((c) =>
                    Math.max(0, Math.min(rows.length - 1, c + move)),
                  );
                } else if (e.key === "Enter" && cursor < rows.length) {
                  e.preventDefault();
                  choose(rows[cursor]);
                }
              }}
            />
          </div>
          <div className="font-groups" role="group" aria-label="Kind of font">
            {fontCategories.map(([key, text]) => (
              <button
                key={key}
                type="button"
                aria-pressed={!query && group === key}
                onClick={() => {
                  setGroup(key);
                  setQuery("");
                  setCursor(0);
                }}
              >
                {text}
              </button>
            ))}
          </div>
          <select
            hidden={group === "own" && !query}
            className="font-language"
            aria-label="Language"
            value={script}
            onChange={(e) => {
              setScript(e.target.value);
              setCursor(0);
            }}
          >
            <option value="">Any language</option>
            {languages.map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
          <div
            ref={list}
            id={`${id}-list`}
            className="font-list"
            role="listbox"
            aria-label="Fonts"
          >
            {rows.map((name, i) => (
              <button
                key={`${name ?? ""}:${i}`}
                id={`${id}-${i}`}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={value === name}
                data-cursor={i === cursor}
                onPointerMove={() => i !== cursor && setCursor(i)}
                onClick={() => choose(name)}
              >
                <span
                  style={name ? { fontFamily: fontVariable(name) } : undefined}
                >
                  {name ? fontLabel(name) : none}
                </span>
                {value === name && <Check size={14} />}
                {name &&
                  query &&
                  isOwnFont(name) &&
                  !own.added.includes(name) &&
                  !own.installed.includes(name) && (
                    <small className="muted">If installed</small>
                  )}
              </button>
            ))}
            {!rows.length && (
              <p className="small muted">
                {group === "own" && !query
                  ? "Add font files, or type the name of one that's installed."
                  : "No fonts match."}
              </p>
            )}
          </div>
          {problem && (
            <p className="error-text small" role="alert">
              {problem}
            </p>
          )}
          {group === "own" && (
            <div className="font-own">
              <input
                ref={files}
                type="file"
                hidden
                multiple
                accept=".woff2,.woff,.ttf,.otf"
                aria-label="Font files"
                onChange={(e) => {
                  const chosen = [...(e.target.files ?? [])];
                  e.target.value = "";
                  if (chosen.length) attempt(() => addFonts(chosen));
                }}
              />
              <button
                type="button"
                className="secondary-button"
                onClick={() => files.current?.click()}
              >
                Add font files
              </button>
              {canListInstalled() && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => attempt(listInstalled)}
                >
                  Show installed
                </button>
              )}
              {own.added.map((name) => (
                <button
                  key={name}
                  type="button"
                  className="font-remove"
                  aria-label={`Remove ${name}`}
                  onClick={() => attempt(() => deleteFont(name))}
                >
                  <X size={12} />
                  {name}
                </button>
              ))}
              <p className="small muted">
                Added fonts stay in this browser. Themes only remember their
                names.
              </p>
            </div>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
