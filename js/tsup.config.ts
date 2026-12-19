import { copyFileSync } from "node:fs";
import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts", "src/core.ts"],
  format: "esm",
  target: "es2022",
  dts: true,
  clean: true,
  splitting: true,
  minifySyntax: true,
  onSuccess: async () => copyFileSync("src/styles.css", "dist/styles.css"),
});
