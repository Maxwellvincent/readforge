// What a real Step 1 looks like, from public NBME and USMLE documents, and how cases build up to it.
//
// Difficulty: NBME's Comprehensive Basic Science Exam item report (2022) projects what share of Step 1
//   examinees would get each of its 195 scored questions right. Mean 72%, median 77%, range 37-95%.
//   https://www.nbme.org/sites/default/files/2022-04/CBSE_Item_Analysis_Report_2022.pdf
// Content: USMLE Step 1 content specifications (system and competency ranges; midpoints used here).
//   https://www.usmle.org/exam-resources/step-1-materials/step-1-content-outline-and-specifications
// Length: roughly 40-250 words with a middle of about 90, estimated from 40 official sample questions.
//   https://www.usmle.org/exam-resources/step-1-materials/step-1-sample-test-questions
//
// These steer the AI. They can't prove a new question is that hard: only many students' answers could.

/** Deciles (0th to 100th) of "percent of examinees who get it right" across the 195 questions. */
const PERCENT_RIGHT = [37, 52, 58, 64, 70, 77, 79, 82, 85, 87, 95];

/** How much of the real range each level draws from, starting with the easiest questions. Level 5 is all of it. */
const EASIEST_SHARE = [0.25, 0.45, 0.65, 0.85, 1];
const WORDS: [number, number][] = [[50, 70], [60, 85], [70, 100], [80, 120], [60, 150]];

export const LEVEL_LABEL = [
  "Easiest quarter of Step 1 questions, short cases",
  "Easier half, short cases",
  "Easier two thirds, middling cases",
  "Nearly the full range, longer cases",
  "The real Step 1 mix: easy to hard, short to long",
];

const at = (xs: number[], q: number) => {
  const p = Math.max(0, Math.min(1, q)) * (xs.length - 1);
  const i = Math.min(xs.length - 2, Math.floor(p));
  return xs[i] + (xs[i + 1] - xs[i]) * (p - i);
};

/** Share of examinees this question should be written for, and how long the case is. `r` is injectable for checks. */
export function drawTarget(level: number, r: () => number = Math.random): { percentRight: number; words: number } {
  const i = Math.max(0, Math.min(4, Math.round(level) - 1));
  const [lo, hi] = WORDS[i];
  return {
    percentRight: Math.round(at(PERCENT_RIGHT, 1 - EASIEST_SHARE[i] * r())),
    words: Math.round((lo + (hi - lo) * r()) / 5) * 5,
  };
}

/** What makes a question that hard. Never by obscure facts, trick wording or missing information. */
export function difficultyRules(percentRight: number): string {
  if (percentRight >= 85)
    return "Easy. A classic presentation with the textbook findings present. One step of reasoning from the findings to the answer. Wrong choices are plausible but each conflicts with a clear finding in the case.";
  if (percentRight >= 70)
    return "Average. A typical presentation described in plain words, not named signs or buzzwords. Usually two steps: recognize the condition, then answer something about it. One wrong choice is close and is ruled out by a single finding.";
  if (percentRight >= 55)
    return "Harder than average. A common condition with one classic finding absent or stated only as raw data. Two or three steps of reasoning. Two wrong choices are close, and telling them apart takes combining findings.";
  return "Hard. A testable, first-two-years concept in a less typical presentation. Three steps, ending in the mechanism or consequence rather than the name of the disease. Several choices share part of the right idea, and only one fits every finding.";
}

const BIOSTATS = "biostatistics, epidemiology and population health";
const COMMUNICATION = "communication, ethics and interpersonal skills";

// Weights are the midpoints of the official ranges. Where one official category holds several systems, the split is ours.
const SYSTEMS: [string, number][] = [
  ["human development, including children", 2],
  ["blood and lymphoreticular system", 6],
  ["immune system", 5],
  ["behavioral health", 4],
  ["nervous system and special senses", 8],
  ["musculoskeletal system", 6],
  ["skin and subcutaneous tissue", 4],
  ["cardiovascular system", 9],
  ["respiratory system", 6.5],
  ["renal and urinary system", 6.5],
  ["gastrointestinal tract", 5],
  ["liver, biliary system and pancreas", 3],
  ["reproductive system and pregnancy", 7],
  ["endocrine system", 7],
  ["multisystem processes: infection, genetic, metabolic, nutritional or toxic disorders", 10],
  [BIOSTATS, 5],
  [COMMUNICATION, 7.5],
];

// Applying basic science is 60-70% of Step 1 and diagnosis 20-25%. Choosing treatment steps isn't a Step 1 competency.
const SCIENCE = [
  "the underlying mechanism or pathophysiology",
  "the cause of a finding in the case",
  "the mechanism of action or an adverse effect of a drug",
  "the structure, cell type or location involved",
  "the enzyme, receptor, gene or mediator involved",
  "what a microscopic, lab or physiologic measurement would show, and so what process is at work",
];
const DIAGNOSIS = [
  "the most likely diagnosis",
  "the additional exam, lab, imaging or biopsy finding most likely to be present",
  "the part of the history most likely to explain the illness",
];
const SCIENCE_SHARE = 65 / (65 + 22.5);

export const pick = <T,>(xs: T[], r: () => number = Math.random) => xs[Math.min(xs.length - 1, Math.floor(r() * xs.length))];

export function drawSystem(avoid: Set<string>, r: () => number = Math.random): string {
  const open = SYSTEMS.filter(([s]) => !avoid.has(s));
  const from = open.length ? open : SYSTEMS;
  let left = r() * from.reduce((n, [, w]) => n + w, 0);
  for (const [s, w] of from) if ((left -= w) < 0) return s;
  return from[from.length - 1][0];
}

export function drawTask(system: string, r: () => number = Math.random): string {
  if (system === BIOSTATS) return "how to read a study's design, result, bias or test statistic";
  if (system === COMMUNICATION) return "the most appropriate thing for the physician to say or do";
  return pick(r() < SCIENCE_SHARE ? SCIENCE : DIAGNOSIS, r);
}
