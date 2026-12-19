import { writeFileSync } from "node:fs";
import { fixture, fixtureFile } from "../tests/shared";

/** Writes the file that proves this package and the Rust crate agree: npm run fixture */
writeFileSync(fixtureFile, fixture());
console.log(fixtureFile.pathname);
