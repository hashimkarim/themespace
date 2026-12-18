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
5. **Sync schedule** (after slice 07): if hashstack has a scheduler, run
   `themespace sync` on it. Otherwise sync stays manual.
6. **Its own panels as a theme target:** if the gpui and Tauri panels can read
   a theme file, ThemeSpace adds a `hashstack` export target and CLI app.
   hashstack says what format and path it would read.

## ThemeSpace provides

- `--json` on `apps`, `list`, `status` and `apply --dry-run` (slices 01 and 04).
- A tagged commit with the skill and an exact npm version (slices 02 and 05).

## Reply

_Not yet received._
