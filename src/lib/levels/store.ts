// Level Up storage: users/{uid}/levels/{skillId} and users/{uid}/levelHistory/{YYYY-MM-DD}.
import { adminDb } from "@/lib/firebase/admin";
import { LEVEL_SKILLS, MASTERED, nextScore, placementScore, rescore, SCORE_RULE, type LevelSkillId } from "./skills";

export interface SkillState {
  skill: LevelSkillId;
  score: number;
  answered: number;
  correct: number;
  streak: number;
  best: number;
  placed: boolean;
  masteredAt: string | null;
  updatedAt: string;
  practicedAt?: string; // last answered or placed in Level Up itself; updatedAt also moves with drills and vignettes
  recent: string[]; // recent question stems, to avoid repeats
  rule?: number; // score rule this score was earned under; missing = the first one
  prior?: { score: number; best: number; masteredAt: string | null }; // before a re-score
}

function col(uid: string) {
  return adminDb().collection("users").doc(uid).collection("levels");
}

function blank(skill: LevelSkillId): SkillState {
  return { skill, score: 0, answered: 0, correct: 0, streak: 0, best: 0, placed: false, masteredAt: null, updatedAt: new Date().toISOString(), recent: [], rule: SCORE_RULE };
}

/**
 * Scores from an older rule are worked out again once, on first read. The old
 * numbers stay on the row as `prior`, and answer counts are untouched.
 */
async function upgrade(uid: string) {
  await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(col(uid));
    for (const d of snap.docs) {
      const s = { ...blank(d.id as LevelSkillId), rule: undefined, ...(d.data() as Partial<SkillState>) } as SkillState;
      if (s.rule === SCORE_RULE) continue;
      const score = rescore(s);
      tx.set(
        d.ref,
        {
          score,
          best: score,
          masteredAt: score >= MASTERED ? s.masteredAt : null,
          rule: SCORE_RULE,
          prior: { score: s.score, best: s.best, masteredAt: s.masteredAt },
        },
        { merge: true }
      );
    }
  });
  await snapshot(uid);
}

export async function getStates(uid: string): Promise<Record<string, SkillState>> {
  let snap = await col(uid).get();
  if (snap.docs.some((d) => d.data().rule !== SCORE_RULE)) {
    await upgrade(uid);
    snap = await col(uid).get();
  }
  const out: Record<string, SkillState> = {};
  for (const s of LEVEL_SKILLS) out[s.id] = blank(s.id);
  snap.docs.forEach((d) => (out[d.id] = { ...blank(d.id as LevelSkillId), ...(d.data() as SkillState) }));
  return out;
}

export async function getState(uid: string, skill: LevelSkillId): Promise<SkillState> {
  let d = await col(uid).doc(skill).get();
  if (d.exists && d.data()?.rule !== SCORE_RULE) {
    await upgrade(uid);
    d = await col(uid).doc(skill).get();
  }
  return d.exists ? { ...blank(skill), ...(d.data() as SkillState) } : blank(skill);
}

async function applyAnswer(uid: string, skill: LevelSkillId, correct: boolean, stem: string, practice = false): Promise<SkillState> {
  const s = await getState(uid, skill);
  const score = nextScore(s.score, correct);
  const now = new Date().toISOString();
  const next: SkillState = {
    ...s,
    score,
    answered: s.answered + 1,
    correct: s.correct + (correct ? 1 : 0),
    streak: correct ? s.streak + 1 : 0,
    best: Math.max(s.best, score),
    masteredAt: s.masteredAt ?? (score >= MASTERED ? now : null),
    updatedAt: now,
    ...(practice ? { practicedAt: now } : {}),
    recent: [...s.recent, stem.slice(0, 120)].slice(-25),
  };
  await col(uid).doc(skill).set(next);
  return next;
}

/** `practice`: answered in Level Up itself, which is what ticks it off today's list. */
export async function recordAnswer(uid: string, skill: LevelSkillId, correct: boolean, stem: string, practice = false): Promise<SkillState> {
  const next = await applyAnswer(uid, skill, correct, stem, practice);
  await snapshot(uid);
  return next;
}

/** Answers from real reading (article quizzes), applied in order with one snapshot. */
export async function recordAnswers(uid: string, items: { skill: LevelSkillId; correct: boolean; stem: string }[]) {
  for (const it of items) await applyAnswer(uid, it.skill, it.correct, it.stem);
  if (items.length) await snapshot(uid);
}

export async function recordPlacement(uid: string, results: { skill: LevelSkillId; easy: boolean; hard: boolean }[]) {
  const now = new Date().toISOString();
  const batch = adminDb().batch();
  for (const r of results) {
    const s = await getState(uid, r.skill);
    const score = placementScore(r.easy, r.hard);
    batch.set(col(uid).doc(r.skill), { ...s, score: Math.max(s.score, score), best: Math.max(s.best, score), placed: true, updatedAt: now, practicedAt: now });
  }
  await batch.commit();
  await snapshot(uid);
}

/** One row per day with every skill's score, for the growth chart. */
async function snapshot(uid: string) {
  const states = await getStates(uid);
  const started = Object.values(states).filter((s) => s.placed || s.answered > 0);
  const overall = started.length ? Math.round(started.reduce((a, s) => a + s.score, 0) / started.length) : 0;
  const day = new Date().toISOString().slice(0, 10);
  await adminDb()
    .collection("users")
    .doc(uid)
    .collection("levelHistory")
    .doc(day)
    .set({
      day,
      overall,
      rule: SCORE_RULE,
      scores: Object.fromEntries(started.map((s) => [s.skill, s.score])),
      // Running answer totals, so a weekly report can tell "practised but stuck" from "not practised".
      answered: Object.fromEntries(started.map((s) => [s.skill, s.answered])),
      correct: Object.fromEntries(started.map((s) => [s.skill, s.correct])),
    });
}

export interface HistoryDay {
  day: string;
  overall: number;
  rule?: number; // days from different rules can't be compared
  scores: Record<string, number>;
  answered?: Record<string, number>;
  correct?: Record<string, number>;
}

export async function getHistory(uid: string, days = 120) {
  const snap = await adminDb().collection("users").doc(uid).collection("levelHistory").orderBy("day", "desc").limit(days).get();
  return snap.docs.map((d) => d.data() as HistoryDay).reverse();
}
