# 03 The CLI signs in with a code

**Unlocks:** the CLI, agents and hashstack can read a person's saved themes
(slice 04) without a password ever touching a terminal.

## Contract

- **Website:**
  - Add Better Auth's `deviceAuthorization` plugin (in the installed 1.7.15)
    to `web/lib/auth.ts`. The device client ID is `themespace-cli`.
  - Don't add its `bearer` plugin. It would accept the token everywhere, and
    it copies each browser sign-in's session token into a response header that
    page scripts can read. `web/lib/auth.ts` checks the token itself, for the
    routes below only.
  - A Drizzle migration adds the plugin's table to both runtimes.
  - A page at `/device` shows the code the CLI printed and Approve / Deny,
    for a signed-in person. Signed out, it signs them in first and comes back.
- **CLI:**
  - `themespace login` asks for a device code, prints the short code and the
    `/device` link, opens the browser if it can, and polls until approved,
    denied or expired.
  - The token is saved in `$XDG_CONFIG_HOME/themespace/auth.json` (default
    `~/.config`), mode 0600, with the server it belongs to.
  - `themespace logout` deletes the file and revokes the session on the
    server.
  - `themespace whoami` prints the account name, or "Not signed in".
  - `login --json` prints one line with the code and link, then one with the
    outcome, for hashstack's panel. No output form ever contains the token.
  - Signing in again signs the old token out.
- The token can do three things: GET `/api/library`, GET `/api/session` (whose
  account this is), and DELETE `/api/session` (sign this device out). Writing,
  publishing and account changes stay cookie and Companion only. A request
  with a token never falls back to a cookie.
- A token lasts 7 days from when it was last used, like a browser sign-in.

## Prove first

That the plugin's endpoints and table work on both runtimes: the Worker/D1
preview (`db/index.ts`) and Node/better-sqlite3 production (`db/node.ts`). Do
this before building the page. If one runtime can't, stop and re-slice.

## Seam

`web/lib/auth.ts` (plugins), `web/app/device/page.tsx`, the library route's
auth check, `cli/src/auth.ts` (login, logout, token file). The CLI's network
calls stay in one place in `cli/src/main.ts`.

## Verify

- `web/scripts/test-api.ts`: device code → approve as a test user → token →
  GET `/api/library` works; a denied or expired code gets no token; a bearer
  token can't PUT.
- CLI tests against a local server in a throwaway home: login completes, the
  token file is 0600, logout removes it, whoami reflects both.
- **Visual:** screenshot `/device` light and dark, signed in and out. Run
  [screenshot-critique](~/.claude/skills/screenshot-critique) on each as the
  last check before accepting. It should match the site's existing sign-in
  pages; compare with
  [compare-screenshots](~/.claude/skills/compare-screenshots) against the
  current sign-in page.

## Delegated

The page's copy and layout within the site's existing auth UI components;
the polling interval within what the plugin allows.

## Must stay green

Web unit tests, `test:api`, `test:production`, and the Companion's sync (it
uses the same library route).

## Firewalls

The token is never printed or logged. A preview deployment needs no change to
keep working.

## Warnings

- `feat/analytics` adds its own migration `0003`. Drizzle skips a migration
  older than the newest one it has run, so whichever branch merges second must
  regenerate its migration rather than merge the two journals by hand.
