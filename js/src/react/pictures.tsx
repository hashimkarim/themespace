import { useId } from "react";
import { resolve, type Appearance } from "../../../web/lib/theme";
import { worn } from "../core/controls";
import { wireframe } from "../core/preview";
import type { Settings } from "../core/settings";

const icon = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;
export const Sun = () => (
  <svg {...icon}>
    <circle cx="12" cy="12" r="4.5" fill="currentColor" />
    <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
);
export const Moon = () => (
  <svg {...icon}>
    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" fill="currentColor" />
  </svg>
);
export const Dots = () => (
  <svg {...icon} strokeWidth={3}>
    <path d="M5 12h.01M12 12h.01M19 12h.01" />
  </svg>
);

/** An app wearing the themes in use; two halves when it follows the computer. */
export function Wireframe({
  settings,
  show,
}: {
  settings: Settings;
  show: readonly Appearance[];
}) {
  const clip = useId();
  return (
    <svg className="tsp-wireframe" viewBox="0 0 100 60" aria-hidden>
      <clipPath id={clip}>
        <rect x="50" width="50" height="60" />
      </clipPath>
      {show.map((appearance, i) => (
        <g key={appearance} clipPath={i ? `url(#${clip})` : undefined}>
          {wireframe(resolve(worn(settings, appearance), appearance)).map(
            ({ kind, color, radius, ...area }, at) => (
              <rect
                key={at}
                {...area}
                rx={radius}
                fill={color}
                fillOpacity={kind === "line" ? 0.25 : undefined}
                stroke={kind === "outlined" ? "#7f7f7f" : undefined}
                strokeOpacity={0.25}
                strokeWidth={0.5}
              />
            ),
          )}
        </g>
      ))}
    </svg>
  );
}
