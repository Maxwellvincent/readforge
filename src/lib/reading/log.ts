import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import type { LevelSkillId } from "@/lib/levels/skills";

export type ReadingKind = "open" | "quiz" | "rsvp";

export interface ReadingEntry {
  id: string;
  kind: ReadingKind;
  title: string | null;
  url: string | null;
  articleId: string | null;
  words: number | null;
  wpm: number | null;
  rampTo: number | null;
  correct: number | null;
  total: number | null;
  score: number | null;
  at: string;
}

/** Article quiz question types → Level Up skills. */
export const QUESTION_SKILL: Record<string, LevelSkillId> = {
  "main-idea": "main_idea",
  "key-idea": "main_idea",
  detail: "details",
  inference: "inference",
  analogy: "inference",
  support: "argument",
  weaken: "argument",
  purpose: "purpose_tone",
};

const col = (uid: string) => adminDb().collection("users").doc(uid).collection("readingLog");

const str = (v: unknown, max = 300) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);

export async function logReading(uid: string, body: Record<string, unknown>): Promise<string> {
  const kind: ReadingKind = body.kind === "quiz" || body.kind === "rsvp" ? body.kind : "open";
  const ref = await col(uid).add({
    kind,
    title: str(body.title),
    url: str(body.url, 1000),
    articleId: str(body.articleId, 200),
    words: num(body.words),
    wpm: num(body.wpm),
    rampTo: num(body.rampTo),
    correct: num(body.correct),
    total: num(body.total),
    score: num(body.score),
    at: FieldValue.serverTimestamp(),
  });
  return ref.id;
}

/** Fill in a quiz score on an earlier entry (RSVP saves before the quiz). */
export async function setEntryScore(uid: string, id: string, score: number, correct: number, total: number): Promise<{ words: number | null }> {
  const ref = col(uid).doc(id);
  await ref.set({ score: Math.round(score), correct, total }, { merge: true });
  return { words: num((await ref.get()).get("words")) };
}

export async function recentReading(uid: string, limit = 15): Promise<ReadingEntry[]> {
  const snap = await col(uid).orderBy("at", "desc").limit(limit).get();
  return snap.docs.map((d) => {
    const x = d.data();
    const at = x.at instanceof Timestamp ? x.at.toDate().toISOString() : new Date().toISOString();
    return {
      id: d.id,
      kind: x.kind ?? "open",
      title: x.title ?? null,
      url: x.url ?? null,
      articleId: x.articleId ?? null,
      words: x.words ?? null,
      wpm: x.wpm ?? null,
      rampTo: x.rampTo ?? null,
      correct: x.correct ?? null,
      total: x.total ?? null,
      score: x.score ?? null,
      at,
    };
  });
}
