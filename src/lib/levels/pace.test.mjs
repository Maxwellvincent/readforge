import assert from "node:assert/strict";
import { test } from "node:test";
import { targetSeconds } from "./pace.ts";

const run = (right, wrong, o = {}) => [
  ...Array(wrong).fill({ ok: false, words: 100, seconds: 20, difficulty: 2, ...o }),
  ...Array(right).fill({ ok: true, words: 100, seconds: 60, difficulty: 2, ...o }),
];

test("no clock until 8 of the last 10 are right", () => {
  assert.equal(targetSeconds(run(7, 0), 2, 100), null);
  assert.equal(targetSeconds(run(7, 3), 2, 100), null);
  assert.equal(targetSeconds(run(8, 2), 2, 100), 55); // 90% of the usual 60s; fast misses don't count
});

test("the clock leaves when accuracy drops, and restarts at a new difficulty", () => {
  assert.equal(targetSeconds([...run(10, 0), ...run(0, 3)], 2, 100), null);
  assert.equal(targetSeconds(run(10, 0), 3, 100), null);
});

test("scales with length and never asks for more than 240 words a minute", () => {
  assert.equal(targetSeconds(run(10, 0), 2, 200), 110);
  assert.equal(targetSeconds(run(10, 0, { seconds: 5 }), 2, 200), 50);
});

test("unmeasured answers give no target", () => {
  assert.equal(targetSeconds(run(10, 0, { seconds: null }), 2, 100), null);
});
