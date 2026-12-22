// When a finished lecture section comes back for a memory check.
//
// Three rounds: about a day, a week and a month after learning it. Gaps are
// counted from the day the previous check was done, so a late check still
// leaves real time to forget before the next one.

const HOUR = 60 * 60 * 1000;

export type RecallStage = 1 | 2 | 3;

export const RECALL_STAGE_LABEL: Record<RecallStage, string> = {
  1: "Next-day check",
  2: "1-week check",
  3: "1-month check",
};

// Hours from finishing one check to the next: day 1 → day 7 → day 30.
const HOURS_TO_NEXT: Record<RecallStage, number | null> = {
  1: 6 * 24,
  2: 23 * 24,
  3: null,
};

/** Items saved before rounds existed have no stage; they are first checks. */
export function toStage(value: unknown): RecallStage {
  return value === 2 || value === 3 ? value : 1;
}

/** The check after this one, or null when the month check is done. */
export function nextCheck(stage: RecallStage, completedAt: Date): { stage: RecallStage; dueAt: Date } | null {
  const hours = HOURS_TO_NEXT[stage];
  if (hours === null) return null;
  return { stage: toStage(stage + 1), dueAt: new Date(completedAt.getTime() + hours * HOUR) };
}
