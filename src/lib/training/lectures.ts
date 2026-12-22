// Lectures you've uploaded to the Lecture Ladder, so you can pick up where you left off.
// users/{uid}/lectures/{id}, written only through the Admin SDK.
import { adminDb } from "@/lib/firebase/admin";
import type { LectureSection } from "./ai";
import type { Domain } from "./skills";

export interface LectureSummary {
  id: string;
  title: string;
  domain: Domain;
  sectionCount: number;
  /** Set for lectures split slide by slide (Dec 2026 on): sections keep slide titles and bullets and can show the slides. */
  slideCount?: number;
  done: number[];
  weak: number[];
  createdAt: string;
  updatedAt: string;
}
export interface Lecture extends LectureSummary {
  sections: LectureSection[];
}

function col(uid: string) {
  return adminDb().collection("users").doc(uid).collection("lectures");
}

// Firestore caps a document at 1 MiB; keep well under it.
const MAX_CHARS = 700_000;

const nums = (xs: unknown) => (Array.isArray(xs) ? xs.map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < 2000).slice(0, 200) : []);

function cleanSections(list: LectureSection[]) {
  return list.map((s) => {
    const out: LectureSection = { title: String(s.title).slice(0, 200), text: String(s.text) };
    if (Array.isArray(s.slides)) out.slides = nums(s.slides);
    if (Array.isArray(s.visual)) out.visual = nums(s.visual);
    if (Array.isArray(s.parts) && out.slides && s.parts.length === out.slides.length) out.parts = s.parts.map((x) => String(x).slice(0, 20000));
    return out;
  });
}

export async function createLecture(
  uid: string,
  l: { title: string; domain: Domain; sections: LectureSection[]; slideCount?: number }
): Promise<string | null> {
  const sections = cleanSections(l.sections);
  if (sections.reduce((n, s) => n + s.text.length, 0) > MAX_CHARS) return null;
  const now = new Date().toISOString();
  const ref = await col(uid).add({
    title: l.title.trim().slice(0, 200) || "Lecture",
    domain: l.domain,
    sections,
    sectionCount: sections.length,
    ...(l.slideCount ? { slideCount: Math.min(2000, Math.floor(l.slideCount)) } : {}),
    done: [],
    weak: [],
    createdAt: now,
    updatedAt: now,
  });
  return ref.id;
}

export async function listLectures(uid: string): Promise<LectureSummary[]> {
  const snap = await col(uid).orderBy("updatedAt", "desc").limit(200).select("title", "domain", "sectionCount", "slideCount", "done", "weak", "createdAt", "updatedAt").get();
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LectureSummary, "id">) }));
}

export async function getLecture(uid: string, id: string): Promise<Lecture | null> {
  const d = await col(uid).doc(id).get();
  return d.exists ? ({ id: d.id, ...(d.data() as Omit<Lecture, "id">) } as Lecture) : null;
}

export async function saveProgress(uid: string, id: string, done: number[], weak: number[]) {
  const clean = (xs: unknown) => (Array.isArray(xs) ? [...new Set(xs.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < 100))] : []);
  await col(uid).doc(id).update({ done: clean(done), weak: clean(weak), updatedAt: new Date().toISOString() });
}

export async function renameLecture(uid: string, id: string, title: string) {
  await col(uid).doc(id).update({ title: title.trim().slice(0, 200) || "Lecture" });
}

/** Redo an older lecture from its PDF: new sections, progress starts over (old section numbers no longer match). */
export async function replaceSections(uid: string, id: string, sections: LectureSection[], slideCount?: number): Promise<boolean> {
  const clean = cleanSections(sections);
  if (!clean.length || clean.reduce((n, s) => n + s.text.length, 0) > MAX_CHARS) return false;
  await col(uid)
    .doc(id)
    .update({
      sections: clean,
      sectionCount: clean.length,
      ...(slideCount ? { slideCount: Math.min(2000, Math.floor(slideCount)) } : {}),
      done: [],
      weak: [],
      updatedAt: new Date().toISOString(),
    });
  return true;
}

export async function deleteLecture(uid: string, id: string) {
  await col(uid).doc(id).delete();
}
