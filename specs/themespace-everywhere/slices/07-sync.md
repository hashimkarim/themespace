# 07 Sync the apps and projects you chose

**Unlocks:** edit a theme on themespace.app, and the apps and projects that
follow it catch up, without touching anything else.

## Contract

- `themespace apply <theme> --app <names> --follow` marks those apps as
  following that saved theme (one of yours, by library id and revision).
  Starters and files can't be followed.
- `themespace sync`:
  - For each followed app whose theme has a newer revision, plan the change
    and show it, then apply after a yes (`--yes` for hashstack's schedule).
    The undo record is the same as a normal apply.
  - It never adds apps. An app that's gone is reported and skipped.
  - If the person edited the app's theme files since, it leaves them and says
    so (the undo rule).
- `themespace unfollow --app <name>` stops following; the theme stays on.
- `themespace pull --update` in a project with `.themespace/pull.json`: shows
  the token diff (which values changed) and rewrites only files whose hash
  still matches what it wrote. Edited files are listed and left alone.
- `status` shows which apps follow which theme and whether they're behind.
  `status --json` has a `behind` field per app, so hashstack's health check
  can say "N followed apps are behind" and offer a previewed sync.
- `themespace sync --install-timer` (opt-in) installs a systemd user timer or
  launchd agent that ThemeSpace owns; `--remove-timer` takes it away. This is
  the only automatic sync. hashstack declined to schedule it.

## Seam

The follow field lives in the CLI's existing state records (no new store).
`sync` reuses `apply`'s plan and undo path. `pull --update` reuses `pull`.

## Verify

CLI tests against a local server in a throwaway home:
- follow bat, change the theme on the server, sync → only bat changes;
- an unfollowed app stays as is;
- an edited theme file is left and reported;
- `pull --update` rewrites untouched files and leaves edited ones.

## Not in this slice

A background daemon. The opt-in timer covers the automatic case.
