import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { snapshot, snapshotKey, themeScript, variables, wear, type Snapshot } from "../src/core/css";
import { choose, defaultSettings } from "../src/core/settings";
import { mine } from "./shared";

/** As much of <html> as a theme touches. */
function page() {
  const vars = new Map<string, string>(),
    classes = new Set<string>();
  const root = {
    dataset: {} as Record<string, string>,
    style: {
      colorScheme: "",
      setProperty: (name: string, value: string) => void vars.set(name, value),
      removeProperty: (name: string) => void vars.delete(name),
    },
    classList: {
      toggle: (name: string, on: boolean) => void (on ? classes.add(name) : classes.delete(name)),
    },
  };
  const look = () => ({ vars, classes, theme: root.dataset.theme, scheme: root.style.colorScheme });
  return { root: root as unknown as HTMLElement, look };
}

test("the script in <head> puts on the same theme as the store", () => {
  for (const mode of ["system", "light", "dark"] as const)
    for (const matches of [true, false]) {
      const saved = snapshot({ ...defaultSettings, mode });
      const [now, early] = [page(), page()];
      wear(now.root, saved, matches);
      runInNewContext(themeScript("my<app"), {
        document: { documentElement: early.root },
        localStorage: {
          getItem: (key: string) => (key === snapshotKey("my<app") ? JSON.stringify(saved) : null),
        },
        matchMedia: () => ({ matches }),
      });
      assert.deepEqual(early.look(), now.look());
      assert.ok(now.look().vars.size > 80);
    }
  assert.ok(!themeScript("</script>").includes("</script>"));
  // Nothing saved, or no storage: the page is left alone.
  const { root, look } = page();
  for (const localStorage of [{ getItem: () => null }, undefined])
    runInNewContext(themeScript(), { document: { documentElement: root }, localStorage });
  assert.equal(look().vars.size, 0);
});

test("a font doesn't stay behind when the next theme has none", () => {
  const { root, look } = page();
  const typed = choose(defaultSettings, mine("typed", { fonts: { mono: "Fira Code" } }));
  const show = (saved: Snapshot) => wear(root, saved, true);
  show(snapshot(typed));
  assert.match(look().vars.get("--ts-font-mono")!, /Fira Code/);
  show(snapshot(defaultSettings));
  assert.equal(look().vars.has("--ts-font-mono"), false);
});

test("sliders at their usual place are written too", () => {
  const vars = variables(defaultSettings, "dark");
  assert.equal(vars["--ts-code-size"], "14px");
  assert.equal(vars["--ts-glass"], "100%");
  assert.equal(vars["--radius"], vars["--ts-radius"]);
});
