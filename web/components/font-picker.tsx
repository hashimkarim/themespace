"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Check, ChevronDown, Search } from "lucide-react";
import { fontCatalog, type FontCategory } from "@/lib/theme";
import { fontVariable } from "@/lib/preferences";

export const fontCategories: [id: FontCategory | "all", label: string][] = [
  ["all", "All"],
  ["sans", "Sans"],
  ["serif", "Serif"],
  ["display", "Display"],
  ["hand", "Handwriting"],
  ["mono", "Mono"],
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
    [group, setGroup] = useState(category),
    [cursor, setCursor] = useState(0),
    [recent, setRecent] = useState<string[]>([]);
  const list = useRef<HTMLDivElement>(null);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const match = fontCatalog.filter(
      (f) =>
        (q || group === "all" || f.category === group) &&
        `${f.name} ${fontLabel(f.name)}`.toLowerCase().includes(q),
    );
    const first = q
      ? []
      : recent.flatMap((n) => match.find((f) => f.name === n) ?? []);
    return [
      ...(q ? [] : [undefined]),
      ...first.map((f) => f.name),
      ...match.filter((f) => !first.includes(f)).map((f) => f.name),
    ];
  }, [query, group, recent]);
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
          <div
            ref={list}
            id={`${id}-list`}
            className="font-list"
            role="listbox"
            aria-label="Fonts"
          >
            {rows.map((name, i) => (
              <button
                key={name ?? "none"}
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
              </button>
            ))}
            {!rows.length && <p className="small muted">No fonts match.</p>}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
