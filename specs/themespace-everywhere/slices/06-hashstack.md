# 06 hashstack handoff

**Unlocks:** turning ThemeSpace on in hashstack installs the skill and the
CLI for every agent, and the hashstack panel can show your library and theme
the apps you tick.

hashstack's repo is owned by its own thread. This slice is a handoff, not
code here. The proposal was sent on 2026-12-18; record the reply below.

## Asked of hashstack

1. **Connector entry**, replacing today's manual one: a `skills-cli` source
   for this repo at a pinned commit with `skills/themespace`, and
   `requires: { bin: ["themespace"], install: { npm: "themespace",
   version: "<x.y.z>" } }`.
2. **Panel: library and apply.** Show `themespace list --json` (starters,
   published, and yours when signed in). To apply, the person ticks apps from
   `themespace apps --json`, sees `--dry-run` output, and confirms; hashstack
   runs `themespace apply <theme> --app <ticked> --yes`. hashstack never
   passes `--all` on its own.
3. **Status and undo** in the panel from `themespace status --json` and
   `themespace undo --app <name>`.
4. **Sign-in** from the panel runs `themespace login` and shows its code and
   link. hashstack never stores the token.
5. **Sync schedule** (after slice 07): declined, see the reply.
6. **Its own panels as a theme target:** if the gpui and Tauri panels can read
   a theme file, ThemeSpace adds a `hashstack` export target and CLI app.
   hashstack says what format and path it would read.

## ThemeSpace provides

- `--json` on `apps`, `list`, `status`, `apply --dry-run` and
  `undo --dry-run`, one entry per file touched (slices 01, 04 and 07).
- A tagged commit with the skill and an exact npm version (slices 02 and 05).

## Reply (2026-12-18)

- **1 Connector entry: fits as proposed.** It uses the `skills-cli` shape and
  the npm install recipe (hashstack commit 2667aea, not pushed yet). hashstack
  needs the repo, a full commit SHA where `skills add <repo> -l` lists
  `themespace`, and an exact version that exists on npm (its CI checks the
  registry). Ships as one manifest commit once slices 02 and 05 are done.
- **2–4 Library, apply, status, undo, sign-in: yes, but built into hashstack.**
  hashstack has no plugin surface for third-party UI and won't add one. Every
  panel write is an allowlisted hashstack command (`src/actions.ts`) with a
  `--dry-run --json` preview; the server runs only what previewed for the same
  request. So hashstack adds thin wrappers:
  `hashstack theme list|status` (read only), `hashstack theme apply <theme>
  --app <name>…` (preview maps `themespace apply --dry-run --json` into its
  Steps; the real run passes `--yes` only after that preview, with exactly the
  ticked apps), and `hashstack theme undo --app <name>`. Names are checked
  with a strict pattern; hashstack can never pass `--all`.
  **ThemeSpace owes:** a stable JSON contract for `apps`, `list`, `status` and
  `apply --dry-run`, with one entry per file an apply touches (app, path, one
  line saying what changes); `undo --dry-run --json` the same way.
  **Sign-in:** the panel streams `themespace login` and shows the code and
  link. The token stays in ThemeSpace's folder; `login` output (plain or
  `--json`) prints only the code and URL.
  This is a new hashstack panel page with its own spec, after its panel
  redesign.
- **5 Sync schedule: no.** hashstack has no scheduler on purpose; an unattended
  `sync --yes` breaks its preview-and-confirm rule. Instead: a hashstack health
  item ("N followed apps are behind") with a previewed Sync fix, which needs a
  "behind" field in `status --json`. Automatic sync, if wanted, is
  ThemeSpace's own opt-in timer (slice 07).
- **6 hashstack's panels as a target: yes, through one file hashstack owns.**
  `~/.config/hashstack/theme.json`, `version: 1`, `light` and `dark` objects
  with hashstack's role names plus optional `font` and `radius`. hashstack
  validates it and maps it per panel (web and Tauri get a same-origin
  stylesheet; gpui gets gpui-component's theme). **Don't build the export
  target until hashstack sends the exact role list.**
