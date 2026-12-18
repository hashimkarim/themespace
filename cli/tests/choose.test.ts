import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseApps, readPick } from "../src/choose";

const found = ["ghostty", "vscode", "bat"];

test("apply never chooses more than the person named", () => {
  assert.deepEqual(chooseApps({ found, named: ["bat"], canAsk: false }), { apps: ["bat"] });
  assert.deepEqual(chooseApps({ found, named: ["bat"], yes: true, canAsk: false }), { apps: ["bat"] });
  assert.deepEqual(chooseApps({ found, all: true, canAsk: false }), { apps: found });
  assert.deepEqual(chooseApps({ found, canAsk: true }), { ask: true });
  for (const choice of [
    chooseApps({ found, canAsk: false }),
    chooseApps({ found, yes: true, canAsk: true }),
    chooseApps({ found, named: ["zed"], canAsk: true }),
    chooseApps({ found, named: ["bat"], all: true, canAsk: true }),
  ])
    assert.ok("refuse" in choice, JSON.stringify(choice));
});

test("the picker takes numbers, names, or all, and nothing it can't read", () => {
  assert.deepEqual(readPick("1, 3", found), ["ghostty", "bat"]);
  assert.deepEqual(readPick("3 3 1", found), ["bat", "ghostty"]);
  assert.deepEqual(readPick("vscode", found), ["vscode"]);
  assert.deepEqual(readPick("all", found), found);
  assert.deepEqual(readPick("  ", found), []);
  assert.equal(readPick("4", found), null);
  assert.equal(readPick("1,x", found), null);
});
