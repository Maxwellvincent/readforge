// Projects when Level Up scores should reach the next rank or grade level.
// Client-safe. Plays many simulated futures through the real score rule
// (nextScore), so shrinking gains and costlier misses near the top are included.
//
// What it is built from: answers given in the last WINDOW_DAYS. Placement sets a
// starting score but has no answers behind it, so it never counts as growth.
// What it assumes: accuracy stays where it is, minus a small dip each time the
// questions step up a level. Because ability is held still, the projected climb is
// the score catching up with how well you already read, and it levels off there.
// Staying above that level (settle, below) is what real improvement looks like;
// a single score can pop over it by luck.
import type { HistoryDay, SkillState } from "./store";
import { difficultyFor, GRADE_BANDS, LEVEL_SKILLS, nextScore, RANKS, type LevelSkillId } from "./skills";

export const WINDOW_DAYS = 28;
export const MIN_SKILL_ANSWERS = 10;
export const MIN_TOTAL_ANSWERS = 20;
export const MIN_PACE_DAYS = 7;
export const MIN_PRACTICE_DAYS = 3;
/** Overall points that count as a visible gain. */
export const VISIBLE_GAIN = 5;

const DAY = 86_400_000;
const HORIZON_DAYS = 365;
const CHART_DAYS = 84;
const MAX_QUESTIONS = 600;
const RUNS = 300;
const MAX_DIP = 0.08; // accuracy lost per question level climbed: 0 to this
const POOL_WEIGHT = 6; // how many answers' worth of "your overall accuracy" each skill starts with
const GUESS = 0.25; // four choices

export type Goal = "rank" | "grade";

export interface Target {
  name: string;
  min: number;
}

export interface Practice {
  bySkill: Partial<Record<LevelSkillId, { answered: number; correct: number }>>;
  answered: number;
  correct: number;
  /** Calendar days covered, including today. */
  days: number;
  practiceDays: number;
  /** Questions a day, or null until there's enough history to say. */
  pace: number | null;
}

/** first = 20% of simulated runs are there, last = 80% are. Null means not within the horizon. */
export interface Range {
  first: number | null;
  last: number | null;
}

export type SkillProjection = { skill: LevelSkillId; score: number; answered: number; accuracy: number | null } & (
  | { status: "top" }
  | { status: "need-data"; more: number; target: Target }
  | { status: "stalled"; target: Target; needAccuracy: number }
  | { status: "ok"; target: Target; questions: Range; days: Range | null }
);

export interface OverallProjection {
  now: number;
  target: Target | null;
  /** Days until the overall score first reaches the target. */
  days: Range;
  /** Days until 8 in 10 runs are at least VISIBLE_GAIN points up. */
  gainDays: number | null;
  /**
   * Where the score levels off if you read exactly as well as you do now. The climb
   * up to it is the score catching up with you; staying above it is real improvement.
   * days is null when it's still moving after a year.
   */
  settle: { score: number; days: number | null };
  path: { day: number; low: number; mid: number; high: number }[];
}

const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
const isStarted = (s: SkillState | undefined): s is SkillState => !!s && (s.placed || s.answered > 0);

export const startedSkills = (states: Record<string, SkillState>) => LEVEL_SKILLS.map((s) => states[s.id]).filter(isStarted);

export function nextTarget(score: number, goal: Goal): Target | null {
  if (goal === "rank") return RANKS.find((r) => r.min > score) ?? null;
  const g = GRADE_BANDS.find((b) => b.min > score);
  return g ? { name: g.label, min: g.min } : null;
}

/** What you actually answered in the last few weeks. `today` is YYYY-MM-DD in UTC, like the history rows. */
export function recentPractice(history: HistoryDay[], states: Record<string, SkillState>, today: string): Practice {
  const end = dayMs(today);
  const from = end - (WINDOW_DAYS - 1) * DAY;
  // Running totals just before the window. With none, every answer so far falls inside it.
  const base = history.filter((h) => dayMs(h.day) < from && h.answered).at(-1);
  const start = base || !history.length ? from : Math.max(from, dayMs(history[0].day));
  const days = Math.round((end - start) / DAY) + 1;

  const bySkill: Practice["bySkill"] = {};
  let answered = 0;
  let correct = 0;
  for (const s of startedSkills(states)) {
    const a = Math.max(0, s.answered - (base?.answered?.[s.skill] ?? 0));
    const c = Math.min(a, Math.max(0, s.correct - (base?.correct?.[s.skill] ?? 0)));
    bySkill[s.skill] = { answered: a, correct: c };
    answered += a;
    correct += c;
  }

  const total = (h?: HistoryDay) => Object.values(h?.answered ?? {}).reduce((x, y) => x + y, 0);
  let practiceDays = 0;
  let before = total(base);
  for (const h of history) {
    if (dayMs(h.day) < start || !h.answered) continue;
    const t = total(h);
    if (t > before) practiceDays++;
    before = t;
  }

  const known = answered > 0 && days >= MIN_PACE_DAYS && practiceDays >= MIN_PRACTICE_DAYS;
  return { bySkill, answered, correct, days, practiceDays, pace: known ? answered / days : null };
}

// ── Simulation ──

/** Small seeded generator, so the same data always gives the same projection. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normal(rand: () => number) {
  return Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
}

/** Marsaglia-Tsang; k >= 1 always holds here. */
function gamma(k: number, rand: () => number): number {
  const d = k - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const x = normal(rand);
    const v = (1 + c * x) ** 3;
    if (v > 0 && Math.log(1 - rand()) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v;
  }
}

/** One plausible true accuracy given the answers seen: few answers, wide spread. */
function drawAccuracy(p: { answered: number; correct: number }, pooled: number, rand: () => number) {
  const a = gamma(1 + p.correct + POOL_WEIGHT * pooled, rand);
  const b = gamma(1 + p.answered - p.correct + POOL_WEIGHT * (1 - pooled), rand);
  return a / (a + b);
}

/** A simulated learner on one skill: call it once per question to get the new score. */
function learner(score: number, accuracy: number, dip: number, rand: () => number) {
  const startLevel = difficultyFor(score);
  let s = score;
  return () => {
    const p = Math.max(GUESS, accuracy - dip * Math.max(0, difficultyFor(s) - startLevel));
    s = nextScore(s, rand() < p);
    return s;
  };
}

function rangeOf(hits: (number | null)[]): Range {
  const sorted = hits.map((h) => h ?? Infinity).sort((a, b) => a - b);
  const at = (q: number) => {
    const v = sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
    return Number.isFinite(v) ? v : null;
  };
  return { first: at(0.2), last: at(0.8) };
}

/** Accuracy at which gains and losses cancel out, at the hardest point on the way to the target. */
export function accuracyToReach(score: number, target: number): number {
  let need = 0;
  for (let s = Math.max(score, 10); s < Math.min(target, 98); s++) {
    const gain = nextScore(s, true) - s;
    const loss = s - nextScore(s, false);
    need = Math.max(need, loss / (gain + loss));
  }
  return need;
}

/** Your own mix of skills when following your pace, otherwise an even split across the ones you've started. */
function dailyRates(started: SkillState[], practice: Practice, perDay: number, ownMix: boolean): number[] {
  return started.map((s) =>
    ownMix && practice.answered > 0 ? (perDay * (practice.bySkill[s.skill]?.answered ?? 0)) / practice.answered : perDay / started.length
  );
}

export function projectSkills(states: Record<string, SkillState>, practice: Practice, goal: Goal, perDay: number, ownMix: boolean): SkillProjection[] {
  const started = startedSkills(states);
  const rates = dailyRates(started, practice, perDay, ownMix);
  const pooled = practice.answered ? practice.correct / practice.answered : 0.5;

  return started.map((st, i) => {
    const seen = practice.bySkill[st.skill] ?? { answered: 0, correct: 0 };
    const row = { skill: st.skill, score: st.score, answered: seen.answered, accuracy: seen.answered ? seen.correct / seen.answered : null };
    const target = nextTarget(st.score, goal);
    if (!target) return { ...row, status: "top" };
    if (seen.answered < MIN_SKILL_ANSWERS) return { ...row, status: "need-data", target, more: MIN_SKILL_ANSWERS - seen.answered };

    const rand = rng(1000 + i);
    const hits = Array.from({ length: RUNS }, () => {
      const answer = learner(st.score, drawAccuracy(seen, pooled, rand), rand() * MAX_DIP, rand);
      for (let q = 1; q <= MAX_QUESTIONS; q++) if (answer() >= target.min) return q;
      return null;
    });
    // Fewer than half the runs get there: say so instead of naming a date.
    if (hits.filter((h) => h !== null).length < RUNS / 2) {
      return { ...row, status: "stalled", target, needAccuracy: accuracyToReach(st.score, target.min) };
    }
    const questions = rangeOf(hits);
    const toDays = (q: number | null) => {
      const d = q === null ? null : Math.ceil(q / rates[i]);
      return d !== null && d <= HORIZON_DAYS ? d : null;
    };
    const days = rates[i] > 0 ? { first: toDays(questions.first), last: toDays(questions.last) } : null;
    return { ...row, status: "ok", target, questions, days };
  });
}

export function projectOverall(
  states: Record<string, SkillState>,
  practice: Practice,
  goal: Goal,
  perDay: number,
  ownMix: boolean
): OverallProjection | null {
  const started = startedSkills(states);
  if (!started.length || practice.answered < MIN_TOTAL_ANSWERS || perDay <= 0) return null;
  const rates = dailyRates(started, practice, perDay, ownMix);
  const pooled = practice.correct / practice.answered;
  const now = Math.round(started.reduce((a, s) => a + s.score, 0) / started.length);
  const target = nextTarget(now, goal);

  const rand = rng(7);
  const byDay = Array.from({ length: HORIZON_DAYS + 1 }, () => new Float64Array(RUNS));
  const hits: (number | null)[] = [];
  for (let r = 0; r < RUNS; r++) {
    const scores = started.map((s) => s.score);
    const learners = started.map((s) =>
      learner(s.score, drawAccuracy(practice.bySkill[s.skill] ?? { answered: 0, correct: 0 }, pooled, rand), rand() * MAX_DIP, rand)
    );
    // Random head starts, so skills on slow rates don't all move on the same day.
    const owed = rates.map(() => rand());
    let hit: number | null = null;
    byDay[0][r] = now;
    for (let d = 1; d <= HORIZON_DAYS; d++) {
      let sum = 0;
      for (let k = 0; k < started.length; k++) {
        owed[k] += rates[k];
        for (; owed[k] >= 1; owed[k]--) scores[k] = learners[k]();
        sum += scores[k];
      }
      const avg = sum / started.length;
      byDay[d][r] = avg;
      if (hit === null && target && Math.round(avg) >= target.min) hit = d;
    }
    hits.push(hit);
  }

  byDay.forEach((runs) => runs.sort());
  const at = (d: number, q: number) => byDay[d][Math.floor(q * RUNS)];
  const goalScore = Math.min(100, now + VISIBLE_GAIN);
  const gain = byDay.findIndex((_, d) => d > 0 && at(d, 0.2) >= goalScore);
  const end = at(HORIZON_DAYS, 0.5);
  const settled = byDay.findIndex((_, d) => Math.abs(at(d, 0.5) - end) <= 2);
  const settle = { score: Math.round(end), days: settled < HORIZON_DAYS * 0.8 ? settled : null };
  const path = [];
  // Daily for the first two weeks, where the curve bends most, then weekly.
  for (let day = 0; day <= CHART_DAYS; day += day < 14 ? 1 : 7) path.push({ day, low: at(day, 0.2), mid: at(day, 0.5), high: at(day, 0.8) });
  return { now, target, days: rangeOf(hits), gainDays: gain > 0 ? gain : null, settle, path };
}
