"use client";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
} from "react";
import {
  Check,
  Globe2,
  Moon,
  Plus,
  Shuffle,
  Sun,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import {
  fontRoleLabels,
  fontRoles,
  packFamilies,
  parseFontPack,
  starterPacks,
  type FontFamilies,
  type FontPack,
  type FontRole,
  type PublishedFontPack,
} from "@/lib/fonts";
import { sameFonts, samples, shuffleFonts } from "@/lib/font-samples";
import {
  fontCatalog,
  isOwnFont,
  languages,
  resolve,
  slugify,
  type Appearance,
  type Theme,
} from "@/lib/theme";
import { fontVariable } from "@/lib/preferences";
import { FontBrowser, fontLabel } from "./font-picker";
import { CodeSpecimen } from "./code-specimen";
import { addFonts, useOwnFonts } from "./use-own-fonts";

const css = (family: string | undefined, fallback: string) =>
  family ? `${fontVariable(family)}, ${fallback}` : undefined;
export const newPackId = (name: string) =>
  `${slugify(name).slice(0, 48)}-${crypto.randomUUID().slice(0, 8)}`;

/** What's being dressed: one kind of text, or all of it. */
type Slot = FontRole | "all";
const slots: Slot[] = ["all", ...fontRoles];
const slotLabel = (slot: Slot) =>
  slot === "all" ? "Everything" : fontRoleLabels[slot];
const DRAFT = "themespace:font-mix";
const readDraft = (): FontPack | null => {
  try {
    return parseFontPack(JSON.parse(localStorage.getItem(DRAFT) ?? ""));
  } catch {
    return null;
  }
};
const ofKind = (...kinds: string[]) =>
  fontCatalog
    .filter((f) => f.files.length && kinds.includes(f.category))
    .map((f) => f.name);

/** What a font is, in a line: its weights, its languages, and its terms. */
function FontFacts({ family }: { family?: string }) {
  const own = useOwnFonts();
  const font = fontCatalog.find((f) => f.name === family);
  if (!family) return null;
  if (isOwnFont(family))
    return (
      <p className="fit-facts">
        {own.added.includes(family)
          ? `${family} is yours, kept in this browser. Others see a system font.`
          : `${family} shows wherever it's installed, and a system font elsewhere.`}
      </p>
    );
  if (!font?.files.length)
    return <p className="fit-facts">The font each device already has.</p>;
  const weights = font.files.map(([, weight]) => weight);
  const writes = languages
    .filter(([script]) => font.scripts.some(([s]) => s === script))
    .map(([, label]) => label);
  return (
    <p className="fit-facts">
      {weights.some((w) => w.includes(" "))
        ? `Every weight from ${weights[0].replace(" ", " to ")}.`
        : weights.length > 1
          ? `Weights ${weights.join(", ")}.`
          : `One weight, ${weights[0]}.`}{" "}
      Writes {["Latin", ...writes].join(", ")}.{" "}
      <a
        href={`/typefaces/licenses/${font.files[0][0].replace(/-latin-.*/, "")}.txt`}
        target="_blank"
        rel="noreferrer"
      >
        Open license
      </a>
    </p>
  );
}

/** Text you can select a kind of, and rewrite in place. */
function Words({
  as: Tag,
  text,
  label,
  className,
  style,
  onFocus,
}: {
  as: "p" | "div";
  text: string;
  label: string;
  className: string;
  style?: CSSProperties;
  onFocus: () => void;
}) {
  const el = useRef<HTMLElement | null>(null);
  // Outside React's hands, so typing in it is never undone by a render.
  useEffect(() => {
    if (el.current) el.current.textContent = text;
  }, [text]);
  return (
    <Tag
      ref={(node: HTMLElement | null) => {
        el.current = node;
      }}
      className={className}
      style={style}
      role="textbox"
      aria-multiline
      aria-label={`${label} sample, editable`}
      tabIndex={0}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck={false}
      onFocus={onFocus}
    />
  );
}

export function FontPacksPage({
  mine,
  community,
  error,
  signedIn,
  activePack,
  theme,
  appearance,
  onSave,
  onDelete,
  onUse,
  onAttach,
  onPublish,
}: {
  mine: FontPack[];
  community: PublishedFontPack[];
  error: string;
  signedIn: boolean;
  activePack?: FontPack;
  theme: Theme;
  appearance: Appearance;
  onSave: (pack: FontPack) => Promise<void>;
  onDelete: (pack: FontPack) => Promise<void>;
  onUse: (pack: FontPack | null) => void;
  onAttach: (pack: FontPack | null) => void;
  onPublish: (pack: FontPack) => Promise<void>;
}) {
  const [history, setHistory] = useState<FontPack[]>([starterPacks[5]]),
    [slot, setSlot] = useState<Slot>("heading"),
    [trial, setTrial] = useState<{ fonts: FontFamilies } | null>(null),
    [shelf, setShelf] = useState<"packs" | "fonts">("packs"),
    [script, setScript] = useState(""),
    [size, setSize] = useState(17),
    [mode, setMode] = useState<Appearance>(appearance),
    [problem, setProblem] = useState(""),
    [dropping, setDropping] = useState(false);
  const drag = useRef(0);
  const root = useRef<HTMLDivElement>(null);
  const pack = history[history.length - 1];
  // What was on the stage last time, or what the theme wears.
  useEffect(() => {
    const start =
      readDraft() ??
      (Object.keys(theme.fonts).length
        ? {
            ...starterPacks[0],
            id: theme.fontPack?.id ?? "theme-fonts",
            name: theme.fontPack?.name ?? `${theme.name} fonts`,
            author: theme.fontPack?.author ?? "You",
            description: "",
            fonts: theme.fonts,
          }
        : null);
    // Only the browser knows, so it can't be rendered ahead.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (start) setHistory([start]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const show = (next: FontPack) => {
    setTrial(null);
    setHistory((all) => [...all.slice(-49), next]);
    try {
      localStorage.setItem(DRAFT, JSON.stringify(next));
    } catch {}
  };
  const undo = () => {
    setTrial(null);
    setHistory((all) => (all.length > 1 ? all.slice(0, -1) : all));
  };
  const saved = mine.find((p) => p.id === pack.id);
  const unsaved =
    !saved || saved.name !== pack.name || !sameFonts(saved.fonts, pack.fonts);
  /** Changing a pack that isn't yours makes your own version of it. */
  const changed = (fonts: FontFamilies): FontPack =>
    saved || pack.author === "You"
      ? { ...pack, fonts }
      : {
          ...pack,
          id: newPackId(pack.name),
          name: `${pack.name.slice(0, 76)} mix`,
          author: "You",
          description: "",
          fonts,
        };
  const dressed = (to: Slot, family?: string): FontFamilies => {
    if (to === "all")
      return family
        ? { body: family, heading: family, ui: family, mono: family }
        : {};
    const fonts = { ...pack.fonts };
    if (family) fonts[to] = family;
    else delete fonts[to];
    return fonts;
  };
  const worn = (from: FontFamilies, to: Slot) =>
    to === "all"
      ? fontRoles.every((role) => from[role] === from.body)
        ? from.body
        : undefined
      : from[to];
  const fonts = packFamilies(trial?.fonts ?? pack.fonts);
  const none = (to: Slot) =>
    to === "heading" || to === "ui"
      ? "Same as body text"
      : to === "all"
        ? "Mixed"
        : "Website default";
  const aim = (to: Slot) => {
    const el = root.current?.querySelector<HTMLElement>(`[data-part="${to}"]`);
    const box = el?.parentElement;
    if (el && box && !el.contains(document.activeElement)) {
      const top = el.offsetTop - box.offsetTop;
      if (
        top < box.scrollTop ||
        top + el.offsetHeight > box.scrollTop + box.clientHeight
      )
        box.scrollTo({ top: top - 16 });
    }
    setSlot(to);
    setShelf("fonts");
    setTrial(null);
  };
  const sample = samples[script] ?? samples[""];
  const c = useMemo(
    () => resolve(theme, theme.modes[mode] ? mode : theme.defaultAppearance),
    [theme, mode],
  );
  const onSite = !!activePack && sameFonts(activePack.fonts, pack.fonts);
  const onTheme =
    Object.keys(theme.fonts).length > 0 && sameFonts(theme.fonts, pack.fonts);
  const attempt = (work: () => Promise<unknown>) => {
    setProblem("");
    work().catch((cause: unknown) =>
      setProblem(
        cause instanceof Error ? cause.message : "That didn't work. Try again.",
      ),
    );
  };
  const empty = !Object.keys(pack.fonts).length;
  const save = async () => {
    const next = parseFontPack(
      saved || pack.author === "You" ? pack : changed(pack.fonts),
    );
    await onSave(next);
    show(next);
    setShelf("packs");
    return next;
  };
  const dropped = (e: DragEvent) => {
    e.preventDefault();
    drag.current = 0;
    setDropping(false);
    const files = [...e.dataTransfer.files];
    if (files.length)
      attempt(async () => {
        const family = await addFonts(files);
        if (!family) return;
        show(changed(dressed(slot, family)));
        setShelf("fonts");
      });
  };
  const stage = {
    "--fit-bg": c.background,
    "--fit-panel": c.surface,
    "--fit-fg": c.foreground,
    "--fit-muted": c.muted,
    "--fit-line": c.border,
    "--fit-accent": c.accent,
    "--fit-fill": c.accentFill,
    "--fit-on-fill": c.accentForeground,
    "--fit-keyword": c.syntaxKeyword,
    "--fit-string": c.syntaxString,
    "--fit-number": c.syntaxNumber,
    "--fit-function": c.syntaxFunction,
    "--fit-type": c.syntaxType,
    "--fit-comment": c.syntaxComment,
    "--fit-selection": c.selection,
    "--fit-base": `${size}px`,
    "--fit-radius": `${theme.style.radius}px`,
    fontFamily: css(fonts.body, "system-ui, sans-serif"),
  } as CSSProperties;
  const part = (role: FontRole) => ({
    "data-part": role,
    "data-on": slot === role || slot === "all" || undefined,
    "data-label": fontRoleLabels[role],
  });
  const shelfRow = (
    item: FontPack,
    own: boolean,
    credit: string,
    key: string,
  ) => {
    const f = packFamilies(item.fonts);
    const current = item.id === pack.id;
    return (
      <li key={key}>
        <button
          type="button"
          className="fit-pack"
          aria-current={current || undefined}
          aria-label={`Try ${item.name}`}
          onPointerEnter={() => setTrial({ fonts: item.fonts })}
          onPointerLeave={() => setTrial(null)}
          onClick={() => show(item)}
        >
          <b style={{ fontFamily: css(f.heading, "sans-serif") }}>
            {item.name}
          </b>
          <span style={{ fontFamily: css(f.body, "sans-serif") }}>
            {credit}
          </span>
        </button>
        {own && (
          <button
            type="button"
            className="icon-button"
            aria-label={`Delete ${item.name}`}
            title="Delete"
            onClick={() => attempt(() => onDelete(item))}
          >
            <Trash2 size={14} />
          </button>
        )}
      </li>
    );
  };
  return (
    <div
      ref={root}
      className="fit"
      data-dropping={dropping || undefined}
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        drag.current++;
        setDropping(true);
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDragLeave={() => {
        drag.current = Math.max(0, drag.current - 1);
        if (!drag.current) setDropping(false);
      }}
      onDrop={dropped}
    >
      <h1 className="sr-only">Fonts</h1>
      <section className="fit-stage" style={stage} aria-label="Fitting room">
        <header className="fit-tools">
          <span>In {theme.name}&apos;s colors. Click to rewrite.</span>
          <label className="fit-size">
            <span className="sr-only">Text size</span>
            <input
              type="range"
              min={12}
              max={26}
              value={size}
              onChange={(e) => setSize(+e.target.value)}
            />
            <output>{size}</output>
          </label>
          {theme.modes.dark && theme.modes.light && (
            <button
              type="button"
              aria-label={mode === "dark" ? "Show in light" : "Show in dark"}
              onClick={() => setMode(mode === "dark" ? "light" : "dark")}
            >
              {mode === "dark" ? <Sun size={15} /> : <Moon size={15} />}
            </button>
          )}
        </header>
        <div
          className="fit-page"
          data-script={script || undefined}
          dir={sample.rtl ? "rtl" : undefined}
        >
          <div {...part("heading")}>
            <Words
              as="div"
              className="fit-heading"
              label="Headings"
              text={sample.heading}
              style={{ fontFamily: css(fonts.heading, "sans-serif") }}
              onFocus={() => aim("heading")}
            />
          </div>
          <div {...part("body")}>
            <Words
              as="p"
              className="fit-body"
              label="Body text"
              text={sample.body}
              onFocus={() => aim("body")}
            />
          </div>
          <div
            {...part("ui")}
            className="fit-ui"
            style={{ fontFamily: css(fonts.ui, "sans-serif") }}
          >
            <button type="button" onClick={() => aim("ui")}>
              {sample.button}
            </button>
            <button type="button" className="plain" onClick={() => aim("ui")}>
              0123456789
            </button>
            <span>Aa Bb Cc @ &amp; ?!</span>
          </div>
          <div {...part("mono")} dir="ltr">
            <CodeSpecimen
              style={{ fontFamily: css(fonts.mono, "ui-monospace, monospace") }}
              onFocus={() => slot !== "mono" && aim("mono")}
            />
          </div>
        </div>
        <div className="fit-bar">
          <input
            className="fit-name"
            aria-label="Pack name"
            maxLength={80}
            value={pack.name}
            onChange={(e) =>
              setHistory((all) => [
                ...all.slice(0, -1),
                {
                  ...(saved || pack.author === "You"
                    ? pack
                    : changed(pack.fonts)),
                  name: e.target.value,
                },
              ])
            }
          />
          <div className="fit-bar-tools">
            <button
              type="button"
              className="icon-button"
              aria-label="Undo"
              title="Undo"
              disabled={history.length < 2}
              onClick={undo}
            >
              <Undo2 size={16} />
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() =>
                show(
                  changed(
                    shuffleFonts({
                      text: ofKind("sans", "serif"),
                      heading: ofKind("sans", "serif", "display"),
                      mono: ofKind("mono"),
                    }),
                  ),
                )
              }
            >
              <Shuffle size={14} />
              Shuffle
            </button>
          </div>
          <div className="fit-actions">
            <button
              type="button"
              className="secondary-button"
              aria-pressed={onSite}
              disabled={empty}
              onClick={() => onUse(onSite ? null : pack)}
            >
              {onSite && <Check size={14} />}
              {onSite ? "On this site" : "Use on this site"}
            </button>
            <button
              type="button"
              className="secondary-button"
              aria-pressed={onTheme}
              disabled={empty}
              onClick={() => onAttach(onTheme ? null : pack)}
            >
              {onTheme && <Check size={14} />}
              {onTheme ? `On ${theme.name}` : `Attach to ${theme.name}`}
            </button>
            {saved && !unsaved ? (
              <button
                type="button"
                className="primary-button"
                disabled={!signedIn}
                title={signedIn ? undefined : "Sign in to publish"}
                onClick={() => attempt(() => onPublish(saved))}
              >
                <Globe2 size={14} />
                Publish
              </button>
            ) : (
              <button
                type="button"
                className="primary-button"
                disabled={empty || !pack.name.trim()}
                onClick={() => attempt(save)}
              >
                Save pack
              </button>
            )}
          </div>
        </div>
      </section>

      <aside className="fit-shelf" aria-label="Font library">
        <div className="fit-slots" role="group" aria-label="Choose a font for">
          {slots.map((to) => {
            const family = worn(pack.fonts, to);
            return (
              <div key={to} data-on={slot === to || undefined}>
                <button
                  type="button"
                  aria-pressed={slot === to}
                  aria-label={`${slotLabel(to)} font`}
                  onClick={() => aim(to)}
                >
                  <small>{slotLabel(to)}</small>
                  <b
                    style={
                      family ? { fontFamily: fontVariable(family) } : undefined
                    }
                    data-none={!family || undefined}
                  >
                    {family ? fontLabel(family) : none(to)}
                  </b>
                </button>
                {to !== "all" && family && (
                  <button
                    type="button"
                    className="fit-clear"
                    aria-label={`Clear ${slotLabel(to)} font`}
                    onClick={() => show(changed(dressed(to)))}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <div className="fit-tabs" role="tablist" aria-label="Library">
          <button
            type="button"
            role="tab"
            aria-selected={shelf === "packs"}
            onClick={() => setShelf("packs")}
          >
            Packs
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={shelf === "fonts"}
            onClick={() => setShelf("fonts")}
          >
            Fonts
          </button>
          <button
            type="button"
            className="fit-new"
            onClick={() => {
              show({
                ...starterPacks[0],
                id: newPackId("my-fonts"),
                name: "My fonts",
                author: "You",
                description: "",
              });
              aim("all");
            }}
          >
            <Plus size={14} />
            New pack
          </button>
        </div>
        {(error || problem) && (
          <p className="error-text small" role="alert">
            {problem || error}
          </p>
        )}
        {shelf === "packs" ? (
          <div className="fit-packs">
            {mine.length > 0 && (
              <>
                <h2>{signedIn ? "Yours" : "Yours, in this browser"}</h2>
                <ul>
                  {mine.map((p) =>
                    shelfRow(
                      p,
                      true,
                      [...new Set(Object.values(p.fonts))]
                        .map(fontLabel)
                        .join(", "),
                      `mine-${p.id}`,
                    ),
                  )}
                </ul>
              </>
            )}
            <h2>Starters</h2>
            <ul>
              {starterPacks.map((p) => shelfRow(p, false, p.description, p.id))}
            </ul>
            {community.length > 0 && (
              <>
                <h2>Community</h2>
                <ul>
                  {community.map((e) =>
                    shelfRow(e.pack, false, `By ${e.pack.author}`, e.id),
                  )}
                </ul>
              </>
            )}
          </div>
        ) : (
          <div
            className="fit-fonts"
            onPointerLeave={() => setTrial(null)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) setTrial(null);
            }}
          >
            <FontBrowser
              key={slot}
              label={slotLabel(slot)}
              value={worn(pack.fonts, slot)}
              none={slot === "all" ? "No fonts" : none(slot)}
              category={slot === "mono" ? "mono" : "all"}
              script={script}
              onScript={(next) => {
                setTrial(null);
                setScript(next);
              }}
              onTry={(family) => setTrial({ fonts: dressed(slot, family) })}
              onChoose={(family) => show(changed(dressed(slot, family)))}
            />
            <FontFacts family={worn(trial?.fonts ?? pack.fonts, slot)} />
          </div>
        )}
      </aside>
      <div className="fit-drop" aria-hidden>
        <p>Drop to wear it. Font files stay in this browser.</p>
      </div>
    </div>
  );
}
