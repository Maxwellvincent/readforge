// Word Bank storage: users/{uid}/words/{id}, written only through the Admin SDK.
import { adminDb } from "@/lib/firebase/admin";
import { encodeDocId } from "@/lib/db/ids";
import type { WordInfo } from "./ai";
import { cleanCategory } from "./shared";
import { newProgress, review, type Grade, type WordProgress } from "./schedule";

export interface WordEntry extends WordInfo, WordProgress {
  id: string;
  myMeaning: string;
  context: string;
  source: string;
  createdAt: string;
}

function words(uid: string) {
  return adminDb().collection("users").doc(uid).collection("words");
}

export function wordId(word: string) {
  return encodeDocId(word.trim().toLowerCase());
}

export async function listWords(uid: string): Promise<WordEntry[]> {
  const snap = await words(uid).orderBy("createdAt", "desc").limit(1000).get();
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WordEntry, "id">) }));
}

export async function getWord(uid: string, id: string): Promise<WordEntry | null> {
  const d = await words(uid).doc(id).get();
  return d.exists ? ({ id: d.id, ...(d.data() as Omit<WordEntry, "id">) } as WordEntry) : null;
}

export async function saveWord(
  uid: string,
  entry: WordInfo & { myMeaning: string; context?: string; source?: string }
): Promise<WordEntry> {
  const id = wordId(entry.word);
  const existing = await getWord(uid, id);
  const now = new Date().toISOString();
  const data: Omit<WordEntry, "id"> = {
    word: entry.word.trim(),
    partOfSpeech: entry.partOfSpeech ?? "",
    definition: entry.definition ?? "",
    roots: entry.roots ?? [],
    etymology: entry.etymology ?? "",
    example: entry.example ?? "",
    clozes: entry.clozes ?? [],
    ...(entry.category || existing?.category
      ? cleanCategory(entry.category ?? existing?.category, entry.topic ?? existing?.topic)
      : {}),
    myMeaning: entry.myMeaning.trim().slice(0, 500),
    context: (entry.context ?? existing?.context ?? "").slice(0, 600),
    source: (entry.source ?? existing?.source ?? "").slice(0, 200),
    createdAt: existing?.createdAt ?? now,
    ...(existing ? pickProgress(existing) : await newProgress()),
  };
  await words(uid).doc(id).set(data);
  return { id, ...data };
}

export function pickProgress(w: WordProgress): WordProgress {
  return {
    fsrs: w.fsrs,
    dueAt: w.dueAt,
    reviews: w.reviews,
    lapses: w.lapses,
    stability: w.stability,
    mastered: w.mastered,
    masteredAt: w.masteredAt,
  };
}

export async function recordReview(uid: string, id: string, grade: Grade): Promise<WordEntry | null> {
  const w = await getWord(uid, id);
  if (!w) return null;
  const next = await review(pickProgress(w), grade);
  await words(uid).doc(id).update({ ...next });
  return { ...w, ...next };
}

export async function updateMeaning(uid: string, id: string, myMeaning: string) {
  await words(uid).doc(id).update({ myMeaning: myMeaning.trim().slice(0, 500) });
}

/** Bring a mastered word back into rotation (e.g. it slipped). */
export async function relearn(uid: string, id: string) {
  await words(uid).doc(id).update({ ...(await newProgress()) });
}

export async function deleteWord(uid: string, id: string) {
  await words(uid).doc(id).delete();
}

export async function setCategories(uid: string, cats: Record<string, { category: string; topic: string }>) {
  const batch = adminDb().batch();
  for (const [id, c] of Object.entries(cats)) batch.update(words(uid).doc(id), cleanCategory(c.category, c.topic));
  await batch.commit();
}

// "Saved for later": words you highlighted while reading, not yet defined or scheduled.
export interface InboxEntry {
  id: string;
  word: string;
  context: string;
  source: string;
  createdAt: string;
}

function inbox(uid: string) {
  return adminDb().collection("users").doc(uid).collection("wordInbox");
}

export async function listInbox(uid: string): Promise<InboxEntry[]> {
  const snap = await inbox(uid).orderBy("createdAt", "desc").limit(500).get();
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InboxEntry, "id">) }));
}

export async function addToInbox(uid: string, entry: { word: string; context?: string; source?: string }) {
  const word = entry.word.trim().slice(0, 60);
  const id = wordId(word);
  const ref = inbox(uid).doc(id);
  const existing = await ref.get();
  const data = {
    word,
    context: String(entry.context ?? "").slice(0, 600),
    source: String(entry.source ?? "").slice(0, 200),
    createdAt: existing.exists ? (existing.data()!.createdAt as string) : new Date().toISOString(),
  };
  await ref.set(data);
  return { id, ...data };
}

export async function removeFromInbox(uid: string, idOrWord: string) {
  await inbox(uid).doc(idOrWord).delete();
}
