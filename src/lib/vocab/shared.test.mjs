import assert from "node:assert/strict";
import { test } from "node:test";
import { bestConcept, cleanExplainGrade, meaningNudge, needsNudge, nudgeText, suggestExplain } from "./shared.ts";

const roots = [{ part: "oligo-" }, { part: "hydr-" }, { part: "amnios" }];

test("strong concept with the meaning missing asks for the meaning first", () => {
  assert.equal(needsNudge(30, 90), true);
});

test("a half-right meaning gets a nudge even without any concept", () => {
  assert.equal(needsNudge(55, null), true);
});

test("a known meaning, or an answer with nothing to build on, gets no nudge", () => {
  assert.equal(needsNudge(80, null), false);
  assert.equal(needsNudge(10, null), false);
  assert.equal(needsNudge(10, 20), false);
});

test("naming the meaning after a nudge earns Good when the concept was strong", () => {
  assert.equal(suggestExplain(95, 90, true).grade, 3); // never Easy: it took a nudge
});

test("naming the meaning after a nudge is Hard without a strong concept", () => {
  assert.equal(suggestExplain(95, null, true).grade, 2);
});

test("a strong concept never hides a missing meaning", () => {
  const s = suggestExplain(20, 100, false);
  assert.equal(s.grade, 2);
  assert.match(s.why, /meaning/);
  assert.equal(suggestExplain(20, 100, true).grade, 2);
});

test("a plain correct definition is not marked down for leaving the concept out", () => {
  assert.equal(suggestExplain(95, null, false).grade, 4);
  assert.equal(suggestExplain(75, 10, false).grade, 3);
});

test("a wrong answer is still Again", () => {
  assert.equal(suggestExplain(10, null, false).grade, 1);
});

test("the nudge shows root parts but not what they mean", () => {
  const t = nudgeText("oligohydramnios", roots, 90);
  assert.match(t, /oligo- \+ hydr- \+ amnios/);
  assert.doesNotMatch(t, /fluid|few|water/);
  assert.doesNotMatch(nudgeText("dyspnea", [], 90), /\+/);
});

test("model output is cleaned: null concept stays null, numbers are clamped", () => {
  assert.deepEqual(cleanExplainGrade({ meaning: 140, concept: null, meaningNote: "a" }), {
    meaning: 100,
    concept: null,
    meaningNote: "a",
    conceptNote: "",
  });
  assert.equal(cleanExplainGrade({ meaning: "35", concept: "80" }).concept, 80);
  assert.equal(cleanExplainGrade({ meaning: 35, concept: "null" }).concept, null);
});

test("an unreadable meaning score is an error, not a zero", () => {
  assert.throws(() => cleanExplainGrade({ concept: 80 }));
});

test("the fill-in can't lower the concept you already showed", () => {
  assert.equal(bestConcept(90, 60), 90);
  assert.equal(bestConcept(null, 60), 60);
  assert.equal(bestConcept(null, null), null);
});

test("a saved meaning that is only a cause gets a nudge naming that", () => {
  assert.match(meaningNudge("oligohydramnios", "cause"), /a cause of oligohydramnios/);
  assert.match(meaningNudge("oligohydramnios", "effect"), /an effect of oligohydramnios/);
  assert.match(meaningNudge("oligohydramnios", "wrong"), /doesn't match/);
});

test("a good saved meaning, or an unreadable check, never gets in the way", () => {
  assert.equal(meaningNudge("dyspnea", "meaning"), null);
  assert.equal(meaningNudge("dyspnea", undefined), null);
  assert.equal(meaningNudge("dyspnea", "banana"), null);
});
