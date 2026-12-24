import assert from "node:assert/strict";
import { test } from "node:test";
import { isQuoteFrom, textSteps } from "./steps.ts";

const p = "It was the _best_ of times,\nit was the worst of times—“we had everything before us,” they said.";

test("quotes must be in the passage word for word", () => {
  assert.ok(isQuoteFrom("“it was the best of times”", p));
  assert.ok(isQuoteFrom("we had everything before us.", p));
  assert.ok(!isQuoteFrom("it was a good time", p));
  assert.ok(!isQuoteFrom("“”", p));
});

test("steps with invented quotes are dropped, and one step alone isn't a path", () => {
  const good = { quote: "the worst of times", means: "Both are true at once." };
  const other = { quote: "“everything before us”", means: "They still had hope." };
  assert.deepEqual(textSteps([good, { quote: "made up", means: "x" }, other], p), [good, { quote: "everything before us", means: "They still had hope." }]);
  assert.equal(textSteps([good, { quote: "made up", means: "x" }], p), undefined);
  assert.equal(textSteps([null, "x"], p), undefined);
  assert.equal(textSteps("nope", p), undefined);
});
