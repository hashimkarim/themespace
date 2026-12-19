import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToString } from "react-dom/server";
import { AppearancePanel, ThemeSpaceProvider } from "../src/index";

test("the panel renders on a server, where there's no page or storage", () => {
  const html = renderToString(
    <ThemeSpaceProvider>
      <AppearancePanel />
    </ThemeSpaceProvider>,
  );
  for (const text of ["System", "Comfy", "Add theme", "Contrast"]) assert.ok(html.includes(text), text);
});
