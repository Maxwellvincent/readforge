import assert from "node:assert/strict";
import { test } from "node:test";
import { knownIds, newestRuleOnly, openIdeas, recapUnits, ruleFor, scoreRecap } from "./recap.ts";

const units = recapUnits([
  { id: "u1", kind: "main", importance: "big", text: "Population-level action has the most impact", ask: "Where is the impact biggest?" },
  { id: "u2", kind: "cause", importance: "big", text: "Less individual effort means more reach", ask: "How do effort and reach relate?" },
  { id: "u3", kind: "fact", importance: "detail", text: "Four top causes of preventable death" },
  { id: "u4", kind: "fact", importance: "detail", text: "Five pyramid levels" },
]);
const hit = { status: "hit", note: "" };

test("missing small facts never lowers the score", () => {
  const r = scoreRecap(units, [{ id: "u1", status: "hit" }, { id: "u2", status: "hit" }], hit);
  assert.equal(r.score, 100);
  assert.equal(r.rows.find((x) => x.id === "u3").status, "miss"); // still shown
});

test("knowing only small facts doesn't earn a score", () => {
  assert.equal(scoreRecap(units, [{ id: "u3", status: "hit" }, { id: "u4", status: "hit" }], null).score, 0);
});

test("ideas explained in an earlier step count without repeating them", () => {
  const r = scoreRecap(units, [{ id: "u1", status: "miss" }, { id: "u2", status: "hit" }], hit, ["u1"]);
  assert.equal(r.score, 100);
  assert.equal(r.rows[0].earlier, true);
  assert.equal(r.rows[1].earlier, false);
});

test("a mix-up in the last answer shows even if it was right earlier", () => {
  const r = scoreRecap(units, [{ id: "u1", status: "wrong", note: "reversed" }, { id: "u2", status: "hit" }], hit, ["u1"]);
  assert.equal(r.rows[0].status, "wrong");
  assert.equal(r.score, 67);
});

test("connecting the pieces is part of the score, but not for a single idea", () => {
  const all = units.map((u) => ({ id: u.id, status: "hit" }));
  assert.equal(scoreRecap(units, all, { status: "miss" }).score, 67);
  assert.equal(scoreRecap(units.slice(0, 1), all, { status: "miss" }).score, 100);
});

test("the last step asks only for big ideas not yet explained", () => {
  const o = openIdeas(units, ["u1", "u3"]);
  assert.deepEqual(o.explained.map((u) => u.id), ["u1"]);
  assert.deepEqual(o.missing.map((u) => u.id), ["u2"]);
});

test("units saved before importance existed: main and cause are big, facts are details", () => {
  const old = recapUnits([{ id: "a", kind: "main", text: "x" }, { id: "b", kind: "cause", text: "y" }, { id: "c", kind: "fact", text: "z" }]);
  assert.deepEqual(old.map((u) => u.importance), ["big", "big", "detail"]);
  assert.ok(old.every((u) => u.ask));
});

test("there is always at least one big idea, and at most five", () => {
  assert.equal(recapUnits([{ kind: "fact", text: "x" }])[0].importance, "big");
  const many = recapUnits(Array.from({ length: 8 }, (_, i) => ({ id: `u${i}`, kind: "cause", text: "x" })));
  assert.equal(many.filter((u) => u.importance === "big").length, 5);
});

test("bad AI output is handled: unknown ids, empty units, odd statuses", () => {
  assert.deepEqual(knownIds(["u1", "u1", "zz", 3], units), ["u1"]);
  assert.deepEqual(knownIds(undefined, units), []);
  assert.deepEqual(recapUnits(null), []);
  assert.equal(scoreRecap(units, [{ id: "u1", status: "great" }], "x").score, 0);
});

test("a skill's old-rule scores drop out once it has new ones; other skills are untouched", () => {
  const rows = [{ skill: "reconstruction" }, { skill: "reconstruction", rule: 2 }, { skill: "literal" }, { skill: "delayed_recall", rule: 1 }];
  assert.deepEqual(newestRuleOnly(rows), [rows[1], rows[2], rows[3]]);
  assert.equal(ruleFor("reconstruction"), 2);
  assert.equal(ruleFor("free_recall"), 1);
});
