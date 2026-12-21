// Client-safe Word Bank constants (no FSRS import, so it can ship to the browser).

export const MASTERED_STABILITY_DAYS = 120;
export type QuizKind = "explain" | "cloze" | "use";
export type Grade = 1 | 2 | 3 | 4; // Again, Hard, Good, Easy
export const GRADE_LABELS: Record<Grade, string> = { 1: "Again", 2: "Hard", 3: "Good", 4: "Easy" };

/** Rotate question types so the word is met from different angles. */
export function quizKind(reviews: number, hasCloze: boolean): QuizKind {
  const order: QuizKind[] = ["explain", "cloze", "use"];
  const k = order[reviews % order.length];
  return k === "cloze" && !hasCloze ? "use" : k;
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
