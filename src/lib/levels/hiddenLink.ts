// A comparison above 12th grade: questions from the Argument Reasoning Comprehension
// Task (Habernal, Wachsmuth, Gurevych & Stein, NAACL 2018), with how adults who report a
// college degree did on each one. hiddenLink.json holds 20 of its 100 human-tested
// questions, picked for clear wording and in the authors' own words; the counts are worked
// out from the published answers of all 180 participants. The reasons, links and
// participants' answers were released under CC0. Explanations are ours, and the one line
// of background each question had is left out.
//
// With two choices, a guess is right half the time, so these never move a Level Up score.
import { adminDb } from "@/lib/firebase/admin";
import type { LevelQuestion } from "./ai";
import items from "./hiddenLink.json";
import { middle80 } from "./chance";

interface LinkItem {
  id: string;
  set: number;
  topic: string;
  reason: string;
  claim: string;
  choices: string[];
  answer: number;
  degreeRight: number;
  degreeAsked: number;
  allRight: number;
  allAsked: number;
  explanation: string;
}

interface LinkAnswer {
  item: string;
  correct: boolean;
  at: string;
}

export const LINK_ITEMS = items as LinkItem[];
/** Days between sets of five. */
export const LINK_DAYS = 14;
const DAY = 86_400_000;
export const LINK_SOURCE = "https://aclanthology.org/N18-1175/";

const col = (uid: string) => adminDb().collection("users").doc(uid).collection("reasoningCheck");
const answers = async (uid: string) => (await col(uid).get()).docs.map((d) => d.data() as LinkAnswer);

/** Claims open with a capital; keep it only for names. */
const midSentence = (s: string) => (/^(Brazil|Google|Turkey|Iran|Medicare|Mother)\b/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));

/** The questions to mix in now: the rest of an unfinished set, or the next set once two weeks have passed. */
export function dueLinks(done: LinkAnswer[], now = Date.now()): LinkItem[] {
  const answered = new Set(done.map((a) => a.item));
  const next = LINK_ITEMS.find((i) => !answered.has(i.id));
  if (!next) return [];
  const set = LINK_ITEMS.filter((i) => i.set === next.set);
  const left = set.filter((i) => !answered.has(i.id));
  const last = Math.max(0, ...done.map((a) => Date.parse(a.at)));
  return left.length < set.length || now - last >= LINK_DAYS * DAY ? left : [];
}

export async function dueLinkQuestions(uid: string): Promise<LevelQuestion[]> {
  const due = dueLinks(await answers(uid));
  return due.map((i) => {
    const set = LINK_ITEMS.filter((x) => x.set === i.set);
    return {
      passage: `${i.topic}\n\n${i.reason} And since ________, I claim that ${midSentence(i.claim)}.`,
      question: "Which reason fills the gap? The wrong one usually leads to the opposite claim.",
      choices: i.choices,
      answer: i.answer,
      explanation: i.explanation,
      difficulty: 3,
      source: {
        kind: "test" as const,
        title: "The Argument Reasoning Comprehension Task",
        author: "Habernal, Wachsmuth, Gurevych and Stein",
        name: "NAACL",
        date: "2018",
        url: LINK_SOURCE,
      },
      test: {
        id: i.id,
        scored: false,
        kind: "Reasoning check",
        result: `${i.degreeRight} of ${i.degreeAsked} adults with a college degree got this right.`,
        note: "The arguments come from public comments. You're judging the logic, not whether you agree.",
        number: set.indexOf(i) + 1,
        of: set.length,
      },
    };
  });
}

/** Keeps the first try only. False when the id isn't one of these. */
export async function recordLinkAnswer(uid: string, itemId: string, choice: number): Promise<boolean> {
  const item = LINK_ITEMS.find((i) => i.id === itemId);
  if (!item) return false;
  const row: LinkAnswer = { item: item.id, correct: choice === item.answer, at: new Date().toISOString() };
  const ref = col(uid).doc(item.id);
  await adminDb().runTransaction(async (tx) => {
    if (!(await tx.get(ref)).exists) tx.set(ref, row);
  });
  return true;
}

export interface LinkSummary {
  right: number;
  answered: number;
  /** Percent of college graduates' answers that were right, on the same questions. */
  degree: number;
  /** How many of these a reader at the graduates' average would usually get (middle 80%). */
  typical: [number, number];
  total: number;
}

export function summarizeLinks(done: LinkAnswer[]): LinkSummary {
  const by = new Map(done.map((a) => [a.item, a]));
  const met = LINK_ITEMS.filter((i) => by.has(i.id));
  const rates = met.map((i) => i.degreeRight / i.degreeAsked);
  return {
    right: met.filter((i) => by.get(i.id)!.correct).length,
    answered: met.length,
    degree: met.length ? Math.round((rates.reduce((a, b) => a + b, 0) / met.length) * 100) : 0,
    typical: middle80(rates),
    total: LINK_ITEMS.length,
  };
}

export const getLinkSummary = async (uid: string) => summarizeLinks(await answers(uid));
