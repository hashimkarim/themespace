/*
 * Settings files people edit by hand: JSON with comments and trailing commas.
 * One top-level value is replaced in place, so everything else, down to the
 * spacing, stays as it was.
 */
class Reader {
  at = 0;
  constructor(readonly text: string) {}
  fail(): never {
    throw new Error("That settings file isn't valid JSON, so it was left alone.");
  }
  space() {
    for (;;) {
      const c = this.text[this.at];
      if (c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\uFEFF") this.at++;
      else if (this.text.startsWith("//", this.at)) {
        const end = this.text.indexOf("\n", this.at);
        this.at = end < 0 ? this.text.length : end;
      } else if (this.text.startsWith("/*", this.at)) {
        const end = this.text.indexOf("*/", this.at + 2);
        if (end < 0) this.fail();
        this.at = end + 2;
      } else return;
    }
  }
  string(): string {
    const start = this.at;
    if (this.text[this.at] !== '"') this.fail();
    for (this.at++; this.text[this.at] !== '"'; this.at++) {
      if (this.text[this.at] === "\\") this.at++;
      if (this.at >= this.text.length || this.text[this.at] === "\n") this.fail();
    }
    this.at++;
    try {
      return JSON.parse(this.text.slice(start, this.at)) as string;
    } catch {
      this.fail();
    }
  }
  value(): unknown {
    this.space();
    const c = this.text[this.at];
    if (c === '"') return this.string();
    if (c === "{" || c === "[") {
      const close = c === "{" ? "}" : "]";
      const object: Record<string, unknown> = Object.create(null),
        array: unknown[] = [];
      this.at++;
      for (;;) {
        this.space();
        if (this.text[this.at] === close) {
          this.at++;
          return c === "{" ? object : array;
        }
        if (c === "{") {
          const key = this.string();
          this.space();
          if (this.text[this.at++] !== ":") this.fail();
          object[key] = this.value();
        } else array.push(this.value());
        this.space();
        if (this.text[this.at] === ",") this.at++;
        else if (this.text[this.at] !== close) this.fail();
      }
    }
    const word = /^(?:true|false|null|-?\d[\d.eE+-]*)/.exec(this.text.slice(this.at))?.[0];
    if (!word) this.fail();
    this.at += word.length;
    return JSON.parse(word);
  }
}
type Member = { key: string; start: number; end: number };
function members(text: string) {
  const r = new Reader(text);
  r.space();
  if (text[r.at] !== "{") r.fail();
  const open = r.at++;
  const found: Member[] = [];
  let comma = true;
  for (;;) {
    r.space();
    if (text[r.at] === "}") break;
    if (!comma) r.fail();
    const key = r.string();
    r.space();
    if (text[r.at++] !== ":") r.fail();
    r.space();
    const start = r.at;
    r.value();
    found.push({ key, start, end: r.at });
    r.space();
    comma = text[r.at] === ",";
    if (comma) r.at++;
  }
  const close = r.at++;
  r.space();
  if (r.at !== text.length) r.fail();
  return { found, open, close, comma };
}

export function setJson(text: string, values: Record<string, unknown>): string {
  let out = text.trim() ? text : "{}\n";
  for (const [key, value] of Object.entries(values)) {
    const { found, open } = members(out);
    const json = JSON.stringify(value);
    // With duplicates, the last one counts.
    const old = found.filter((m) => m.key === key).at(-1);
    if (old) out = out.slice(0, old.start) + json + out.slice(old.end);
    else {
      const indent = /\n([ \t]+)"/.exec(out)?.[1] ?? "  ";
      const rest = out.slice(open + 1);
      out =
        out.slice(0, open + 1) +
        `\n${indent}${JSON.stringify(key)}: ${json}` +
        (found.length ? "," : "") +
        (found.length || /^\s*\n/.test(rest) ? rest : `\n${rest}`);
    }
  }
  members(out);
  return out;
}
export function getJson(text: string, key: string): unknown {
  const member = members(text.trim() ? text : "{}")
    .found.filter((m) => m.key === key)
    .at(-1);
  if (!member) return undefined;
  const reader = new Reader(text.slice(member.start, member.end));
  return reader.value();
}
