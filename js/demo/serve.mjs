/** Serves the demo, using the built package as an app would: npm run build && npm run demo */
import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { themeScript } from "@themespace/react/core";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const { outputFiles } = await build({
  entryPoints: [at("app.tsx")],
  outdir: at("out"),
  entryNames: "app",
  bundle: true,
  splitting: true,
  format: "esm",
  jsx: "automatic",
  minify: true,
  write: false,
  define: { "process.env.NODE_ENV": '"production"' },
});
const files = new Map(
  outputFiles.map((file) => ["/" + file.path.split(/[\\/]/).at(-1), ["text/javascript", file.text]]),
);
files.set("/styles.css", ["text/css", await readFile(at("../dist/styles.css"), "utf8")]);
const page = await readFile(at("index.html"), "utf8");
files.set("/", [
  "text/html; charset=utf-8",
  page.replace("<!-- themeScript -->", `<script>${themeScript()}</script>`),
]);
const server = createServer((request, response) => {
  const file = files.get(new URL(request.url, "http://localhost").pathname);
  if (!file) return response.writeHead(404).end();
  response.writeHead(200, { "Content-Type": file[0], "Cache-Control": "no-store" }).end(file[1]);
});
server.listen(Number(process.env.PORT ?? 5210), "127.0.0.1", () =>
  console.log(`http://127.0.0.1:${server.address().port}`),
);
