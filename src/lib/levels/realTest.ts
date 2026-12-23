// Real test questions inside Level Up practice: complete passages from the NAEP
// grade 12 reading test, with the share of 12th graders nationwide who got each
// question right. Answers count toward the same skills as any other question and
// are also kept at users/{uid}/realTest/{itemId} for the comparison.
//
// naep.json holds only passages free of third-party copyright, copied from the
// NAEP Questions Tool with its answer key and national results. The explanations
// are ours. Sets are served whole and in test order, so the national figures stay
// comparable.
import { adminDb } from "@/lib/firebase/admin";
import type { LevelQuestion } from "./ai";
import naep from "./naep.json";
import type { LevelSkillId } from "./skills";
import { recordAnswer } from "./store";

interface TestItem {
  id: string;
  skill: LevelSkillId;
  question: string;
  choices: string[];
  answer: number;
  national: number; // percent of 12th graders who got it right
  explanation: string;
}

interface TestSet {
  id: string;
  title: string;
  author?: string;
  note: string;
  year: number;
  passage: string;
  items: TestItem[];
}

interface TestAnswer {
  item: string;
  set: string;
  correct: boolean;
  at: string;
}

export const TEST_SETS = naep as TestSet[];
/** Days between passages, so each one is a fresh reading of how you're doing. */
export const DAYS_BETWEEN = 21;
const DAY = 86_400_000;
const TOOL_URL = "https://www.nationsreportcard.gov/nqt/searchquestions";

function col(uid: string) {
  return adminDb().collection("users").doc(uid).collection("realTest");
}

async function answers(uid: string): Promise<TestAnswer[]> {
  return (await col(uid).get()).docs.map((d) => d.data() as TestAnswer);
}

/** The set to mix into practice for this skill now, if one is due. A set left half done comes back first. */
export function dueSet(done: TestAnswer[], skill: LevelSkillId, now = Date.now()): { set: TestSet; items: TestItem[] } | null {
  const answered = new Set(done.map((a) => a.item));
  const left = (s: TestSet) => s.items.filter((i) => !answered.has(i.id));
  const fits = (s: TestSet) => s.items.some((i) => i.skill === skill);
  const open = TEST_SETS.find((s) => left(s).length && left(s).length < s.items.length);
  if (open) return fits(open) ? { set: open, items: left(open) } : null;
  const last = Math.max(0, ...done.map((a) => Date.parse(a.at)));
  if (now - last < DAYS_BETWEEN * DAY) return null;
  const set = TEST_SETS.find((s) => left(s).length && fits(s));
  return set ? { set, items: set.items } : null;
}

export async function dueQuestions(uid: string, skill: LevelSkillId): Promise<LevelQuestion[]> {
  const due = dueSet(await answers(uid), skill);
  if (!due) return [];
  const { set, items } = due;
  return items.map((i) => ({
    passage: set.passage,
    question: i.question,
    choices: i.choices,
    answer: i.answer,
    explanation: i.explanation,
    difficulty: i.national > 60 ? 2 : i.national >= 40 ? 3 : 4,
    source: {
      kind: "test" as const,
      title: set.title,
      author: set.author,
      name: `U.S. Department of Education, NAEP ${set.year} Reading Assessment, grade 12`,
      url: TOOL_URL,
    },
    test: { id: i.id, skill: i.skill, national: i.national, note: set.note, number: set.items.indexOf(i) + 1, of: set.items.length },
  }));
}

/** Marks the answer here, keeps the first try only, and scores the question's own skill. */
export async function recordTestAnswer(uid: string, itemId: string, choice: number) {
  const set = TEST_SETS.find((s) => s.items.some((i) => i.id === itemId));
  const item = set?.items.find((i) => i.id === itemId);
  if (!set || !item) return null;
  const correct = choice === item.answer;
  const ref = col(uid).doc(item.id);
  const first = await adminDb().runTransaction(async (tx) => {
    if ((await tx.get(ref)).exists) return false;
    const row: TestAnswer = { item: item.id, set: set.id, correct, at: new Date().toISOString() };
    tx.set(ref, row);
    return true;
  });
  return first ? recordAnswer(uid, item.skill, correct, item.question, true) : null;
}

export interface TestResult {
  title: string;
  year: number;
  date: string;
  right: number;
  answered: number;
  /** Average percent of 12th graders right on the same questions. */
  national: number;
}

export interface TestSummary extends Omit<TestResult, "title" | "year" | "date"> {
  sets: TestResult[];
  /** How many of these a reader right at the national average would usually get (middle 80%). */
  typical: [number, number];
  totalSets: number;
  /** Earliest day the next passage can appear; null when none are left or one is already due. */
  nextOn: string | null;
}

export function summarize(done: TestAnswer[], now = Date.now()): TestSummary {
  const by = new Map(done.map((a) => [a.item, a]));
  const pct = (items: TestItem[]) => (items.length ? Math.round(items.reduce((n, i) => n + i.national, 0) / items.length) : 0);
  const right = (items: TestItem[]) => items.filter((i) => by.get(i.id)!.correct).length;
  const all: TestItem[] = [];
  const sets: TestResult[] = [];
  for (const s of TEST_SETS) {
    const items = s.items.filter((i) => by.has(i.id));
    if (!items.length) continue;
    all.push(...items);
    const date = items.map((i) => by.get(i.id)!.at).sort().at(-1)!;
    sets.push({ title: s.title, year: s.year, date, right: right(items), answered: items.length, national: pct(items) });
  }
  sets.sort((a, b) => a.date.localeCompare(b.date));
  const last = Math.max(0, ...done.map((a) => Date.parse(a.at)));
  const next = last + DAYS_BETWEEN * DAY;
  const open = TEST_SETS.some((s) => s.items.some((i) => by.has(i.id)) && s.items.some((i) => !by.has(i.id)));
  const untouched = TEST_SETS.length - sets.length;
  return {
    sets,
    right: right(all),
    answered: all.length,
    national: pct(all),
    typical: middle80(all.map((i) => i.national / 100)),
    totalSets: TEST_SETS.length,
    nextOn: !open && untouched && next > now ? new Date(next).toISOString() : null,
  };
}

export async function getTestSummary(uid: string): Promise<TestSummary> {
  return summarize(await answers(uid));
}

/** 10th and 90th percentile of the number right when each question is right with its own chance. */
function middle80(chances: number[]): [number, number] {
  let dist = [1];
  for (const p of chances) {
    const next = new Array(dist.length + 1).fill(0);
    dist.forEach((d, k) => {
      next[k] += d * (1 - p);
      next[k + 1] += d * p;
    });
    dist = next;
  }
  const at = (q: number) => {
    let sum = 0;
    return Math.max(0, dist.findIndex((d) => (sum += d) >= q));
  };
  return [at(0.1), at(0.9)];
}
