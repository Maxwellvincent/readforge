// My Books: users/{uid}/books/{bookId} (+ /chapters/{n}), written only through the Admin SDK.
import { adminDb } from "@/lib/firebase/admin";
import { words, type ChapterInput } from "./chapters";

export interface BookMeta {
  id: string;
  title: string;
  author: string;
  format: "epub" | "pdf" | "text";
  chapters: { title: string; words: number }[];
  wordCount: number;
  position: { chapter: number; paragraph: number };
  complete: boolean; // all chapters uploaded
  createdAt: string;
  lastReadAt: string | null;
}

function books(uid: string) {
  return adminDb().collection("users").doc(uid).collection("books");
}

export async function createBook(uid: string, b: { title: string; author?: string; format: BookMeta["format"]; chapterCount: number }) {
  const ref = books(uid).doc();
  const meta: Omit<BookMeta, "id"> = {
    title: b.title.slice(0, 200),
    author: (b.author ?? "").slice(0, 200),
    format: b.format,
    chapters: Array.from({ length: b.chapterCount }, () => ({ title: "", words: 0 })),
    wordCount: 0,
    position: { chapter: 0, paragraph: 0 },
    complete: false,
    createdAt: new Date().toISOString(),
    lastReadAt: null,
  };
  await ref.set(meta);
  return { id: ref.id, ...meta };
}

/** Store chapters starting at index `start` (books upload in batches to stay under request limits). */
export async function addChapters(uid: string, bookId: string, start: number, chapters: ChapterInput[]) {
  const ref = books(uid).doc(bookId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("Book not found");
  const meta = snap.data() as Omit<BookMeta, "id">;
  const batch = adminDb().batch();
  const toc = [...meta.chapters];
  chapters.forEach((c, i) => {
    const n = start + i;
    const w = words(c.text);
    batch.set(ref.collection("chapters").doc(String(n)), { index: n, title: c.title, text: c.text, words: w });
    toc[n] = { title: c.title, words: w };
  });
  const complete = toc.every((c) => c.words > 0);
  batch.update(ref, { chapters: toc, wordCount: toc.reduce((s, c) => s + c.words, 0), complete });
  await batch.commit();
  return { complete };
}

export async function listBooks(uid: string): Promise<BookMeta[]> {
  const snap = await books(uid).orderBy("createdAt", "desc").limit(200).get();
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BookMeta, "id">) }));
}

export async function getBook(uid: string, id: string): Promise<BookMeta | null> {
  const d = await books(uid).doc(id).get();
  return d.exists ? ({ id: d.id, ...(d.data() as Omit<BookMeta, "id">) } as BookMeta) : null;
}

export async function getChapter(uid: string, id: string, n: number) {
  const d = await books(uid).doc(id).collection("chapters").doc(String(n)).get();
  return d.exists ? (d.data() as { index: number; title: string; text: string; words: number }) : null;
}

export async function savePosition(uid: string, id: string, chapter: number, paragraph: number) {
  await books(uid).doc(id).update({ position: { chapter, paragraph }, lastReadAt: new Date().toISOString() });
}

export async function deleteBook(uid: string, id: string) {
  const ref = books(uid).doc(id);
  const chapters = await ref.collection("chapters").get();
  for (let i = 0; i < chapters.docs.length; i += 400) {
    const batch = adminDb().batch();
    chapters.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  await ref.delete();
}

