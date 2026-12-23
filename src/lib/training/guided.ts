// How Vignette training fades its help. Pure rules, shared by the trainer and the save route.
//
// You always answer first. The thought process comes afterwards, whether you were right or wrong.
//
// 1 Solve it          read and answer; hints if you ask
// 2 Find the clues    also tap the lines that decided it; hints if you ask
// 3 Explain the clues also say what they mean and sum up the case; no hints
// 4 Exam              question at the end, on the clock
//
// Answers before any help count toward your scores. A hinted or skipped question never does.

export type Stage = 1 | 2 | 3 | 4;

export const STAGES: Record<Stage, { name: string; blurb: string }> = {
  1: { name: "Solve it", blurb: "Read the question, then the case, and answer. Then see the thought process, clue by clue." },
  2: { name: "Find the clues", blurb: "Tap the lines that decide it, then answer. Then compare your thinking with the thought process." },
  3: { name: "Explain the clues", blurb: "Tap the lines, say what they tell you, sum up the case, then answer. No hints." },
  4: { name: "Exam", blurb: "Question at the end, like the real thing, with a 90-second target." },
};

/** Step 1 blocks are 30 minutes for up to 20 questions. */
export const STEP1_SECONDS = 90;

export const clampStage = (n: unknown): Stage => Math.max(1, Math.min(4, Math.round(Number(n)) || 1)) as Stage;
export const clampLevel = (n: unknown) => Math.max(1, Math.min(5, Math.round(Number(n)) || 1));

/** Where the time went. Writing is kept apart because the real exam has none. */
export interface StepTimes {
  question: number;
  case: number;
  answer: number;
  writing: number;
}
export const NO_TIME: StepTimes = { question: 0, case: 0, answer: 0, writing: 0 };
/** Exam-comparable time: everything except writing. */
export const paceSeconds = (t: StepTimes) => Math.round(t.question + t.case + t.answer);

/** What happened with one key finding. Not spotting it and not knowing it are different problems. */
export interface FindingResult {
  finding: string;
  /** Did you tap its line? null when the stage doesn't ask you to. */
  spotted: boolean | null;
  /** Could you say what it means, or did you mark it as not known? null when neither. */
  meaning: "knew" | "partly" | "unknown" | null;
}

export interface VignetteResult {
  index: number;
  topic: string;
  stage: Stage;
  level: number;
  correct: boolean;
  /** Pace time, without writing. */
  seconds: number;
  times: StepTimes;
  words: number;
  /** Share of Step 1 examinees the question was written for. */
  percentRight: number;
  /** null = not measured at this stage. */
  attention: number | null;
  compression: number | null;
  task: number | null;
  confidence: number | null;
  tags: ("K" | "C" | "M" | "R")[];
  findings: FindingResult[];
  /** Exam stage: which part you opened first. */
  openedFirst: "question" | "case" | null;
  /** Hints you asked for before answering. Missing on rows from before you answered first. */
  hints: number;
  /** "Haven't learned this yet": never scored. */
  skipped: boolean;
}

/** Enough of the key findings explained in your own words. Half, since much of Step 1 may not be taught yet. */
function explainedEnough(r: VignetteResult) {
  if (!r.findings.length) return true;
  return r.findings.filter((f) => f.meaning === "knew").length / r.findings.length >= 0.5;
}

function strong(r: VignetteResult): boolean {
  if (!r.correct || r.hints > 0) return false;
  if (r.stage === 1) return true;
  if (r.stage === 4) return r.seconds <= STEP1_SECONDS;
  return (r.attention ?? 0) >= 60 && (r.stage === 2 || explainedEnough(r));
}

/** Answered on your own, with nothing explained first. */
export const unaided = (r: { stage?: number; hints?: number; skipped?: boolean }) =>
  // Stages 1 and 2 used to explain the case before you answered; those rows have no `hints`.
  !r.skipped && !r.hints && (r.hints === 0 || !r.stage || r.stage >= 3);

/**
 * Two strong answers in a row ask more of you (or, in Exam, make the cases harder).
 * Two misses in your last three ask less. Only answers since the last change count.
 */
export function nextStep(
  stage: Stage,
  level: number,
  history: VignetteResult[]
): { stage: Stage; level: number; note: string | null } {
  const here: VignetteResult[] = [];
  for (const r of [...history].reverse()) {
    if (r.skipped) continue;
    if (r.stage !== stage || (stage === 4 && r.level !== level)) break;
    here.unshift(r);
  }
  const last2 = here.slice(-2);
  if (last2.length === 2 && last2.every(strong)) {
    if (stage < 4) {
      const next = (stage + 1) as Stage;
      return { stage: next, level, note: `Two strong in a row. Next step: ${STAGES[next].name}. ${STAGES[next].blurb}` };
    }
    if (level < 5) return { stage, level: level + 1, note: `Up to level ${level + 1}: harder cases, closer to the real Step 1 mix.` };
  }
  if (here.slice(-3).filter((r) => !r.correct).length >= 2) {
    if (stage === 4 && level > 1) return { stage, level: level - 1, note: `Back to level ${level - 1}: easier cases to steady up.` };
    if (stage > 1) {
      const prev = (stage - 1) as Stage;
      return { stage: prev, level, note: `Back to ${STAGES[prev].name} for a bit, so the steps stick.` };
    }
  }
  return { stage, level, note: null };
}

/** Cases start easy and stay easy until you find the clues yourself. */
export const caseLevel = (stage: Stage, level: number) => (stage <= 2 ? Math.min(level, 2) : level);

/** Which training step took longest, in plain words. */
export function longestStep(t: StepTimes): { label: string; seconds: number } {
  const rows = [
    { label: "reading the question", seconds: t.question },
    { label: "in the case", seconds: t.case },
    { label: "choosing an answer", seconds: t.answer },
  ];
  return rows.reduce((a, b) => (b.seconds > a.seconds ? b : a));
}

/** Score for tapped lines against the lines the answer needs (balances missing lines and tapping noise). */
export function lineScore(picked: number[], truth: number[]): number {
  if (truth.length === 0) return picked.length === 0 ? 100 : 0;
  const tp = picked.filter((p) => truth.includes(p)).length;
  if (tp === 0) return 0;
  const precision = tp / picked.length;
  const recall = tp / truth.length;
  return Math.round(((2 * precision * recall) / (precision + recall)) * 100);
}

/** Where a remembered stage came from; the newest of this device and your account wins. */
export interface VignetteSpot {
  stage: Stage;
  level: number;
  at: string;
}
export function readSpot(x: unknown): VignetteSpot | null {
  const o = x as Partial<VignetteSpot> | null;
  if (!o || typeof o !== "object" || !o.stage || !o.level) return null;
  return { stage: clampStage(o.stage), level: clampLevel(o.level), at: String(o.at ?? "") };
}
export const newerSpot = (a: VignetteSpot | null, b: VignetteSpot | null) => (!a ? b : !b ? a : b.at > a.at ? b : a);
