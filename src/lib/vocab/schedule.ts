// Spaced review for the Word Bank, scheduled by FSRS (the algorithm Anki uses).
//
// Each quiz is graded Again / Hard / Good / Easy like an Anki card. FSRS tracks
// the word's memory stability and difficulty and picks the next review date
// for 90% recall. Once stability passes MASTERED_STABILITY_DAYS the word is
// retired: you'd still remember it about 4 months out, so no more reviews.
import { DefaultScheduler, Rating } from "ts-fsrs";

import { MASTERED_STABILITY_DAYS, type Grade } from "./shared";
export * from "./shared";

/** FSRS card as stored (plain JSON). */
export type FsrsCard = Record<string, unknown> & { dueAt: string; stability: number; difficulty: number; reps: number; lapses: number };

export interface WordProgress {
  fsrs: FsrsCard;
  dueAt: string; // mirrors fsrs.dueAt for queries
  reviews: number;
  lapses: number;
  stability: number; // days
  mastered: boolean;
  masteredAt: string | null;
}

type Scheduler = Awaited<ReturnType<typeof DefaultScheduler>>;
let scheduler: Promise<Scheduler> | null = null;
function fsrs() {
  // Long-term only. This alone doesn't stop same-day reviews (see `nextDue`).
  scheduler ??= DefaultScheduler({ desiredRetention: 0.9, enableShortTerm: false, enableFuzz: true });
  return scheduler;
}

function toJSON(card: unknown): FsrsCard {
  return JSON.parse(JSON.stringify(card)) as FsrsCard;
}

function progressFrom(card: FsrsCard, now: Date): WordProgress {
  const mastered = card.stability >= MASTERED_STABILITY_DAYS;
  return {
    fsrs: card,
    dueAt: String(card.dueAt),
    reviews: card.reps ?? 0,
    lapses: card.lapses ?? 0,
    stability: Math.round((card.stability ?? 0) * 10) / 10,
    mastered,
    masteredAt: mastered ? now.toISOString() : null,
  };
}

export async function newProgress(now = new Date()): Promise<WordProgress> {
  const card = toJSON((await fsrs()).newCard({ now }));
  // A new word's first quiz is the next day (you just wrote its meaning).
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
  return { ...progressFrom({ ...card, dueAt: tomorrow }, now), mastered: false, masteredAt: null };
}

const DAY_MS = 86_400_000;

/**
 * A word comes back the next day at the earliest. FSRS works in fractions of a day, so without this
 * "Again" is due seconds later: the word stays in "Due now" and the day's reviews never finish.
 */
function nextDue(due: string | Date, now: Date): Date {
  return new Date(Math.max(new Date(due).getTime(), now.getTime() + DAY_MS));
}

function revive(card: FsrsCard) {
  // ts-fsrs accepts the JSON shape back; dates as ISO strings are parsed.
  return { ...card, dueAt: new Date(card.dueAt), lastReviewAt: card.lastReviewAt ? new Date(String(card.lastReviewAt)) : undefined };
}

export async function review(p: WordProgress, grade: Grade, now = new Date()): Promise<WordProgress> {
  const s = await fsrs();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const result = s.review({ card: revive(p.fsrs) as any, grade: grade as 1 | 2 | 3 | 4 as Exclude<Rating, 0>, now });
  const card = toJSON(result.card);
  return progressFrom({ ...card, dueAt: nextDue(card.dueAt, now).toISOString() }, now);
}

/** Days until the next review for each grade, like Anki's buttons. */
export async function previewIntervals(p: WordProgress, now = new Date()): Promise<Record<Grade, number>> {
  const s = await fsrs();
  const out = {} as Record<Grade, number>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const item of s.preview({ card: revive(p.fsrs) as any, now }) as Iterable<{ grade: number; card: { dueAt: Date | string } }>) {
    const due = nextDue(item.card.dueAt, now).getTime();
    out[item.grade as Grade] = (due - now.getTime()) / DAY_MS;
  }
  return out;
}

/** Suggested grade from a 0–100 quiz score; you can override it. */
export function gradeFromScore(score: number): Grade {
  if (score >= 90) return 4;
  if (score >= 70) return 3;
  if (score >= 50) return 2;
  return 1;
}

/** Lenient match for fill-in-the-blank: allows inflections (e.g. "obfuscated" for "obfuscate"). */
export function clozeMatches(word: string, answer: string): boolean {
  const w = word.trim().toLowerCase();
  const a = answer.trim().toLowerCase();
  if (!a) return false;
  if (a === w) return true;
  if (/^(s|es|d|ed|ing|ly|er)$/.test(a.slice(w.length)) && a.startsWith(w)) return true;
  const stem = w.replace(/(e|y|es|s|ed|ing)$/, "");
  return stem.length >= 4 && a.startsWith(stem) && Math.abs(a.length - w.length) <= 4;
}
