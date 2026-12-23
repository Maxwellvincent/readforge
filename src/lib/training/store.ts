// Server-only Firestore access for comprehension training.
//
// Layout (all under the owner, written only through the Admin SDK):
//   users/{uid}/trainingSessions/{id}
//   users/{uid}/skillAttempts/{id}   ← every Power Level number comes from here
//   users/{uid}/recallItems/{id}
//
// Rows are returned in the snake_case shape the training UI already uses.
import { Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { readSpot, type VignetteSpot } from "./guided";
import { nextCheck, toStage, type RecallStage } from "./recallSchedule";
import { ruleFor } from "./recap";
import type { AttemptRow } from "./stats";

function userRef(uid: string) {
  return adminDb().collection("users").doc(uid);
}

function iso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return value;
  return null;
}

function toAttempt(d: FirebaseFirestore.DocumentData): AttemptRow {
  return {
    skill: d.skill,
    mode: d.mode,
    domain: d.domain ?? "nonmedical",
    score: d.score ?? 0,
    hints_used: d.hintsUsed ?? 0,
    confidence: d.confidence ?? null,
    rereads: d.rereads ?? null,
    seconds: d.seconds ?? null,
    words: d.words ?? null,
    error_tags: d.errorTags ?? [],
    rule: d.rule ?? 1,
    created_at: iso(d.createdAt) ?? new Date(0).toISOString(),
  };
}

/** Scored attempts, oldest first. `limit` keeps the most recent N. */
export async function listAttempts(uid: string, limit: number): Promise<AttemptRow[]> {
  const snap = await userRef(uid)
    .collection("skillAttempts")
    .orderBy("createdAt", "desc")
    .limit(limit)
    .get();
  return snap.docs.map((d) => toAttempt(d.data())).reverse();
}

export async function firstSessionStart(uid: string): Promise<string | null> {
  const snap = await userRef(uid)
    .collection("trainingSessions")
    .orderBy("startedAt", "asc")
    .limit(1)
    .get();
  return snap.empty ? null : iso(snap.docs[0].data().startedAt);
}

export interface RecallSummary {
  id: string;
  title: string;
  prompt: string;
  domain: string;
  due_at: string;
  /** When the material was first learned, not when this check was queued. */
  created_at: string;
  stage: RecallStage;
}

/**
 * Open recall items whose due time has passed, soonest first.
 * The "not completed" filter runs in memory so no composite index is needed;
 * a user only ever has a handful of due items.
 */
export async function listDueRecall(uid: string, limit = 20): Promise<RecallSummary[]> {
  const snap = await userRef(uid)
    .collection("recallItems")
    .where("dueAt", "<=", Timestamp.now())
    .orderBy("dueAt", "asc")
    .limit(500)
    .get();
  return snap.docs
    .filter((d) => !d.data().completedAt)
    .slice(0, limit)
    .map((d) => {
      const x = d.data();
      return {
        id: d.id,
        title: x.title,
        prompt: x.prompt,
        domain: x.domain ?? "nonmedical",
        due_at: iso(x.dueAt) ?? "",
        created_at: iso(x.learnedAt ?? x.createdAt) ?? "",
        stage: toStage(x.stage),
      };
    });
}

export async function getRecallItem(uid: string, id: string) {
  if (typeof id !== "string" || !id || id.includes("/")) return null;
  const snap = await userRef(uid).collection("recallItems").doc(id).get();
  if (!snap.exists) return null;
  const x = snap.data() ?? {};
  return {
    id: snap.id,
    sourceText: x.sourceText as string,
    ideaUnits: x.ideaUnits as unknown,
  };
}

export interface AttemptIn {
  skill: string;
  score: number;
  hints_used?: number;
  confidence?: number | null;
  rereads?: number | null;
  seconds?: number | null;
  words?: number | null;
  error_tags?: string[];
}

function attemptDoc(
  a: AttemptIn,
  ctx: { mode: string; domain: string; sessionId: string | null }
) {
  return {
    sessionId: ctx.sessionId,
    mode: ctx.mode,
    domain: ctx.domain,
    skill: a.skill,
    score: Math.max(0, Math.min(100, Math.round(Number(a.score) || 0))),
    hintsUsed: a.hints_used ?? 0,
    confidence: a.confidence ?? null,
    rereads: a.rereads ?? null,
    seconds: a.seconds ?? null,
    words: a.words ?? null,
    errorTags: a.error_tags ?? [],
    rule: ruleFor(a.skill),
    createdAt: Timestamp.now(),
  };
}

/**
 * Mark a recall item done, record its attempt and, for lecture sections,
 * queue the next check (a week, then a month). Runs in a transaction so a
 * double submit can't score twice or queue two follow-ups.
 */
export async function completeRecall(
  uid: string,
  id: string,
  score: number,
  seconds: number | null,
  errorTags: string[]
): Promise<{ stage: RecallStage; due_at: string } | null> {
  const ref = userRef(uid);
  const items = ref.collection("recallItems");
  return adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(items.doc(id));
    const x = snap.data();
    if (!x || x.completedAt) return null;
    const session = x.sessionId
      ? await tx.get(ref.collection("trainingSessions").doc(x.sessionId))
      : null;

    const now = Timestamp.now();
    const stage = toStage(x.stage);
    tx.update(snap.ref, { completedAt: now, score });
    tx.set(
      ref.collection("skillAttempts").doc(),
      attemptDoc(
        // Later checks are a separate skill so next-day retention stays comparable.
        { skill: stage === 1 ? "delayed_recall" : "long_recall", score, hints_used: 0, seconds, error_tags: errorTags },
        { mode: "recall", domain: x.domain ?? "nonmedical", sessionId: x.sessionId ?? null }
      )
    );

    const next = session?.data()?.mode === "lecture" ? nextCheck(stage, now.toDate()) : null;
    if (!next) return null;
    tx.set(items.doc(), {
      sessionId: x.sessionId,
      domain: x.domain ?? "nonmedical",
      title: x.title,
      prompt: x.prompt,
      sourceText: x.sourceText,
      ideaUnits: x.ideaUnits,
      stage: next.stage,
      learnedAt: x.learnedAt ?? x.createdAt,
      dueAt: Timestamp.fromDate(next.dueAt),
      completedAt: null,
      score: null,
      createdAt: now,
    });
    return { stage: next.stage, due_at: next.dueAt.toISOString() };
  });
}

export interface RecallIn {
  title: string;
  prompt: string;
  source_text: string;
  idea_units: unknown;
  due_in_hours?: number;
}

/** Save a finished session with its attempts and its first memory checks. */
export async function saveSession(
  uid: string,
  body: {
    mode: string;
    domain: string;
    title?: string;
    data?: unknown;
    attempts?: AttemptIn[];
    recallItems?: RecallIn[];
  }
): Promise<string> {
  const ref = userRef(uid);
  const batch = adminDb().batch();
  const now = Timestamp.now();
  const sessionRef = ref.collection("trainingSessions").doc();

  batch.set(sessionRef, {
    mode: body.mode,
    domain: body.domain,
    title: body.title ?? null,
    // Firestore rejects `undefined` and deeply nested arrays; store as JSON.
    data: body.data === undefined ? null : JSON.stringify(body.data),
    startedAt: now,
    completedAt: now,
  });

  for (const a of body.attempts ?? []) {
    batch.set(
      ref.collection("skillAttempts").doc(),
      attemptDoc(a, { mode: body.mode, domain: body.domain, sessionId: sessionRef.id })
    );
  }

  for (const r of body.recallItems ?? []) {
    batch.set(ref.collection("recallItems").doc(), {
      sessionId: sessionRef.id,
      domain: body.domain,
      title: r.title,
      prompt: r.prompt,
      sourceText: r.source_text,
      ideaUnits: r.idea_units,
      dueAt: Timestamp.fromMillis(Date.now() + (r.due_in_hours ?? 24) * 3600_000),
      completedAt: null,
      score: null,
      createdAt: now,
    });
  }

  await batch.commit();
  return sessionRef.id;
}

// ── Vignette training: how much help you're on (users/{uid}/trainingMeta/vignette) ──
export async function getVignetteSpot(uid: string): Promise<VignetteSpot | null> {
  return readSpot((await userRef(uid).collection("trainingMeta").doc("vignette").get()).data());
}

export async function setVignetteSpot(uid: string, spot: VignetteSpot): Promise<void> {
  await userRef(uid).collection("trainingMeta").doc("vignette").set(spot);
}

// ── Reading interests (users/{uid}.readingInterests) ──
// Kept off the profile doc: Firestore rules only allow a fixed set of
// profile fields, so an extra field there would block the app's own profile saves.
function interestsRef(uid: string) {
  return userRef(uid).collection("trainingMeta").doc("interests");
}

async function topicList(uid: string, field: "interests" | "readingTopics"): Promise<string[]> {
  const v = (await interestsRef(uid).get()).data()?.[field];
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

async function setTopicList(uid: string, field: "interests" | "readingTopics", list: string[]): Promise<string[]> {
  const clean = [...new Set(list.map((i) => i.trim()).filter(Boolean))].slice(0, 12).map((i) => i.slice(0, 80));
  await interestsRef(uid).set({ [field]: clean, updatedAt: new Date().toISOString() }, { merge: true });
  return clean;
}

export const getInterests = (uid: string) => topicList(uid, "interests");
export const setInterests = (uid: string, interests: string[]) => setTopicList(uid, "interests", interests);

// Topics added in the Speed Reading Trainer (a favorite manga, a disease). Kept
// apart from interests, which also drive research searches: "One Piece" there
// would bring back papers on one-piece implants.
export const getReadingTopics = (uid: string) => topicList(uid, "readingTopics");
export const setReadingTopics = (uid: string, topics: string[]) => setTopicList(uid, "readingTopics", topics);
