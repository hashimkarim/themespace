# themespace

Put a ThemeSpace theme on your apps with one command, and take it back with
another.

```sh
themespace apply nord --app ghostty,bat   # just these
themespace apply nord                     # pick from the apps it finds
themespace apply nord --all               # every app it finds
themespace apply SHJLK --app bat          # a theme's code, from themespace.app
themespace apply mine.theme.json --app zed --mode dark
themespace apply nord --app bat --dry-run # show, change nothing
themespace status                         # which theme each app wears
themespace undo --app bat                 # take bat's last theme back
themespace undo                           # take the last apply back
```

## Principles

**Only the apps you pick.** With no app named it lists what it found and you
choose; nothing is picked to start with. Every app takes `--all`, and `--yes`
never widens the choice: without `--app` or `--all` it's refused.

**It asks first.** Apply lists every file it would create or change and every
program it would run, then waits for a yes.

**Your settings stay yours.** One value changes in place; comments, order, and
spacing don't. A linked config stays linked, and a file keeps its permissions.
A settings file it can't read is left alone.

**Undo gives back every byte.** What was there is saved, privately, before
anything changes. If an app fails part way, its files go back at once. A file
you've edited since is never overwritten; undo says which it left.

**Only apps it has been tried on.** Each one is driven for real by the tests:
Ghostty, VS Code, bat, and tmux load the theme themselves. Zed has no headless
mode, so its settings and theme file are checked instead.

**The same exports.** Themes come from the generator the website uses.

## Signing in

`themespace login` shows a code and opens themespace.app, where you check the
code and approve it. No password goes through the terminal. The sign-in can
read your saved themes and nothing else: it can't change or publish them, or
touch your account. It's kept in `~/.config/themespace/auth.json`, readable
only by you, and ends after 7 days without use or with `themespace logout`.

## For programs

`--json` prints JSON instead of text, for tools such as hashstack that show
the plan themselves. Nobody is there to answer, so `apply` and `undo` take it
only with `--dry-run` or `--yes`.

- `apps --json`: `[{ id, name, found }]`
- `status --json`: `[{ id, name, found, theme?, mode?, at? }]`
- `apply … --dry-run --json`:
  `{ theme, mode, changes: [{ app, path, action, summary }], runs: [{ app, why }], problems: [{ app, message }] }`,
  with one change per file and `action` `"create"` or `"change"`.
- `apply … --yes --json`: `{ theme, mode, apps: [{ app, ok, message?, note? }] }`
- `login --json`: one line `{ code, url, expiresIn }` straight away, then one
  line `{ outcome, name? }` when it's `approved`, `denied` or `expired`
- `whoami --json`: `{ signedIn, name? }`
- `undo … --dry-run --json`: `{ changes: [...], runs: [...] }`, with
  `action` `"restore"`, `"remove"` or `"keep"` (changed since, left alone).

These shapes are tested; changing one is a breaking change.

## Develop

```sh
npm ci
npm test                          # in throwaway homes, never yours
THEMESPACE_TEST_VSCODE=1 npm test # also installs into a throwaway VS Code
```

It isn't on npm. Run it with `node dist/themespace.mjs`, or `npm link`.
