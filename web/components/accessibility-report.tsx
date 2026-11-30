"use client";
import { useMemo, useState } from "react";
import { Wand2 } from "lucide-react";
import {
  auditColorBlind,
  auditContrast,
  fixContrast,
  makeAccessible,
  visions,
  type Level,
} from "@/lib/accessibility";
import type { Appearance, Theme } from "@/lib/theme";

/** Who can read this theme, and one step to let everyone. */
export function AccessibilityReport({
  theme,
  mode,
  onChange,
}: {
  theme: Theme;
  mode: Appearance;
  onChange: (next: Theme, message: string) => void;
}) {
  const [level, setLevel] = useState<Level>("AA"),
    [all, setAll] = useState(false);
  const checks = useMemo(
      () => auditContrast(theme, mode, level),
      [theme, mode, level],
    ),
    confused = useMemo(() => auditColorBlind(theme, mode), [theme, mode]);
  const failing = checks.filter((check) => !check.pass);
  const shown = all ? checks : failing;
  const seen = [...new Set(confused.map((c) => c.vision))].map((vision) => ({
    vision,
    pairs: confused
      .filter((c) => c.vision === vision)
      .map((c) => `${c.a} and ${c.b}`)
      .join(", "),
  }));
  return (
    <section className="contrast-summary" aria-label="Accessibility">
      <div className="contrast-head">
        <span role="status">
          {failing.length
            ? `${failing.length} of ${checks.length} hard to read`
            : `All ${checks.length} readable`}
        </span>
        <span className="contrast-levels" role="group" aria-label="Standard">
          {(["AA", "AAA"] as const).map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={level === name}
              title={
                name === "AA"
                  ? "WCAG AA: text at 4.5:1 or more"
                  : "WCAG AAA: text at 7:1 or more"
              }
              onClick={() => setLevel(name)}
            >
              {name}
            </button>
          ))}
        </span>
        {failing.length > 0 && (
          <button
            type="button"
            className="contrast-fix-btn"
            onClick={() =>
              onChange(
                fixContrast(theme, mode, level),
                `Every ${mode} color reads at ${level} now. Undo brings the old ones back.`,
              )
            }
          >
            <Wand2 size={11} />
            Fix contrast
          </button>
        )}
      </div>
      {shown.length > 0 && (
        <div className="contrast-grid">
          {shown.map((check) => (
            <div
              key={check.id}
              className="contrast-pair"
              title={`${check.label}: ${check.ratio.toFixed(2)}:1, needs ${check.target}:1`}
            >
              <span
                className="contrast-sample"
                style={{ background: check.bg, color: check.fg }}
              >
                Aa
              </span>
              <span className="contrast-pair-label">{check.label}</span>
              <b className={check.pass ? "contrast-good" : "contrast-warn"}>
                {check.ratio.toFixed(1)}
              </b>
            </div>
          ))}
        </div>
      )}
      <button
        type="button"
        className="contrast-more"
        aria-expanded={all}
        onClick={() => setAll(!all)}
      >
        {all ? "Show problems only" : "Show every check"}
      </button>
      <div className="contrast-head contrast-vision">
        <span role="status">
          {confused.length
            ? "Some status colors look alike to color-blind people"
            : "Status colors stay apart for color-blind people"}
        </span>
        {confused.length > 0 && (
          <button
            type="button"
            className="contrast-fix-btn"
            onClick={() =>
              onChange(
                makeAccessible(theme, mode, level),
                "Success, warning, and error are easy to tell apart now.",
              )
            }
          >
            <Wand2 size={11} />
            Tell apart
          </button>
        )}
      </div>
      {seen.map(({ vision, pairs }) => (
        <p className="contrast-note" key={vision}>
          {visions[vision].label}: {pairs}
        </p>
      ))}
    </section>
  );
}
