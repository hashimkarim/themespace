# Theme format: style

A theme's `style` holds the choices that aren't colours. Every field is a
number, and a theme saved before a field existed reads it as its default.
That default must change nothing, so older themes export byte for byte as
they did. New fields are added this way instead of raising `schemaVersion`,
which older Companion and CLI versions refuse.

| Field | Range | Default | Means |
| --- | --- | --- | --- |
| `size` | 11–22 px | 14 | Base interface text size. |
| `codeSize` | 10–18 px | `size`, clamped | Code, diffs, and the terminal. Exported only when it differs from `size`. |
| `radius` | 0–24 px | 8 | Corner radius. |
| `spacing` | 2–8 px | 4 | Spacing unit. |
| `shadow` | 0–1 | 0.2 | Shadow strength. |
| `motion` | 0–600 ms | 150 | Transition duration. |
| `contrast` | 50–200 % | 100 | Below 100 fades text and borders toward the background; above 100 pushes text toward black or white and borders toward the text. |
| `glass` | 40–100 % | 100 | How solid menus, dialogs and popovers are. 100 is fully solid. |

## Where they apply

- **Contrast** is applied when colours are resolved, so every export,
  preview and the accessibility report already include it. It adjusts the
  foreground, muted text, comments and borders, including colours a theme
  overrides.
- **Glass** and **code size** have no colour, so only exports that can carry
  them do: CSS, Tailwind and shadcn as `--ts-glass` and `--ts-code-size`,
  and the design tokens file. They are written only when not at their default.
- App files that hold colours only, such as T3 Code's theme file, can't carry
  glass or sizes. Those stay app settings there.
- Older Companion versions keep only the fields they know. If one of them
  edits a synced theme, the new fields return to their defaults.
