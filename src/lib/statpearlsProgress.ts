// What you've read in each StatPearls review: users/{uid}/reviewProgress/{id}.
// Written only by /api/statpearls/progress, so it reflects real reading.
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { DEFAULT_STAGE, isStage, type Stage } from "@/lib/reviewFocus";
import type { Article } from "@/types";

export interface GuidePoint {
  topic: string;
  /** What to be able to answer after reading. */
  lookFor: string;
  section: string;
}

export interface ReviewProgress {
  read: string[];
  quiz: Record<string, { correct: number; total: number }>;
}

export interface ReviewSummary {
  article: Article;
  read: number;
  total: number;
}

const user = (uid: string) => adminDb().collection("users").doc(uid);
const col = (uid: string) => user(uid).collection("reviewProgress");
const stageDoc = (uid: string) => user(uid).collection("trainingMeta").doc("stage");

export async function getStage(uid: string): Promise<Stage> {
  const s = (await stageDoc(uid).get()).get("stage");
  return isStage(s) ? s : DEFAULT_STAGE;
}

export async function setStage(uid: string, stage: Stage): Promise<void> {
  await stageDoc(uid).set({ stage });
}

/** Note that a review was opened, and return what's been read in it so far. */
export async function openReview(uid: string, article: Article): Promise<ReviewProgress> {
  const ref = col(uid).doc(article.id);
  const titles = (article.sections ?? []).map((s) => s.title);
  const { sections: _sections, ...card } = article;
  void _sections;
  await ref.set({ card: { ...card, content: "" }, total: titles.length, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  const d = (await ref.get()).data() ?? {};
  // A monthly refresh can rename sections; count only the ones that still exist.
  return { read: titles.filter((t) => d.read?.[t]), quiz: d.quiz ?? {} };
}

export async function markSection(uid: string, id: string, section: string, read: boolean): Promise<void> {
  // set+merge treats titles like "Treatment / Management" as plain keys, not paths.
  await col(uid)
    .doc(id)
    .set({ read: { [section]: read ? Date.now() : FieldValue.delete() }, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
}

/** Latest quiz result for each section. */
export async function saveQuiz(uid: string, id: string, quiz: ReviewProgress["quiz"]): Promise<void> {
  await col(uid).doc(id).set({ quiz, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
}

export async function recentReviews(uid: string, max = 24): Promise<ReviewSummary[]> {
  const snap = await col(uid).orderBy("updatedAt", "desc").limit(max).get();
  return snap.docs
    .map((d) => d.data())
    .filter((d) => d.card && d.updatedAt instanceof Timestamp)
    .map((d) => ({ article: d.card as Article, read: Math.min(Object.keys(d.read ?? {}).length, d.total), total: d.total as number }));
}

export async function savedGuide(uid: string, id: string, stage: Stage): Promise<GuidePoint[] | null> {
  return (await col(uid).doc(id).get()).data()?.guide?.[stage] ?? null;
}

export async function saveGuide(uid: string, id: string, stage: Stage, points: GuidePoint[]): Promise<void> {
  await col(uid).doc(id).set({ guide: { [stage]: points } }, { merge: true });
}
