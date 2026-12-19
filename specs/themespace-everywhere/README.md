# ThemeSpace everywhere

One ThemeSpace account feeds the apps on your machine, the agents that build
UI for you, and the apps you build. The CLI themes the apps you pick and only
those. Agents read your saved themes as a palette library. hashstack installs
the pieces and offers them in its panel. Sync keeps the apps you chose
current.

## Next Agent Prompt

**Status (2026-12-19):** slices 01, 03 and 09 are done and merged on branch
`feat/theme-codes` (not pushed), where slice 10 is being built. The theme format already
has contrast, glass and code size on the local branch `feat/theme-controls`
(see `docs/theme-format.md`); this feature builds on it but doesn't need it
merged first.

**Pick up at slice 10, then 02 or 04** (independent; 02 needs the owner's npm
account). hashstack has replied (slice 06): its first step needs only slices 02 and 05. Work on a branch, one slice at a time; each slice
leaves something runnable and its tests green before the next starts.

**Warnings:**
- Never publish to npm, deploy, or push without the owner's words for it
  (`push to main` publishes git; npm needs its own yes).
- Don't edit the hashstack repo from here. hashstack's side goes to its
  thread as a handoff (slice 06).
- The CLI's tests run in throwaway homes. Never point them at the real home.

**TODO**
- [x] 01 The CLI only themes the apps you pick — `slices/01-pick-apps.md`
- [ ] 02 The CLI can be installed from npm — `slices/02-publish-cli.md`
- [x] 03 The CLI signs in with a code — `slices/03-device-sign-in.md`
- [ ] 04 Your saved themes as a palette library — `slices/04-palette-library.md`
- [ ] 05 The ThemeSpace agent skill — `slices/05-agent-skill.md`
- [ ] 06 hashstack handoff — `slices/06-hashstack.md`
- [ ] 07 Sync the apps and projects you chose — `slices/07-sync.md`
- [ ] 08 The theme panel package, recommended by the skill — `slices/08-theme-panel.md`
- [x] 09 Rust libraries for egui and GPUI — `slices/09-rust-libraries.md`
- [ ] 10 Theme codes and a theme library in the panels — `slices/10-codes-and-library.md`

Update this section (status, pickup point, ticks) before you end a pass.

## Slice graph

```
01 pick apps ──► 02 publish ──► 06 hashstack (handoff)
                     │                ▲
03 sign-in ──► 04 library ──► 05 skill┘
                     │
                     └──► 07 sync
08 panel package (own spec) ──► 05 skill recommends it once it exists
09 Rust libraries ────────────► 05 likewise, for egui and GPUI apps
```

01 and 03 can run in parallel. 05 needs 04's commands. 06 needs a published
CLI (02) and the skill (05) at a pinned commit. 07 needs 03 and 04.

## Decisions (from the conversation, 2026-12-18)

- **Not a manual connector.** The owner rejected listing ThemeSpace as a
  "manual" hashstack connector (a link and a note). It must be installed and
  usable: skill plus CLI, offered in hashstack's panel.
- **Never mass-change.** Applying a theme touches only apps the person named
  or ticked. Theming everything needs the word `--all`. Sync never adds apps.
- **Palette library.** When someone asks an agent to make a UI, the agent
  checks their ThemeSpace account first, asks which theme, and builds with
  that theme's exact tokens.
- **ThemeSpace is the recommended in-app themer.** When an agent builds an app
  that needs a theme switcher, the skill recommends the ThemeSpace panel
  package (slice 08) instead of building one.
- **Sync is wanted**, for apps (`--follow`) and projects (`pull --update`).
- **Native Rust apps get the panel too** (owner, 2026-12-19): egui and GPUI
  libraries beside the web package, slice 09.
- **Sign-in is a device code** (the CLI shows a code; you approve it on
  themespace.app), Better Auth's `deviceAuthorization` in the installed
  1.7.15. Not its `bearer` plugin (slice 03 says why). It works with or without AuthYard; the owner has
  chosen AuthYard for user auth, and device sign-ins show up there once it's
  connected.
- **Each side keeps its job.** hashstack knows the machine and the agents;
  ThemeSpace knows the 47 file formats. hashstack calls the `themespace` CLI
  and never generates theme files itself.
- **hashstack's answers (2026-12-18, slice 06):** connector entry fits; the
  panel pages are hashstack commands wrapping the CLI's `--json` dry runs;
  no scheduler in hashstack (ThemeSpace offers an opt-in timer instead); its
  own panels read `~/.config/hashstack/theme.json`, format to come from
  hashstack.
- **Compatibility:** the CLI isn't published, so changing `apply`'s default is
  a hard cutover with no shim. Device sign-in adds database tables through a
  normal Drizzle migration. No other migrations or compatibility layers.

Rejected:
- *hashstack writes theme files itself* — it would duplicate the generator.
- *A background daemon for sync* — v1 syncs when a command runs (by hand or on
  hashstack's schedule). A daemon can come later if the owner wants it.
- *An MCP server first* — hashstack never writes agent MCP config, so it
  would stay a manual step. The skill plus CLI reaches every agent.

## Contracts (one owner each)

| Concept | Owner |
| --- | --- |
| The theme format and colour maths | `web/lib/theme.ts`; the Rust crate must match its fixtures |
| Theme files for an app | `web/lib/exporters.ts` via the CLI's `cli/src/apps.ts` plans |
| What was applied where, and how to undo it | the CLI's state records (`cli/src/apply.ts`, under `$XDG_STATE_HOME/themespace`) |
| Which apps follow which theme | the same state records (slice 07 adds a field, not a new store) |
| Signed-in token | one file, `$XDG_CONFIG_HOME/themespace/auth.json`, mode 0600 |
| Saved themes | the website's `/api/library` (the Companion already syncs through it) |
| Project design files | `designSystemFiles()` in `web/lib/exporters.ts` (DESIGN.md + tokens) |
| Which skills and tools an agent gets | hashstack's `stack/connectors.json` |

## Firewalls

- No change ever reaches an app the person didn't choose.
- No secret in the repo, the skill, or command output. The token file is 0600
  and never printed.
- The CLI applies only apps it has driven for real in tests (Ghostty, VS Code,
  bat, tmux, Zed today). New apps follow the same rule.
- Undo keeps its promise: every byte back, edited files left alone.

## Known unknowns

- Whether `deviceAuthorization` works on both runtimes (Worker/D1 previews
  and Node/better-sqlite3 production). Slice 03 proves it first.
- hashstack's role list for `~/.config/hashstack/theme.json` (slice 06).
- The theme panel package needs its own spec (slice 08).

## Review map

- 01, 02, 04, 07: run the CLI in a throwaway home and read its output.
- 03: the approve page on themespace.app (visual) plus a CLI sign-in.
- 05: the skill read cold by a fresh agent building a page.
- 06: the hashstack thread's reply.
