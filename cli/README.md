# themespace

Put a ThemeSpace theme on your apps with one command, and take it back with
another.

```sh
themespace apply nord            # every app it finds
themespace apply nord --app bat  # just one
themespace apply mine.theme.json --mode dark
themespace apply nord --dry-run  # show, change nothing
themespace undo
```

## Principles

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

## Develop

```sh
npm ci
npm test                          # in throwaway homes, never yours
THEMESPACE_TEST_VSCODE=1 npm test # also installs into a throwaway VS Code
```

It isn't on npm. Run it with `node dist/themespace.mjs`, or `npm link`.
