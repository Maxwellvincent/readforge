// "Haven't learned this yet": questions skipped because the content hasn't been
// taught yet. They don't touch your score; the topic is kept for later.
// Stored at users/{uid}/toLearn/{id}.
import { adminDb } from "@/lib/firebase/admin";
import { askJSON } from "@/lib/training/ai";
import { SKILL_BY_ID, type LevelSkillId } from "./skills";

export interface ToLearn {
  id: string;
  topic: string;
  skill: LevelSkillId;
  question: string;
  passage: string;
  createdAt: string;
}

function col(uid: string) {
  return adminDb().collection("users").doc(uid).collection("toLearn");
}

/** A short name for what the question needs you to know, e.g. "Ascending cholangitis". */
async function nameTopic(question: string, passage: string, answer: string): Promise<string> {
  try {
    const r = await askJSON<{ topic?: string }>(
      `A medical student skipped this question because they haven't been taught the content yet. Name the topic they need to learn, in 2-6 words (a disease, concept, mechanism or rule; not the question type).
${passage ? `Passage: ${passage.slice(0, 1500)}\n` : ""}Question: ${question}
Correct answer: ${answer}
Return JSON: {"topic": "..."}`,
      200
    );
    const t = String(r?.topic ?? "").trim();
    if (t) return t.slice(0, 80);
  } catch {
    // fall through
  }
  return question.replace(/\s+/g, " ").slice(0, 80);
}

export async function addToLearn(uid: string, item: { skill: LevelSkillId; question: string; passage?: string; answer?: string }) {
  const question = String(item.question).slice(0, 600);
  const passage = String(item.passage ?? "").slice(0, 3000);
  const topic = await nameTopic(question, passage, String(item.answer ?? ""));
  const data = { topic, skill: item.skill, question, passage, createdAt: new Date().toISOString() };
  const ref = await col(uid).add(data);
  return { id: ref.id, ...data } satisfies ToLearn;
}

export async function listToLearn(uid: string): Promise<ToLearn[]> {
  const snap = await col(uid).orderBy("createdAt", "desc").limit(200).get();
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ToLearn, "id">) })).filter((t) => SKILL_BY_ID[t.skill]);
}

export async function removeToLearn(uid: string, id: string) {
  await col(uid).doc(id).delete();
}
