// Client-safe Word Bank constants (no FSRS import, so it can ship to the browser).

export const MASTERED_STABILITY_DAYS = 120;
export type QuizKind = "explain" | "cloze" | "use";
export type Grade = 1 | 2 | 3 | 4; // Again, Hard, Good, Easy
export const GRADE_LABELS: Record<Grade, string> = { 1: "Again", 2: "Hard", 3: "Good", 4: "Easy" };

/**
 * A root you chose to start today ("Learn 10 new roots"): ready to quiz straight away, but extra,
 * so it isn't counted in today's due reviews. If you leave it, it joins them after 12 hours.
 */
export function isExtraRoot(r: { reviews?: number; dueAt?: string; startedAt?: string }, now: number): boolean {
  return !r.reviews && !!r.startedAt && r.dueAt === r.startedAt && now - new Date(r.startedAt).getTime() < 12 * 3_600_000;
}

/** Rotate question types so the word is met from different angles. */
export function quizKind(reviews: number, hasCloze: boolean): QuizKind {
  const order: QuizKind[] = ["explain", "cloze", "use"];
  const k = order[reviews % order.length];
  return k === "cloze" && !hasCloze ? "use" : k;
}

/** Suggested grade from a 0–100 quiz score; you can override it. */
export function gradeFromScore(score: number): Grade {
  if (score >= 90) return 4;
  if (score >= 70) return 3;
  if (score >= 50) return 2;
  return 1;
}

// "Explain it" is scored on two things: the meaning (what the word is) and the
// concept (why it happens, how it works, what it leads to). The meaning drives the
// schedule, because that's what the card tests. The concept is shown on its own.
export interface ExplainGrade {
  meaning: number; // 0-100
  concept: number | null; // 0-100, null when the answer gave no cause, mechanism or effect
  meaningNote: string;
  conceptNote: string;
}

const KNOWS = 70;

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

export function cleanExplainGrade(raw: unknown): ExplainGrade {
  const g = (raw ?? {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" || (typeof v === "string" && v.trim()) ? Number(v) : NaN);
  const meaning = num(g.meaning);
  const concept = num(g.concept);
  if (!Number.isFinite(meaning)) throw new Error("The AI's grade couldn't be read. Try again.");
  return {
    meaning: clamp(meaning),
    concept: Number.isFinite(concept) ? clamp(concept) : null,
    meaningNote: String(g.meaningNote ?? ""),
    conceptNote: String(g.conceptNote ?? ""),
  };
}

/** The meaning is missing, but there's enough in the answer to build on. */
export function needsNudge(meaning: number, concept: number | null): boolean {
  return meaning < KNOWS && (meaning >= 40 || (concept ?? 0) >= 50);
}

/** Written here, not by the AI, so it can't give the answer away. */
export function nudgeText(word: string, roots: { part: string }[], concept: number | null): string {
  const start = (concept ?? 0) >= KNOWS ? "Your concept is strong. One piece is missing: " : "You're partway there. ";
  const parts = roots.map((r) => r.part).filter(Boolean);
  return `${start}what is ${word} itself, apart from its causes and effects?${parts.length > 1 ? ` Use the parts: ${parts.join(" + ")}.` : ""}`;
}

export function bestConcept(a: number | null, b: number | null): number | null {
  return a === null ? b : b === null ? a : Math.max(a, b);
}

export function suggestExplain(meaning: number, concept: number | null, nudged: boolean): { grade: Grade; why: string } {
  const strong = (concept ?? 0) >= KNOWS;
  if (meaning < KNOWS && strong) return { grade: 2, why: "Your concept is strong, but the meaning itself is still missing." };
  if (nudged && meaning >= KNOWS) {
    return strong
      ? { grade: 3, why: "You had the concept and named the meaning after one nudge." }
      : { grade: 2, why: "You got the meaning, but it took a nudge." };
  }
  return { grade: gradeFromScore(meaning), why: "" };
}

/** Nudge for a saved meaning that isn't one, or null. You can always save your version anyway. */
export function meaningNudge(word: string, kind: unknown): string | null {
  if (kind === "cause") return `That sounds like a cause of ${word}. What is the word itself?`;
  if (kind === "effect") return `That sounds like an effect of ${word}. What is the word itself?`;
  if (kind === "wrong") return `That doesn't match the definition of ${word}. Take another look?`;
  return null;
}

// Categories keep a growing Word Bank browsable: medical words by body system, the rest by theme.
export type WordCategory = "medical" | "general";
export const MEDICAL_TOPICS = [
  "Cardiovascular",
  "Respiratory",
  "Gastrointestinal",
  "Renal & urinary",
  "Neurology",
  "Psychiatry & behavior",
  "Musculoskeletal",
  "Endocrine",
  "Reproductive",
  "Hematology & oncology",
  "Immunology & infection",
  "Dermatology",
  "Pharmacology",
  "Anatomy & general",
] as const;
export const GENERAL_TOPICS = ["Emotion & character", "Thought & argument", "Science & technology", "Society & law", "Everyday & other"] as const;

export function cleanCategory(category: unknown, topic: unknown): { category: WordCategory; topic: string } {
  const cat: WordCategory = category === "medical" ? "medical" : "general";
  const list: readonly string[] = cat === "medical" ? MEDICAL_TOPICS : GENERAL_TOPICS;
  const t = String(topic ?? "").toLowerCase();
  const hit = list.find((x) => x.toLowerCase() === t) ?? list.find((x) => t && x.toLowerCase().includes(t.split(/[ &]/)[0]));
  return { category: cat, topic: hit ?? list[list.length - 1] };
}
