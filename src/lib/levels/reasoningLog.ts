// How reasoning practice is going beyond the score: accuracy by subject, and time per
// question. One small document at users/{uid}/trainingMeta/reasoning.
import { adminDb } from "@/lib/firebase/admin";
import { MAX_SECONDS, type TimedAnswer } from "./pace";
import { FIELDS, LEVEL_SKILLS, type Field, type LevelSkillId } from "./skills";

const KEEP = 20; // answers kept per skill, enough for the pace

export interface ReasoningLog {
  recent: Partial<Record<LevelSkillId, TimedAnswer[]>>;
  fields: Partial<Record<Field, { answered: number; correct: number }>>;
}

const ref = (uid: string) => adminDb().collection("users").doc(uid).collection("trainingMeta").doc("reasoning");

export async function getReasoningLog(uid: string): Promise<ReasoningLog> {
  const d = (await ref(uid).get()).data() as Partial<ReasoningLog> | undefined;
  return { recent: d?.recent ?? {}, fields: d?.fields ?? {} };
}

export async function logReasoning(uid: string, skill: LevelSkillId, correct: boolean, raw: { words?: unknown; seconds?: unknown; difficulty?: unknown; field?: unknown }) {
  if (!LEVEL_SKILLS.some((s) => s.id === skill)) return;
  const seconds = Number(raw.seconds);
  const answer: TimedAnswer = {
    ok: correct,
    words: Math.max(0, Math.min(3000, Math.round(Number(raw.words)) || 0)),
    seconds: seconds > 0 && seconds <= MAX_SECONDS ? Math.round(seconds) : null,
    difficulty: Math.max(1, Math.min(5, Math.round(Number(raw.difficulty)) || 1)),
  };
  const field = FIELDS.find((f) => f === raw.field);
  await adminDb().runTransaction(async (tx) => {
    const d = ((await tx.get(ref(uid))).data() ?? {}) as Partial<ReasoningLog>;
    const f = (field && d.fields?.[field]) || { answered: 0, correct: 0 };
    tx.set(ref(uid), {
      recent: { ...d.recent, [skill]: [...(d.recent?.[skill] ?? []), answer].slice(-KEEP) },
      fields: { ...d.fields, ...(field ? { [field]: { answered: f.answered + 1, correct: f.correct + (correct ? 1 : 0) } } : {}) },
    });
  });
}
