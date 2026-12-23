import {
  SKILLS,
  SKILL_GROUPS,
  average,
  confidenceToPercent,
  powerLevel,
  type SkillGroupId,
  type SkillId,
} from "./skills";
import { newestRuleOnly } from "./recap";

export interface AttemptRow {
  skill: string;
  mode: string;
  domain: string;
  score: number;
  hints_used: number;
  confidence: number | null;
  rereads: number | null;
  seconds: number | null;
  words: number | null;
  error_tags: string[] | null;
  /** Which scoring rule produced the score (see recap.ts). */
  rule?: number;
  created_at: string;
}

export interface SkillStat {
  id: SkillId;
  label: string;
  attempts: number;
  current: number; // mean of last 5
  start: number; // mean of first 5
  change: number;
}

export interface PowerStats {
  totalAttempts: number;
  powerLevel: number;
  startPowerLevel: number;
  groups: { id: SkillGroupId; label: string; blurb: string; score: number | null }[];
  skills: SkillStat[];
  readingWpm: number | null;
  independentAccuracy: number | null;
  cuedAccuracy: number | null;
  retention24h: number | null;
  avgRereads: number | null;
  hintRate: number | null; // % of attempts that used any hint
  calibrationGap: number | null; // confidence% minus actual%: + means overconfident
  domainSplit: { medical: number | null; nonmedical: number | null };
  errorCounts: Record<string, number>;
  weekly: { week: string; [group: string]: number | string | null }[];
}

const WINDOW = 5;

function round(n: number): number | null {
  return Number.isFinite(n) ? Math.round(n) : null;
}

export function computePowerStats(rows: AttemptRow[]): PowerStats {
  const sorted = [...rows].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );

  // Scores only: recaps were scored more harshly before rule 2, and that jump isn't growth.
  const scored = newestRuleOnly(sorted);

  const bySkill = new Map<string, AttemptRow[]>();
  for (const r of scored) {
    if (!(r.skill in SKILLS)) continue;
    const list = bySkill.get(r.skill) ?? [];
    list.push(r);
    bySkill.set(r.skill, list);
  }

  const skills: SkillStat[] = [];
  for (const [id, list] of bySkill) {
    const scores = list.map((r) => r.score);
    const current = average(scores.slice(-WINDOW));
    const start = average(scores.slice(0, WINDOW));
    skills.push({
      id: id as SkillId,
      label: SKILLS[id as SkillId].label,
      attempts: list.length,
      current: Math.round(current),
      start: Math.round(start),
      change: Math.round(current - start),
    });
  }

  const groupScore = (g: SkillGroupId, pick: "current" | "start") => {
    const vals = skills.filter((s) => SKILLS[s.id].group === g).map((s) => s[pick]);
    return vals.length ? average(vals) : NaN;
  };

  const groups = SKILL_GROUPS.map((g) => ({
    ...g,
    score: round(groupScore(g.id, "current")),
  }));

  // Reading speed from timed reads (rows that carry words + seconds)
  const timed = sorted.filter((r) => r.words && r.seconds && r.seconds > 0);
  const recentTimed = timed.slice(-WINDOW);
  const readingWpm = recentTimed.length
    ? Math.round(average(recentTimed.map((r) => (r.words! / r.seconds!) * 60)))
    : null;

  const indep = scored.filter((r) => r.hints_used === 0 && r.skill !== "cued_recall" && r.skill !== "recognition");
  const cued = scored.filter((r) => r.hints_used > 0 || r.skill === "cued_recall");
  const delayed = scored.filter((r) => r.skill === "delayed_recall");
  const withRereads = sorted.filter((r) => r.rereads !== null && r.rereads !== undefined);
  const withConf = scored.filter((r) => r.confidence);

  const calibrationGap = withConf.length
    ? average(withConf.slice(-10).map((r) => confidenceToPercent(r.confidence!) - r.score))
    : NaN;

  const domainAvg = (d: string) => {
    const xs = scored.filter((r) => r.domain === d).slice(-20).map((r) => r.score);
    return xs.length ? round(average(xs)) : null;
  };

  const errorCounts: Record<string, number> = {};
  for (const r of sorted.slice(-50)) {
    for (const t of r.error_tags ?? []) errorCounts[t] = (errorCounts[t] ?? 0) + 1;
  }

  // Weekly series per group
  const weeks = new Map<string, AttemptRow[]>();
  for (const r of scored) {
    const d = new Date(r.created_at);
    const monday = new Date(d);
    monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const key = monday.toISOString().slice(0, 10);
    const list = weeks.get(key) ?? [];
    list.push(r);
    weeks.set(key, list);
  }
  const weekly = [...weeks.entries()].map(([week, list]) => {
    const point: { week: string; [g: string]: number | string | null } = { week };
    for (const g of SKILL_GROUPS) {
      const xs = list.filter((r) => SKILLS[r.skill as SkillId]?.group === g.id).map((r) => r.score);
      point[g.id] = xs.length ? Math.round(average(xs)) : null;
    }
    return point;
  });

  const startGroups = SKILL_GROUPS.map((g) => groupScore(g.id, "start"));
  const currentGroups = SKILL_GROUPS.map((g) => groupScore(g.id, "current"));

  return {
    totalAttempts: sorted.length,
    powerLevel: powerLevel(currentGroups),
    startPowerLevel: powerLevel(startGroups),
    groups,
    skills: skills.sort((a, b) => a.current - b.current),
    readingWpm,
    independentAccuracy: indep.length ? round(average(indep.slice(-20).map((r) => r.score))) : null,
    cuedAccuracy: cued.length ? round(average(cued.slice(-20).map((r) => r.score))) : null,
    retention24h: delayed.length ? round(average(delayed.slice(-WINDOW).map((r) => r.score))) : null,
    avgRereads: withRereads.length
      ? Math.round(average(withRereads.slice(-10).map((r) => r.rereads!)) * 10) / 10
      : null,
    hintRate: sorted.length
      ? Math.round((sorted.slice(-30).filter((r) => r.hints_used > 0).length / Math.min(30, sorted.length)) * 100)
      : null,
    calibrationGap: round(calibrationGap),
    domainSplit: { medical: domainAvg("medical"), nonmedical: domainAvg("nonmedical") },
    errorCounts,
    weekly,
  };
}
