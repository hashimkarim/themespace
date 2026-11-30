"use client";
import { useState } from "react";
import { Check, Globe2, Link2, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  fontRoleLabels,
  fontRoles,
  packFamilies,
  parseFontPack,
  starterPacks,
  type FontPack,
  type PublishedFontPack,
} from "@/lib/fonts";
import { slugify } from "@/lib/theme";
import { fontVariable } from "@/lib/preferences";
import { FontPicker } from "./font-picker";

const css = (family: string | undefined, fallback: string) =>
  family ? `${fontVariable(family)}, ${fallback}` : undefined;

export const newPackId = (name: string) =>
  `${slugify(name).slice(0, 48)}-${crypto.randomUUID().slice(0, 8)}`;

/** Live sample: each line set in the family its role resolves to. */
export function FontSample({ pack }: { pack: Pick<FontPack, "fonts"> }) {
  const f = packFamilies(pack.fonts);
  return (
    <div className="font-sample">
      <b style={{ fontFamily: css(f.heading, "sans-serif") }}>
        Make it feel like you
      </b>
      <p style={{ fontFamily: css(f.body, "sans-serif") }}>
        The quick brown fox jumps over the lazy dog.
      </p>
      <div>
        <span style={{ fontFamily: css(f.ui, "sans-serif") }}>Get started</span>
        <code style={{ fontFamily: css(f.mono, "monospace") }}>
          const home = true;
        </code>
      </div>
    </div>
  );
}

export function PackEditor({
  start,
  onSave,
  onCancel,
}: {
  start: FontPack;
  onSave: (pack: FontPack) => Promise<void>;
  onCancel: () => void;
}) {
  const [pack, setPack] = useState(start),
    [error, setError] = useState(""),
    [saving, setSaving] = useState(false);
  return (
    <form
      className="panel pack-editor"
      aria-label="Font pack editor"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        setError("");
        try {
          await onSave(parseFontPack(pack));
        } catch (cause) {
          setError(
            cause instanceof Error ? cause.message : "Could not save the pack.",
          );
        } finally {
          setSaving(false);
        }
      }}
    >
      <div className="style-controls">
        <label>
          Pack name
          <input
            maxLength={80}
            value={pack.name}
            onChange={(e) => setPack({ ...pack, name: e.target.value })}
          />
        </label>
        <label>
          Creator name
          <input
            maxLength={80}
            value={pack.author}
            onChange={(e) => setPack({ ...pack, author: e.target.value })}
          />
        </label>
        {fontRoles.map((role) => (
          <label key={role}>
            {fontRoleLabels[role]}
            <FontPicker
              label={`${fontRoleLabels[role]} font`}
              none={
                role === "heading" || role === "ui"
                  ? "Same as body text"
                  : "Website default"
              }
              category={role === "mono" ? "mono" : "all"}
              value={pack.fonts[role]}
              onValueChange={(family) => {
                const fonts = { ...pack.fonts };
                if (family) fonts[role] = family;
                else delete fonts[role];
                setPack({ ...pack, fonts });
              }}
            />
          </label>
        ))}
        {error && (
          <p className="error-text small" role="alert">
            {error}
          </p>
        )}
        <div className="heading-actions">
          <button className="primary-button" disabled={saving}>
            <Check size={14} />
            Save pack
          </button>
          <button type="button" className="secondary-button" onClick={onCancel}>
            <X size={14} />
            Cancel
          </button>
        </div>
      </div>
      <FontSample pack={pack} />
    </form>
  );
}

export function FontPacksPage({
  mine,
  community,
  error,
  signedIn,
  activeId,
  themeName,
  themePackId,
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
  activeId?: string;
  themeName: string;
  themePackId?: string;
  onSave: (pack: FontPack) => Promise<void>;
  onDelete: (pack: FontPack) => Promise<void>;
  onUse: (pack: FontPack | null) => void;
  onAttach: (pack: FontPack | null) => void;
  onPublish: (pack: FontPack) => Promise<void>;
}) {
  const [editing, setEditing] = useState<FontPack | null>(null);
  const copyOf = (pack: FontPack): FontPack => ({
    ...pack,
    id: newPackId(pack.name),
    name: `${pack.name} copy`.slice(0, 80),
    author: "You",
  });
  const card = (pack: FontPack, key: string, own: boolean, credit: string) => (
    <article key={key} className="panel pack-card">
      <FontSample pack={pack} />
      <div className="pack-info">
        <div>
          <strong>{pack.name}</strong>
          <span className="small muted">{credit}</span>
        </div>
        <span className="small muted">
          {[...new Set(Object.values(pack.fonts))].join(" · ")}
        </span>
      </div>
      <div className="pack-actions">
        <button
          className="secondary-button"
          aria-pressed={themePackId === pack.id}
          aria-label={`Attach ${pack.name} to ${themeName}`}
          onClick={() => onAttach(themePackId === pack.id ? null : pack)}
        >
          <Link2 size={14} />
          {themePackId === pack.id ? "Attached to theme" : "Attach to theme"}
        </button>
        <button
          className="secondary-button"
          aria-pressed={activeId === pack.id}
          aria-label={`Use ${pack.name} on this site`}
          onClick={() => onUse(activeId === pack.id ? null : pack)}
        >
          <Check size={14} />
          {activeId === pack.id ? "In use here" : "Use here"}
        </button>
        <button
          className="icon-button"
          aria-label={own ? `Edit ${pack.name}` : `Customize ${pack.name}`}
          title={own ? "Edit" : "Make your own copy"}
          onClick={() => {
            setEditing(own ? pack : copyOf(pack));
            window.scrollTo({ top: 0 });
          }}
        >
          <Pencil size={15} />
        </button>
        {own && (
          <>
            <button
              className="icon-button"
              aria-label={`Publish ${pack.name}`}
              title={signedIn ? "Publish" : "Sign in to publish"}
              disabled={!signedIn}
              onClick={() => void onPublish(pack)}
            >
              <Globe2 size={15} />
            </button>
            <button
              className="icon-button"
              aria-label={`Delete ${pack.name}`}
              title="Delete"
              onClick={() => void onDelete(pack)}
            >
              <Trash2 size={15} />
            </button>
          </>
        )}
      </div>
    </article>
  );
  return (
    <>
      <div className="studio-heading">
        <div>
          <p className="eyebrow">A VOICE FOR YOUR COLORS</p>
          <h1>Find your type.</h1>
          <p className="subheading">
            Use a font pack on its own, or attach it to {themeName}.
          </p>
        </div>
        <button
          className="secondary-button"
          onClick={() =>
            setEditing({
              ...starterPacks[0],
              id: newPackId("my-fonts"),
              name: "My fonts",
              author: "You",
              description: "",
            })
          }
        >
          <Plus size={14} />
          Make a font pack
        </button>
      </div>
      {error && <div className="notice warning">{error}</div>}
      {editing && (
        <PackEditor
          key={editing.id}
          start={editing}
          onCancel={() => setEditing(null)}
          onSave={async (pack) => {
            await onSave(pack);
            setEditing(null);
          }}
        />
      )}
      {mine.length > 0 && (
        <>
          <div className="catalog-section-label">
            <span>Your packs{signedIn ? "" : " · saved in this browser"}</span>
          </div>
          <div className="pack-grid">
            {mine.map((p) => card(p, `mine-${p.id}`, true, `By ${p.author}`))}
          </div>
        </>
      )}
      <div className="catalog-section-label">
        <span>Starter packs</span>
      </div>
      <div className="pack-grid">
        {starterPacks.map((p) => card(p, p.id, false, p.description))}
      </div>
      {community.length > 0 && (
        <>
          <div className="catalog-section-label">
            <span>From the community</span>
          </div>
          <div className="pack-grid">
            {community.map((e) =>
              card(e.pack, e.id, false, `By ${e.pack.author} · v${e.version}`),
            )}
          </div>
        </>
      )}
    </>
  );
}
