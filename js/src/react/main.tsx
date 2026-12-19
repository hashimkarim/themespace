import { useId, type CSSProperties } from "react";
import { change, controls, valueOf } from "../core/controls";
import { appearances, type Settings } from "../core/settings";
import { Wireframe } from "./pictures";
import { useThemeSpace } from "./provider";

type Change = { onChange: (next: Settings) => void };
const tiles = [
  { mode: "system", label: "System", show: appearances },
  { mode: "light", label: "Light", show: ["light"] },
  { mode: "dark", label: "Dark", show: ["dark"] },
] as const;

/** System, light and dark, each a picture of the themes chosen for it. */
export function Modes({ settings, onChange }: Change & { settings: Settings }) {
  const id = useId();
  return (
    <fieldset className="tsp-section">
      <legend>Appearance</legend>
      <div className="tsp-tiles">
        {tiles.map(({ mode, label, show }) => (
          <label key={mode} className="tsp-tile">
            <input
              type="radio"
              name={id}
              checked={settings.mode === mode}
              onChange={() => onChange({ ...settings, mode })}
            />
            <Wireframe settings={settings} show={show} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Sliders({ onChange }: Change) {
  const { settings, appearance } = useThemeSpace();
  const id = useId();
  return (
    <section className="tsp-section" aria-labelledby={id}>
      <h3 id={id}>Interface</h3>
      {controls.map((control) => {
        const { key, label, hint, unit, min, max, step } = control;
        const value = valueOf(control, settings, appearance);
        return (
          <div key={key} className="tsp-slider">
            <div>
              <label htmlFor={id + key}>{label}</label>
              <p id={`${id}${key}-hint`}>{hint}</p>
            </div>
            {settings.changes[key] !== undefined && (
              <button
                type="button"
                className="tsp-quiet"
                aria-label={`Reset ${label.toLowerCase()}`}
                onClick={() => onChange(change(settings, control, undefined))}
              >
                Reset
              </button>
            )}
            <input
              id={id + key}
              type="range"
              {...{ min, max, step, value }}
              aria-describedby={`${id}${key}-hint`}
              aria-valuetext={value + unit}
              style={{ "--tsp-fill": `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
              onChange={(event) =>
                onChange(change(settings, control, event.target.valueAsNumber))
              }
            />
            <output htmlFor={id + key}>{value + unit}</output>
          </div>
        );
      })}
    </section>
  );
}
