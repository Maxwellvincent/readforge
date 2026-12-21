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

