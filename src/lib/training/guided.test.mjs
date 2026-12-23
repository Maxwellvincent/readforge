import assert from "node:assert/strict";
import { test } from "node:test";
import { asksForLine, clueToAsk, nextStep, readWalkthrough, verdictOf } from "./guided.ts";
import { jumpsAhead, overclaims } from "./reasoning.ts";

const row = (x = {}) => ({ stage: 3, level: 2, correct: true, hints: 0, skipped: false, attention: 80, seconds: 200, written: null, ...x });

test("a line is asked for after a miss or a guess, and once in a clean block", () => {
  assert.equal(asksForLine({ correct: false, confidence: 5 }, [], false), true);
  assert.equal(asksForLine({ correct: true, confidence: 2 }, [], false), true);
  assert.equal(asksForLine({ correct: true, confidence: 4 }, [], false), false);
  assert.equal(asksForLine({ correct: true, confidence: 4 }, [row(), row()], true), true);
  assert.equal(asksForLine({ correct: true, confidence: 4 }, [row({ written: "skipped" }), row()], true), false);
});

test("the clue asked about is the one against your pick, then a missed line, then the last", () => {
  const f = [{ spotted: true }, { spotted: false }, { spotted: true }];
  assert.equal(clueToAsk([2, 0, -1], 1, f), 0);
  assert.equal(clueToAsk([2, 0, -1], 2, f), 1);
  assert.equal(clueToAsk([], 0, [{ spotted: null }, { spotted: null }]), 1);
  assert.equal(clueToAsk([9], 0, f), 1);
});

test("what you wrote never moves you up or down, and pace only counts in Exam", () => {
  assert.equal(nextStep(3, 2, [row({ written: "missed" }), row({ written: "missed" })]).stage, 4);
  assert.equal(nextStep(4, 2, [row({ stage: 4 }), row({ stage: 4 })]).level, 2);
  assert.equal(nextStep(3, 2, [row({ attention: 40 }), row()]).stage, 3);
});

test("grades and settings read safely", () => {
  assert.deepEqual([80, 79, 40, 39].map(verdictOf), ["got it", "partly", "partly", "missed"]);
  assert.equal(readWalkthrough("nonsense"), "miss");
  assert.equal(readWalkthrough("ask"), "ask");
});

test("claiming certainty is flagged for a second look; leaning isn't", () => {
  const f = (meaning, link = "") => ({ meaning, link, open: ["muscle", "nerve"] });
  assert.deepEqual(overclaims([f("Large muscles are weak.", "This rules out a nerve-root cause."), f("Makes a nerve problem less likely.")]), [0]);
  assert.deepEqual(jumpsAhead([f("Could be Lambert-Eaton syndrome."), f("x")], "Lambert-Eaton syndrome"), [0]);
});
