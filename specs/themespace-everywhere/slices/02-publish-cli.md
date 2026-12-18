# 02 The CLI can be installed from npm

**Unlocks:** `npm i -g themespace`, and hashstack can install it as a pinned
requirement (`install: { npm: "themespace", version: "x.y.z" }`).

## Contract

- `cli/package.json`: drop `"private": true`; name `themespace` (free on npm
  as of 2026-12-18); version `0.2.0` for the first release, because slice 01
  changes `apply`'s behaviour.
- The published package holds only `dist/` and `README.md`, already set by
  `files`. It has no runtime dependencies (the build bundles them). Check with
  `npm pack --dry-run`.
- `themespace --version` prints the package version.
- The README says how to install it and drops "It isn't on npm".
- A release workflow (`.github/workflows/cli-release.yml`) builds, tests, and
  publishes with npm provenance when a `cli-v*` tag is pushed. It needs an
  `NPM_TOKEN` secret that the owner adds.

## Seam

`cli/package.json`, `cli/scripts/build.mjs`, the workflow file. Nothing in the
CLI's code changes.

## Verify

- `npm pack --dry-run` lists only `dist/themespace.mjs`, `README.md`,
  `package.json` (and LICENSE if added).
- Install the packed tarball into a throwaway prefix and run
  `themespace --version` and `themespace apps`.
- The workflow passes on a dry run (`npm publish --dry-run`).

## Needs the owner

- The npm account and the `NPM_TOKEN` secret.
- A yes before the first real publish. Nothing is published by this slice
  until then.
