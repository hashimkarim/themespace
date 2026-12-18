# 04 Your saved themes as a palette library

**Unlocks:** an agent (or a person) can pick a theme from their account and
drop its design into a project. This is the "make a UI from my ThemeSpace"
feature.

## Contract

- `themespace list` shows the starters and published themes as now, plus
  **Yours** (saved themes and font packs) when signed in.
- `themespace search <words>` searches published themes by name, author and
  description. No sign-in needed.
- `themespace pull <theme> [--dir <path>]` writes the theme's project design
  files into the project (default: the current folder):
  - `DESIGN.md` and the tokens files from `designSystemFiles()`, plus the
    theme's `.theme.json`;
  - it never overwrites a file it didn't write. It records what it wrote in
    `.themespace/pull.json` (the theme, its library revision, and each file's
    hash) so slice 07 can update it;
  - it shows what it will write and asks, with `--yes` and `--dry-run`, like
    `apply`.
- `<theme>` everywhere means a starter name, a file, a published name or link,
  or one of yours by name or id. If a name matches more than one, the CLI asks
  or lists them; it doesn't guess.
- `--json` on `list`, `search` and `pull` prints machine-readable output for
  agents.

## Seam

One resolver, `findTheme(name, { server, token })` in the CLI, used by
`apply`, `pull` and sync, replacing today's `find()`. `pull` reuses
`designSystemFiles()`; it doesn't generate files any other way.

## Verify

CLI tests against a local server in a throwaway home and project folder:
- list shows Yours only when signed in;
- pull writes the files, records `pull.json`, and refuses to overwrite a file
  it didn't write;
- an ambiguous name lists the choices;
- `--json` output parses.

## Delegated

The `--json` field names (documented in the README), and the order of
results.
