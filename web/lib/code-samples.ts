/** Code to judge a font by: brackets, arrows, quotes, and lookalikes like 0O 1lI. */
export type TokenKind =
  "keyword" | "string" | "number" | "function" | "type" | "comment" | "plain";
export type Token = { kind: TokenKind; text: string };
type Language = {
  id: string;
  name: string;
  code: string;
  /** In order: where two could start, the first wins. */
  rules: [TokenKind, string][];
};

const words = (list: string) => `\\b(?:${list.split(" ").join("|")})\\b`;
const number = String.raw`\b0[xob][\da-fA-F_]+\b|\b\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?[a-z]?\d*\b`;
const quoted = String.raw`"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'`;
const slashes = String.raw`\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)`;
const call = String.raw`\b[A-Za-z_]\w*(?=\s*\()`;
const capital = String.raw`\b[A-Z]\w*\b`;

export const codeLanguages: Language[] = [
  {
    id: "typescript",
    name: "TypeScript",
    rules: [
      ["comment", slashes],
      ["string", `${quoted}|\`(?:\\\\.|[^\`\\\\])*(?:\`|$)`],
      [
        "keyword",
        words(
          "import from export default const let function return if else for of in async await new class extends type interface true false null undefined throw try catch while switch case break this",
        ),
      ],
      [
        "type",
        words("string number boolean void unknown never") + `|${capital}`,
      ],
      ["function", call],
      ["number", number],
    ],
    code: `import { rooms, type Room } from "./home";

// Which one feels like yours? (0O 1lI|)
export async function settle(name: string): Promise<Room> {
  const found = rooms.filter((r) => r.light >= 0.75 && !r.taken);
  if (found.length === 0) throw new Error(\`No room for \${name}\`);

  const [best] = found.sort((a, b) => b.light - a.light);
  await best.paint({ wall: "#1e2233", trim: 0xff8f70 });
  return { ...best, owner: name, since: 2026 };
}`,
  },
  {
    id: "python",
    name: "Python",
    rules: [
      ["comment", String.raw`#[^\n]*`],
      ["string", String.raw`"""[\s\S]*?(?:"""|$)|[frb]?(?:${quoted})`],
      [
        "keyword",
        words(
          "from import def class return if elif else for in while with as try except raise yield lambda not and or is None True False async await pass self",
        ),
      ],
      [
        "type",
        String.raw`@\w+|\b(?:str|int|float|bool|list|dict)\b|${capital}`,
      ],
      ["function", call],
      ["number", number],
    ],
    code: `from dataclasses import dataclass

@dataclass
class Room:
    """Somewhere to stay a while."""
    name: str
    light: float = 0.75

    def settle(self, owner: str) -> str:
        # 0O 1lI|: can you tell them apart?
        if self.light <= 0.1 or not owner:
            raise ValueError(f"{self.name} is too dark: {self.light:.2f}")
        return f"{owner} lives in {self.name!r}"`,
  },
  {
    id: "rust",
    name: "Rust",
    rules: [
      ["comment", slashes],
      ["string", String.raw`"(?:\\.|[^"\\])*(?:"|$)|'(?:\\.|[^'\\\n])'`],
      [
        "keyword",
        words(
          "use pub fn let mut struct enum impl for in if else match return self Self mod trait where move async await loop while const static ref true false as crate",
        ) + String.raw`|'[a-z]+\b`,
      ],
      ["function", String.raw`\b[a-z_]\w*!|${call}`],
      ["type", words("f32 f64 u8 u32 i32 usize str bool char") + `|${capital}`],
      ["number", number],
    ],
    code: `use std::collections::HashMap;

const HOME: &str = "Tidepool";
pub struct House<'a> { rooms: HashMap<&'a str, f32> }

impl<'a> House<'a> {
    /// The brightest room, if there is one. 0O 1lI|
    pub fn brightest(&self) -> Option<(&'a str, f32)> {
        self.rooms.iter()
            .filter(|(_, &light)| light > 0.25_f32)
            .max_by(|a, b| a.1.total_cmp(b.1))
            .map(|(name, light)| (*name, *light))
    }
}`,
  },
  {
    id: "go",
    name: "Go",
    rules: [
      ["comment", slashes],
      ["string", `${quoted}|\`[^\`]*(?:\`|$)`],
      [
        "keyword",
        words(
          "package import func return if else for range var const type struct interface map chan go defer select switch case nil true false",
        ),
      ],
      [
        "type",
        words("string int float64 bool error byte") + `|${capital}(?!\\s*\\()`,
      ],
      ["function", call],
      ["number", number],
    ],
    code: `package home

import "fmt"

type Room struct {
	Name  string
	Light float64 // 0O 1lI|
}

func Settle(rooms []Room, owner string) (*Room, error) {
	for i := range rooms {
		if r := &rooms[i]; r.Light >= 0.75 && owner != "" {
			return r, nil
		}
	}
	return nil, fmt.Errorf("no room for %q", owner)
}`,
  },
  {
    id: "css",
    name: "CSS",
    rules: [
      ["comment", String.raw`\/\*[\s\S]*?(?:\*\/|$)`],
      ["string", quoted],
      ["keyword", String.raw`@[\w-]+|!important`],
      ["number", String.raw`#[\da-fA-F]{3,8}\b|-?\b\d*\.?\d+(?:%|[a-z]+)?\b`],
      ["function", String.raw`(?<![\w-])[\w-]{1,40}(?=\()`],
      ["type", String.raw`(?<![\w-])[\w-]{1,40}(?=\s?:[ \n])`],
      [
        "keyword",
        String.raw`(?<![\w-])[.#&]?[a-z][\w-]{0,40}(?![\w-])(?=[^;{}\n]{0,80}\{)|::?[\w-]+`,
      ],
    ],
    code: `/* A room with a view. 0O 1lI| */
:root {
  --wall: #1e2233;
  --trim: oklch(74% 0.15 35);
}

.room > .window:hover::after {
  content: "open →";
  background: linear-gradient(135deg, var(--wall), #ff8f70 60%);
  border-radius: 12px 4px;
  transition: opacity 180ms ease-out;
}

@media (width >= 48rem) { .room { gap: 1.5rem; } }`,
  },
  {
    id: "html",
    name: "HTML",
    rules: [
      ["comment", String.raw`<!--[\s\S]*?(?:-->|$)`],
      ["string", String.raw`"[^"]*(?:"|$)`],
      ["keyword", String.raw`<\/?[\w!-]+|\/?>`],
      ["type", String.raw`(?<![\w-])[\w-]{1,40}(?==)`],
      ["number", String.raw`&#?\w+;`],
    ],
    code: `<!doctype html>
<html lang="en" data-theme="dark">
  <head>
    <title>Home &mdash; 0O 1lI|</title>
    <link rel="stylesheet" href="/room.css" />
  </head>
  <body>
    <!-- Come in, it's open -->
    <main class="room">
      <h1>Make it feel like you</h1>
      <button type="button" aria-pressed="true">Stay &rarr;</button>
    </main>
  </body>
</html>`,
  },
  {
    id: "json",
    name: "JSON",
    rules: [
      ["type", String.raw`"(?:\\.|[^"\\\n])*"(?=\s*:)`],
      ["string", String.raw`"(?:\\.|[^"\\\n])*"`],
      ["keyword", words("true false null")],
      ["number", String.raw`-?\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b`],
    ],
    code: `{
  "name": "Tidepool",
  "version": "1.0.0",
  "modes": {
    "dark": { "background": "#101820", "accent": "#5fd1c1" },
    "light": { "background": "#f7faf9", "accent": "#0f7a6c" }
  },
  "radius": 12,
  "scale": [0.875, 1, 1.25, 1.5625],
  "ligatures": true,
  "lookalikes": "0O 1lI| {}[]()",
  "parent": null
}`,
  },
  {
    id: "shell",
    name: "Shell",
    rules: [
      ["comment", String.raw`(?<=^|\s)#[^\n]*`],
      ["string", String.raw`"(?:\\.|[^"\\])*(?:"|$)|'[^']*(?:'|$)`],
      ["type", String.raw`\$\{[^}]*\}|\$[\w@#?]+|\b[A-Z_]{2,}(?==)`],
      [
        "keyword",
        words(
          "if then else fi for in do done while case esac function return set export local",
        ),
      ],
      ["number", String.raw`(?<=\s)--?[\w-]+|\b\d+\b`],
      [
        "function",
        String.raw`(?<=^|\n {0,40}|[|&;(] {0,9}|\b(?:if|then|else|do) )[a-z][\w-]*`,
      ],
    ],
    code: `#!/usr/bin/env bash
set -euo pipefail

# Put a theme on everything. 0O 1lI|
THEME="\${1:-nord}"
for app in ghostty vscode zed bat; do
  if themespace apply "$THEME" --app "$app" --yes; then
    echo "✓ $app"
  else
    echo "✗ $app failed with $?" >&2
  fi
done | tee -a ~/.themes.log && date +%H:%M`,
  },
];

const compiled = new Map<string, RegExp>();
/** Split code into colored pieces. Joined back together, they're the same code. */
export function tokenize(language: Language, code: string): Token[] {
  let rule = compiled.get(language.id);
  if (!rule)
    compiled.set(
      language.id,
      (rule = new RegExp(
        language.rules.map(([, source]) => `(${source})`).join("|"),
        "g",
      )),
    );
  const out: Token[] = [];
  let at = 0;
  for (const match of code.matchAll(rule)) {
    if (!match[0]) continue;
    if (match.index > at)
      out.push({ kind: "plain", text: code.slice(at, match.index) });
    const which = match.slice(1).findIndex((group) => group !== undefined);
    out.push({ kind: language.rules[which][0], text: match[0] });
    at = match.index + match[0].length;
  }
  if (at < code.length) out.push({ kind: "plain", text: code.slice(at) });
  return out;
}
