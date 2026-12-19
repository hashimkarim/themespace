import { useId, useRef, useState, type ReactNode } from "react";
import { hexPattern, type Appearance } from "../../../web/lib/theme";
import { roles, saveDraft, setColor, type Draft } from "../core/draft";
import { appearances, defaultSettings, has } from "../core/settings";
import type { Message } from "./panel";
import { Wireframe } from "./pictures";
import { useThemeSpace } from "./provider";

/** Makes or changes a theme. Nothing changes in the app until it's saved. */
export function Editor({
  draft: first,
  message,
  onMessage,
  onDone,
}: {
  draft: Draft;
  message: ReactNode;
  onMessage: (message?: Message) => void;
  onDone: (said?: string) => void;
}) {
  const { settings, setSettings, appearance: now } = useThemeSpace();
  const [draft, setDraft] = useState(first);
  const halves = appearances.filter((a) => has(draft.theme, a));
  const [editing, setEditing] = useState<Appearance>(halves.includes(now) ? now : halves[0]);
  const id = useId();
  const name = useRef<HTMLInputElement>(null);
  const [unnamed, setUnnamed] = useState(false);
  const palette = draft.theme.modes[editing]!;
  function save() {
    try {
      const saved = saveDraft(settings, draft);
      setSettings(saved.settings);
      onDone(`Saved ${saved.theme.name}.`);
    } catch (error) {
      onMessage({ text: (error as Error).message, problem: true });
      if (draft.name.trim()) return;
      setUnnamed(true);
      name.current?.focus();
    }
  }
  return (
    <form
      className="tsp-page"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <div className="tsp-heading">
        <h3 tabIndex={-1} data-tsp-start>
          {draft.isEdit ? "Edit theme" : "Create a theme"}
        </h3>
        <div className="tsp-row">
          <button type="button" className="tsp-button" onClick={() => onDone()}>
            Cancel
          </button>
          <button className="tsp-button tsp-primary">Save theme</button>
        </div>
      </div>
      {message}
      <div className="tsp-heading">
        <div className="tsp-row tsp-entry">
          <label htmlFor={id}>Name</label>
          <input
            ref={name}
            id={id}
            className="tsp-input"
            value={draft.name}
            maxLength={80}
            aria-invalid={unnamed}
            onChange={(event) => {
              setDraft({ ...draft, name: event.target.value });
              setUnnamed(false);
              onMessage(undefined);
            }}
          />
        </div>
        {/* A theme with one half has nothing to switch to. */}
        {halves.length > 1 && (
          <div className="tsp-tabs" role="group" aria-label="Which colours to edit">
            {halves.map((appearance) => (
              <button
                key={appearance}
                type="button"
                aria-pressed={editing === appearance}
                onClick={() => setEditing(appearance)}
              >
                {appearance === "light" ? "Light" : "Dark"}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="tsp-editor">
        <Wireframe
          settings={{ ...defaultSettings, [editing]: draft.theme }}
          show={[editing]}
        />
        <div className="tsp-colors">
          {roles.map((role) => {
            const color = palette[role.key];
            const set = (next: string) => setDraft((d) => setColor(d, role, editing, next));
            return (
              <div key={role.key}>
                <span>{role.label}</span>
                <HexInput label={`${role.label} code`} value={color} onChange={set} />
                <input
                  type="color"
                  aria-label={`${role.label} colour`}
                  value={color}
                  onChange={(event) => set(event.target.value)}
                />
              </div>
            );
          })}
        </div>
      </div>
    </form>
  );
}

/** Takes a colour once it's complete; leaving it half typed puts the old one back. */
function HexInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [typed, setTyped] = useState<string>();
  return (
    <input
      className="tsp-input"
      aria-label={label}
      value={typed ?? value}
      maxLength={7}
      spellCheck={false}
      autoComplete="off"
      onChange={(event) => {
        const text = event.target.value.trim();
        setTyped(text);
        const color = text.startsWith("#") ? text : `#${text}`;
        if (hexPattern.test(color)) onChange(color);
      }}
      onBlur={() => setTyped(undefined)}
    />
  );
}
