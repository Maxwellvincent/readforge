// Skill catalogue for Comprehension Training.
// Each skill is measured on its own so the dashboard can show where the
// bottleneck really is (reading vs understanding vs connecting vs recall).

export type TrainingMode = "diagnostic" | "lecture" | "vignette" | "recall";
export type Domain = "medical" | "nonmedical";
export type ErrorTag = "K" | "C" | "M" | "R";

export type SkillId =
  // Lecture ladder (7 levels)
  | "literal"
  | "semantic"
  | "relationships"
  | "mechanism"
  | "inference"
  | "transfer"
  | "reconstruction"
  // Diagnostic / recall
  | "main_idea"
  | "free_recall"
  | "cued_recall"
  | "recognition"
  | "causal_sequencing"
  | "synthesis"
  | "delayed_recall"
  | "long_recall"
  // Vignette reading efficiency
  | "question_interpretation"
  | "selective_attention"
  | "compression"
  | "vignette_accuracy";

export interface SkillDef {
  id: SkillId;
  label: string;
  group: SkillGroupId;
  question: string; // what the skill answers, in plain words
}

export type SkillGroupId =
  | "understand"
  | "connect"
  | "infer"
  | "filter"
  | "recall";

export const SKILL_GROUPS: { id: SkillGroupId; label: string; blurb: string }[] = [
  { id: "understand", label: "Understand", blurb: "Do the words and sentences land?" },
  { id: "connect", label: "Connect", blurb: "Can you chain cause → effect in the right order?" },
  { id: "infer", label: "Infer & Apply", blurb: "Can you go past what's written?" },
  { id: "filter", label: "Filter", blurb: "Can you find what matters fast?" },
  { id: "recall", label: "Recall", blurb: "Can you rebuild it without looking?" },
];

export const SKILLS: Record<SkillId, SkillDef> = {
  literal: { id: "literal", label: "Literal", group: "understand", question: "What is it saying, in your words?" },
  semantic: { id: "semantic", label: "Word meaning", group: "understand", question: "What does this term mean here?" },
  main_idea: { id: "main_idea", label: "Main idea", group: "understand", question: "What is the point of the passage?" },
  relationships: { id: "relationships", label: "Relationships", group: "connect", question: "What is the trigger, the responder and the effect?" },
  mechanism: { id: "mechanism", label: "Mechanism", group: "connect", question: "Why does A lead to B?" },
  causal_sequencing: { id: "causal_sequencing", label: "Causal order", group: "connect", question: "Are the links chained in the right order?" },
  synthesis: { id: "synthesis", label: "Synthesis", group: "connect", question: "Can you organise the pieces into one explanation?" },
  inference: { id: "inference", label: "Inference", group: "infer", question: "What follows that isn't written?" },
  transfer: { id: "transfer", label: "Transfer", group: "infer", question: "Can you apply it to a new case?" },
  question_interpretation: { id: "question_interpretation", label: "Question reading", group: "filter", question: "What is the question actually asking?" },
  selective_attention: { id: "selective_attention", label: "Relevant vs noise", group: "filter", question: "Which lines matter?" },
  compression: { id: "compression", label: "Compression", group: "filter", question: "Can you squeeze the stem into one sentence?" },
  vignette_accuracy: { id: "vignette_accuracy", label: "Vignette accuracy", group: "filter", question: "Did you get the question right?" },
  free_recall: { id: "free_recall", label: "Free recall", group: "recall", question: "What do you remember with no cues?" },
  cued_recall: { id: "cued_recall", label: "Cued recall", group: "recall", question: "What do you remember with hints?" },
  recognition: { id: "recognition", label: "Recognition", group: "recall", question: "Can you pick it from choices?" },
  reconstruction: { id: "reconstruction", label: "Reconstruction", group: "recall", question: "Can you rebuild it closed-book?" },
  delayed_recall: { id: "delayed_recall", label: "Next-day recall", group: "recall", question: "Is it still there tomorrow?" },
  long_recall: { id: "long_recall", label: "Week and month recall", group: "recall", question: "Is it still there weeks later?" },
};

export const LADDER: SkillId[] = [
  "literal",
  "semantic",
  "relationships",
  "mechanism",
  "inference",
  "transfer",
  "reconstruction",
];

export const ERROR_TAGS: Record<ErrorTag, string> = {
  K: "Knowledge: didn't know the fact",
  C: "Concept: mixed up or misunderstood the idea",
  M: "Mechanism: right pieces, wrong chain",
  R: "Reading: missed or misread what the text said",
};

// ── Adaptive assistance ──────────────────────────────────────────────
// Hints fade as the skill improves (weighted clothing coming off).
// Based on the rolling average of the last few independent attempts.
export function hintsAllowed(recentScores: number[]): number {
  if (recentScores.length < 3) return 2;
  const avg = average(recentScores.slice(-5));
  if (avg >= 80) return 0;
  if (avg >= 60) return 1;
  return 2;
}

// ── Rank labels (fun layer, driven by real scores) ───────────────────
export function rankFor(score: number): { rank: string; color: string } {
  if (score >= 90) return { rank: "Kage", color: "text-amber-400" };
  if (score >= 75) return { rank: "Jonin", color: "text-purple-400" };
  if (score >= 60) return { rank: "Chunin", color: "text-sky-400" };
  if (score >= 40) return { rank: "Genin", color: "text-emerald-400" };
  return { rank: "Academy", color: "text-muted-foreground" };
}

// Overall power level: mean of group scores scaled to 0–9000.
export function powerLevel(groupScores: number[]): number {
  const present = groupScores.filter((s) => Number.isFinite(s));
  if (present.length === 0) return 0;
  return Math.round(average(present) * 90);
}

export function average(xs: number[]): number {
  if (xs.length === 0) return NaN;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function wpm(words: number, seconds: number): number {
  if (!seconds || seconds <= 0) return 0;
  return Math.round((words / seconds) * 60);
}

// Confidence (1–5) mapped to an expected % so we can compare with real score.
export function confidenceToPercent(c: number): number {
  return Math.round(((c - 1) / 4) * 100);
}
