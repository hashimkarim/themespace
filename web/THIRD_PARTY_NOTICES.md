# Third-party notices

The typefaces in `public/typefaces/` (also bundled in ThemeSpace Companion) are
unmodified Latin subsets from Fontsource, pinned in `scripts/font-sources.json`.
Each family keeps its own license, SIL OFL 1.1, Apache 2.0, or UFL 1.0, in
`public/typefaces/licenses/`.

`components/ui/button.tsx` is adapted from the shadcn/ui new-york-v4 registry, retrieved 2026-09-06. Slot imports and the utility alias were adapted to this app.

Source: https://github.com/shadcn-ui/ui/blob/main/apps/v4/registry/new-york-v4/ui/button.tsx

The 34 component files in `components/shadcn/` are adapted from the same
official new-york-v4 registry, pinned to commit
`7c9eaba1c0a6404c990c144a654792e3313c650d` (retrieved 2026-09-06).
They reuse the existing Button. Local adaptations change import paths and wrap
Radix portal content in a React theme context so that menus and dialogs retain
the preview's palette, fonts, and appearance. Component styles and primitive
behavior come from upstream. `components/shadcn/upstream.json` records each source
file's SHA-256 before adaptation. `preview-theme.tsx` and the gallery demos are
ThemeSpace code.

Source: https://github.com/shadcn-ui/ui/tree/7c9eaba1c0a6404c990c144a654792e3313c650d/apps/v4/registry/new-york-v4/ui

MIT License

Copyright (c) 2023 shadcn

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Tinted Theming schemes

`data/catalog.json` holds 425 themes made from the Base16 and Base24 schemes of
the Tinted Theming collection, commit
`6f92e2d42f1ecff784a7a7b2e1dc9da00a97b8b6`. `scripts/catalog.ts` does the
conversion and may move a text colour so it stays readable. Each theme keeps its
author. The MIT license is in `data/catalog-LICENSE`, and travels with the copy
in the Rust library.

Source: https://github.com/tinted-theming/schemes

## Better Auth UI

`components/auth/` and `lib/auth/` use the Better Auth UI shadcn registry,
retrieved 2026-09-06 and 2026-09-07, with `@better-auth-ui/core` and `@better-auth-ui/react`
1.7.23. The selected components are AuthProvider, SignIn, SignUp, UserProfile,
ChangePassword, and UserButton, plus their shared dependencies. Registry paths and original
installed file hashes are recorded in `components/auth/upstream.json`.
Local changes connect account navigation and draft sync, honor the disabled
avatar/recovery options, preserve dirty profile fields during session refreshes,
and adapt imports and styles to ThemeSpace. The user menu uses the shared
save-before-sign-out action and omits the unused multi-session hook.

Source: https://github.com/better-auth-ui/better-auth-ui

MIT License

Copyright (c) 2025 daveycodez

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

The matching primitives in `components/auth-ui/` use shadcn/ui's radix-nova
registry under the shadcn MIT license above. Imports use the existing `cn`
utility and Sonner inherits ThemeSpace appearance instead of another theme
provider.

## Comfy palette

The Comfy preset references the palette in https://github.com/Hashim-K/comfy-themes. Its light appearance is a ThemeSpace interpretation. No application-specific theme code was copied from Comfy repositories. Upstream palette terms are unspecified here; generated exports retain the reference.

## Test schemas

`tests/fixtures/zed-theme-schema.json` comes from https://zed.dev/schema/themes/v0.2.0.json, retrieved 2026-09-06. It is used only to validate exported theme files. Zed is an independent project; ThemeSpace is not endorsed by any target application.
