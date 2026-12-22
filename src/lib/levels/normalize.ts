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
