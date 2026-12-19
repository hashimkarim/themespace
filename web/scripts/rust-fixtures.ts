import { writeFileSync } from "node:fs";
import { rustFiles } from "../lib/rust-fixtures";

for (const [file, text] of Object.entries(await rustFiles())) {
  writeFileSync(new URL(`../../rust/themespace/${file}`, import.meta.url), text);
  console.log(`rust/themespace/${file}`);
}
