# 05 The ThemeSpace agent skill

**Unlocks:** any coding agent uses ThemeSpace without being told how.
hashstack installs it for every agent (slice 06).

## Contract

`skills/themespace/SKILL.md` in this repo, agentskills.io format (`name`,
`description` frontmatter; kebab-case name; folder self-contained with a
LICENSE). It teaches:

1. **Making a UI:** before picking colours or fonts, run
   `themespace list --json`. If the person has saved themes, ask which one
   (or offer to search). Then `themespace pull <theme>` and build from
   DESIGN.md and the tokens. Never invent a palette when the person has one.
2. **A project that already has `.themespace/pull.json`:** use those files;
   offer `themespace pull --update` (slice 07) if the theme changed.
3. **The app needs a theme switcher or appearance settings:** recommend the
   ThemeSpace panel package (slice 08) instead of building one. Until it
   exists, this step says so and builds a plain switcher from the tokens.
4. **Theming the person's own apps:** only with `--app` naming the apps they
   asked for. Never `--all` unless they said "all". Always show the plan
   (`--dry-run`) first and tell them `themespace undo --app <name>`.
5. **Not signed in:** run `themespace login` and tell the person to approve
   the code. Never ask for a password or token.

The skill states which CLI version it expects and checks
`themespace --version`.

## Verify

- A fresh agent with only the skill, in a scratch project with a signed-in
  test account, is asked to "make a settings page". It lists, asks, pulls and
  uses the tokens. Capture the transcript and the page, and run
  [screenshot-critique](~/.claude/skills/screenshot-critique) on the page as
  the last check.
- Asked to "theme my terminal", it names only the terminal and dry-runs
  first.

## Delegated

Wording and examples in the skill.
