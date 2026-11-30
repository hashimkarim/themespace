import assert from "node:assert/strict";
import { test } from "node:test";
import { presets } from "../../web/lib/theme";
import { isNight, nextTurn, parseDayNight, parseEverywhere, settle } from "../src/core/looks";

const at = (h: number, m = 0) => new Date(2026, 5, 10, h, m);
const [a, b] = presets;
const half = (t: typeof a) => ({ ref: { kind: "public" as const, id: t.id }, theme: t });

test("the clock turns day and night, across midnight either way", () => {
  const usual = { by: "hours" as const, day: "07:00", night: "19:00" };
  for (const [h, m, night] of [[6, 59, true], [7, 0, false], [18, 59, false], [19, 0, true], [0, 0, true]] as const)
    assert.equal(isNight(usual, false, at(h, m)), night, `${h}:${m}`);
  const shifted = { by: "hours" as const, day: "22:00", night: "06:00" };
  for (const [h, night] of [[21, true], [22, false], [2, false], [6, true]] as const)
    assert.equal(isNight(shifted, true, at(h)), night, String(h));
  assert.equal(nextTurn(usual, at(8))!.getTime(), at(19).getTime());
  assert.equal(nextTurn(usual, at(20))!.getTime(), new Date(2026, 5, 11, 7).getTime());
  assert.equal(nextTurn({ by: "system" }, at(8)), null);
});

test("day & night settles to one theme and its mode; other looks are themselves", () => {
  const pair = { day: half(a), night: half(b), when: { by: "system" as const } };
  const look = { ref: { kind: "daynight" as const }, theme: a, appearance: "auto" as const };
  assert.deepEqual(settle(look, pair, true), { ...pair.night, appearance: "dark" });
  assert.deepEqual(settle(look, pair, false), { ...pair.day, appearance: "light" });
  assert.equal(settle(look, null, false).ref.kind, "public");
  const plain = { ...half(a), appearance: "dark" as const };
  assert.equal(settle(plain, pair, false), plain);
});

test("stored looks are checked: no pair inside a pair, no invented hours or sites", () => {
  const pair = parseDayNight({
    day: { ref: { kind: "daynight" }, theme: a },
    night: half(b),
    when: { by: "hours", day: "7am", night: "19:00" },
  });
  assert.equal(pair.day.ref.kind, "picked");
  assert.deepEqual(pair.when, { by: "system" });
  assert.throws(() => parseDayNight({ day: half(a) }));
  const all = parseEverywhere({ ...half(a), appearance: "sideways", except: ["https://a.com", "https://a.com/x", 4, "nope"] });
  assert.equal(all.appearance, "auto");
  assert.deepEqual(all.except, ["https://a.com"]);
});
