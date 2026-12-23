import assert from "node:assert/strict";
import { test } from "node:test";
import { argumentMap, isQuoteFrom } from "./argument.ts";

test("quotes must be in the passage word for word", () => {
  const p = "It was the _best_ of times,\nit was the worst of times—“we had everything before us,” they said.";
  assert.ok(isQuoteFrom("“it was the best of times”", p));
  assert.ok(isQuoteFrom("we had everything before us.", p));
  assert.ok(!isQuoteFrom("it was a good time", p));
  assert.ok(!isQuoteFrom("“”", p));
});

test("an argument map needs all three parts", () => {
  assert.deepEqual(argumentMap({ conclusion: " A ", evidence: "B", assumption: "C" }), { claim: "A", evidence: ["B"], gap: "C" });
  assert.equal(argumentMap({ claim: "A", evidence: [], gap: "C" }), undefined);
  assert.equal(argumentMap("nope"), undefined);
});
