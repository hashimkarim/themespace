import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { rustFiles } from "../lib/rust-fixtures";

test("the Rust crate's themes and fixtures are up to date", async () => {
  for (const [file, text] of Object.entries(await rustFiles()))
    assert.ok(
      readFileSync(new URL(`../../rust/themespace/${file}`, import.meta.url), "utf8") === text,
      `rust/themespace/${file} is out of date. Run: npm run rust:fixtures`,
    );
});
