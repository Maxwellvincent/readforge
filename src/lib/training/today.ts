// What the dashboard's "Today's training" plan needs: what's due, and when you last did each kind of work.
// Timestamps only; the browser decides what counts as "today" in your time zone.
import { Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { listBooks } from "@/lib/books/store";
import { listRoots } from "@/lib/vocab/roots";
import { isExtraRoot } from "@/lib/vocab/shared";
import { listWords } from "@/lib/vocab/store";
import { listDueRecall } from "./store";
import { listLectures } from "./lectures";

export interface TodayData {
  due: { recall: number; words: number; roots: number };
  /** The lecture you were last working on and haven't finished, to continue it in one click. */
  openLecture: { id: string; title: string; done: number; total: number } | null;
  /** ISO times of recent activity (last 8 days), by kind. */
  activity: {
    lecture: string[];
    vignette: string[];
    scouter: string[];
    reading: string[];
    speed: string[];
  };
}

function iso(v: unknown): string | null {
  if (v instanceof Timestamp) return v.toDate().toISOString();
  if (typeof v === "string") return v;
  return null;
}

export async function todayData(uid: string): Promise<TodayData> {
  const user = adminDb().collection("users").doc(uid);
  const since = Timestamp.fromMillis(Date.now() - 8 * 86_400_000);
  const now = Date.now();
  const safe = <T,>(p: Promise<T>, fallback: T) => p.catch(() => fallback);

  const [recall, words, roots, sessions, log, wpm, books, lectures] = await Promise.all([
    safe(listDueRecall(uid, 100), []),
    safe(listWords(uid), []),
    safe(listRoots(uid), []),
    safe(user.collection("trainingSessions").where("startedAt", ">=", since).get(), null),
    safe(user.collection("readingLog").where("at", ">=", since).get(), null),
    safe(user.collection("wpmTests").where("testedAt", ">=", since).get(), null),
    safe(listBooks(uid), []),
    safe(listLectures(uid), []),
  ]);
  const open = lectures.find((l) => l.done.length < l.sectionCount);

  const activity: TodayData["activity"] = { lecture: [], vignette: [], scouter: [], reading: [], speed: [] };
  sessions?.docs.forEach((d) => {
    const at = iso(d.get("startedAt"));
    const mode = d.get("mode");
    if (!at) return;
    if (mode === "lecture") activity.lecture.push(at);
    else if (mode === "vignette") activity.vignette.push(at);
    else if (mode === "diagnostic" || mode === "fresh" || mode === "interests") activity.scouter.push(at);
  });
  log?.docs.forEach((d) => {
    const at = iso(d.get("at"));
    if (!at) return;
    if (d.get("kind") === "rsvp") activity.speed.push(at);
    else activity.reading.push(at);
  });
  wpm?.docs.forEach((d) => {
    const at = iso(d.get("testedAt"));
    if (at) activity.speed.push(at);
  });
  books.forEach((b) => b.lastReadAt && now - new Date(b.lastReadAt).getTime() < 8 * 86_400_000 && activity.reading.push(b.lastReadAt));

  const isDue = (x: { mastered?: boolean; dueAt?: string }) => !x.mastered && !!x.dueAt && new Date(x.dueAt).getTime() <= now;
  return {
    due: {
      recall: recall.length,
      words: words.filter(isDue).length,
      roots: roots.filter((r) => isDue(r) && !isExtraRoot(r, now)).length,
    },
    activity,
    openLecture: open ? { id: open.id, title: open.title, done: open.done.length, total: open.sectionCount } : null,
  };
}
