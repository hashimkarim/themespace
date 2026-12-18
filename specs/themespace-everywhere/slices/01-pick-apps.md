# 01 The CLI only themes the apps you pick

**Unlocks:** applying a theme can never surprise anyone. Everything later
(hashstack's panel, sync) calls `apply` with an explicit app list.

**Today:** `themespace apply nord` themes every supported app it finds
(`cli/src/main.ts`, the `apply` branch). `--yes` skips the question, so
`apply nord --yes` changes everything silently.

## Contract

- `themespace apply <theme>` with no `--app` and no `--all`:
  - In a terminal, list the apps found and let the person tick which ones.
    Nothing is ticked at the start.
  - Without a terminal, refuse: "Say which apps: --app ghostty,vscode, or
    --all."
- `--app <names>` themes only those. Unknown or missing apps are an error, as
  now.
- `--all` themes every app found, and still shows the plan and asks unless
  `--yes`.
- `--yes` never widens the set. `--yes` without `--app` or `--all` is refused.
- `themespace status` lists each supported app: whether it's here, which theme
  it wears (from the state records), and its mode.
- `themespace undo` with no app undoes the last apply, as now; `--app x` stays
  per app. The help text shows the per-app form first.
- `--json` on `apps`, `status`, `apply --dry-run` and `undo --dry-run`, for
  hashstack's previews. A dry run lists one entry per file:
  `{ app, path, action: "create" | "change" | "restore", summary }`, plus any
  program it would run. The shape is documented in `cli/README.md` and
  covered by a test, since hashstack depends on it. `--json` without
  `--dry-run` or `--yes` is refused: there's no one to ask.

## Seam

`cli/src/main.ts` (argument rules and the picker) and a small `chooseApps()`
that takes the found apps plus flags and returns the list or a refusal. It's
pure, so it's tested without a terminal. `status` reads the existing state
records in `cli/src/apply.ts`; no new store.

## Run

```sh
cd cli && npm run build
HOME=$(mktemp -d) node dist/themespace.mjs apply nord          # refuses, no TTY
HOME=$(mktemp -d) node dist/themespace.mjs apply nord --all --dry-run
node dist/themespace.mjs status
```

## Verify

- Tests in `cli/tests/cli.test.ts`, in throwaway homes:
  - no flags without a TTY → refusal, nothing written;
  - `--yes` alone → refusal;
  - `--app bat` → only bat's files change;
  - `--all --yes` → every found app, as before;
  - `status` after applying bat → bat shows the theme, others show none;
  - `apply --dry-run --json` and `undo --dry-run --json` match the documented
    shape.
- The existing CLI tests stay green.

## Delegated

The picker's look (plain numbered list or arrow keys) and the exact wording,
in the repo's voice.

## Feedback that would change it

If the owner wants `apply` to remember the last picked apps as the default,
that becomes an explicit `--same` flag, never a silent default.
