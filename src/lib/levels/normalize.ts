// Models don't always return the exact JSON shape we ask for (a single object
// instead of a list, "B" instead of 1, choices keyed A–D). Accept the common
// variants instead of silently dropping every question.

type Raw = Record<string, unknown>;

const LETTERS = ["a", "b", "c", "d"];
const stripLabel = (s: string) => s.replace(/^\s*(?:\(?[A-Da-d][).:]|[1-4][).:])\s+/, "").trim();

/** The list of question objects, wherever the model put it. */
export function questionList(raw: unknown): Raw[] {
  if (Array.isArray(raw)) return raw.filter((x): x is Raw => !!x && typeof x === "object");
  if (!raw || typeof raw !== "object") return [];
  const o = raw as Raw;
  for (const key of ["questions", "items", "data", "results"]) if (Array.isArray(o[key])) return questionList(o[key]);
  return "question" in o || "stem" in o ? [o] : [];
}

/** Four choice strings, from an array or an {A: .., B: ..} object. */
export function choiceList(v: unknown): string[] | null {
  const arr = Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v as Raw) : null;
  if (!arr) return null;
  const texts = arr.map((c) => (typeof c === "string" ? c : c && typeof c === "object" ? String((c as Raw).text ?? (c as Raw).choice ?? "") : String(c ?? "")).trim());
  // Strip "A) " labels only when every choice has one ("A. baumannii" is a real answer).
  const labelled = texts.length === 4 && texts.every((t, i) => new RegExp(`^\\(?[${LETTERS[i]}${LETTERS[i].toUpperCase()}${i + 1}][).:]\\s`).test(t));
  const out = labelled ? texts.map(stripLabel) : texts;
  return out.length === 4 && out.every(Boolean) ? out : null;
}

/** 0–3 from an index, "2", "C", "(c)", or the answer's own text. */
export function answerIndex(q: Raw, choices: string[]): number | null {
  const v = q.answer ?? q.answerIndex ?? q.correct ?? q.correctAnswer ?? q.correct_answer;
  if (typeof v === "number" && Number.isInteger(v)) return v >= 0 && v < 4 ? v : null;
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (/^[0-3]$/.test(t)) return Number(t);
  const exact = choices.findIndex((c) => c.toLowerCase() === t.toLowerCase());
  if (exact >= 0) return exact;
  const letter = t.match(/^\(?([A-Da-d])\)?(?:[).:]|$)/);
  if (letter) return LETTERS.indexOf(letter[1].toLowerCase());
  const plain = stripLabel(t).toLowerCase();
  const hit = choices.findIndex((c) => c.toLowerCase() === plain);
  return hit >= 0 ? hit : null;
}

/**
 * Choices are shuffled after the AI writes its explanation, so "choice 2" or
 * "(B)" in the explanation points at the AI's order, not the A–D on screen.
 * `order[newPosition] = originalIndex`. Rewrites each reference to the letter shown.
 */
export function relabelExplanation(text: string, order: number[]): string {
  if (!text) return text;
  const LETTERS = "ABCDE".slice(0, Math.max(1, Math.min(5, order.length)));
  const shown = (orig: number) => (orig >= 0 && orig < order.length ? LETTERS[order.indexOf(orig)] : null);
  // Case-sensitive on purpose: "choice A. baumannii" is a genus, "choice B. The…" is a reference.
  const ref = /\b([Cc]hoices?|[Oo]ptions?|[Aa]nswers?|CHOICES?|OPTIONS?)\s*\(?([0-5]|[A-Ea-e])\)?(?![\w'])(?!\.\s?[a-z])/g;
  // Digits: we ask for 0-based indexes, so assume that unless a number one past the end shows it's 1-based.
  const digits = [...text.matchAll(ref)].map((m) => m[2]).filter((d) => /\d/.test(d));
  const oneBased = digits.includes(String(order.length)) && !digits.includes("0");
  let out = text.replace(ref, (all, word: string, id: string) => {
    const orig = /\d/.test(id) ? Number(id) - (oneBased ? 1 : 0) : "abcde".indexOf(id.toLowerCase());
    const letter = shown(orig);
    return letter ? `${word} ${letter}` : all;
  });
  // Bare "(B)" style references.
  out = out.replace(/\(([A-E])\)/g, (all, l: string) => {
    const letter = shown("ABCDE".indexOf(l));
    return letter ? `(${letter})` : all;
  });
  return out;
}

/** Prompt rules for answer choices, shared by every multiple-choice generator. */
export const CHOICE_RULES = `Answer choices:
- Exactly 4, one clearly best. Each wrong choice fails for its own different, believable reason (a misread, an unsupported leap, a missing key piece, the wrong order). Never two wrong choices that fail the same way.
- Word every choice differently. Do not start all choices with the same phrase or repeat the stem's wording in each; put shared context in the question instead. No two choices may differ by only a word or two, except when the question asks which version of a sentence is correct, where the versions differ only at the point being tested.
- Keep choices about the same length, so length gives nothing away.
- No self-contradictory or illogical choices (e.g. "consistent with X, but this rules out X"). A wrong choice should be tempting to someone who read carelessly, not obviously absurd.`;

function words(s: string): string[] {
  return s.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, " ").split(/\s+/).filter(Boolean);
}

/**
 * True when the choices are too alike to be a fair question: two choices that
 * share almost all their words, or all four opening with the same long phrase.
 */
export function repetitiveChoices(choices: string[]): boolean {
  const sets = choices.map((c) => new Set(words(c)));
  for (let i = 0; i < sets.length; i++) {
    for (let j = i + 1; j < sets.length; j++) {
      const a = sets[i];
      const b = sets[j];
      const shared = [...a].filter((w) => b.has(w)).length;
      const union = new Set([...a, ...b]).size;
      if (union >= 6 && shared / union >= 0.8) return true;
    }
  }
  const lists = choices.map(words);
  let common = 0;
  while (lists.every((l) => l[common] !== undefined && l[common] === lists[0][common])) common++;
  return common >= 6;
}
