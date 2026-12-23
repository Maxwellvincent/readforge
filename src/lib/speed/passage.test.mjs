import assert from "node:assert/strict";
import { test } from "node:test";
import { countsForLevel, MIN_LEVEL_WORDS, opening, takeTurns, wikiSections, words } from "./passage.ts";

const sentence = "The crew sailed east toward the island before the storm could catch them. "; // 13 words
const para = (n) => sentence.repeat(n).trim();

test("a feed teaser is never offered and never counts", () => {
  const teaser = "Current attempts to enthrone close reading are backwards-looking, a last-ditch academic effort to shore up an exhausted paradigm";
  assert.equal(opening(teaser), null);
  assert.equal(countsForLevel(19), false);
  assert.equal(countsForLevel(undefined), false);
  assert.equal(countsForLevel(MIN_LEVEL_WORDS), true);
});

test("a long article is cut to its opening, wording unchanged, on a sentence end", () => {
  const text = para(100);
  const cut = opening(text);
  assert.ok(text.startsWith(cut));
  assert.ok(cut.endsWith("them."));
  assert.ok(words(cut) >= MIN_LEVEL_WORDS && words(cut) <= 420);
});

test("decimals and short paragraphs survive the cut", () => {
  const text = `${para(10)}\n\nPrevalence is 0.02% in Europe.\n\n${para(30)}`;
  assert.ok(opening(text).includes("Prevalence is 0.02% in Europe."));
});

test("wikipedia sections drop plots, lists and stubs", () => {
  const extract = `${para(20)}\n\n== Plot ==\n${para(20)}\n\n== Production ==\n=== Early years ===\n${para(20)}\n\n== Legacy ==\nShort.\n\n== See also ==\n${para(20)}`;
  const got = wikiSections(extract);
  assert.deepEqual(got.map((s) => s.title), ["", "Production"]);
  assert.ok(!got[1].text.includes("Early years"));
});

test("topics take turns, without repeats", () => {
  const k = (...ids) => ids.map((key) => ({ key }));
  assert.deepEqual(takeTurns([k("a1", "a2", "a3"), k("b1"), k("a1", "c1")], 4).map((x) => x.key), ["a1", "b1", "a2", "c1"]);
});
