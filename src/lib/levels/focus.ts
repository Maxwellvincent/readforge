// What Level Up tells the rest of the app: area scores, and the one skill to practise today.
import { AREAS, LEVEL_SKILLS } from "./skills";
import type { SkillState } from "./store";

export interface LevelFocus {
  /** Mean of the skills you've started in each area; null until you've started one. */
  areas: { id: string; label: string; score: number | null }[];
  weakest: { label: string; score: number } | null;
  /** The lowest started skill in your lowest area. */
  weakestSkill: string | null;
  /** ISO times you last practised in Level Up itself (not grammar drills, root quizzes or vignettes). */
  practicedAt: string[];
}

export function levelFocus(states: Record<string, SkillState>): LevelFocus {
  const startedIn = (area: string) =>
    LEVEL_SKILLS.filter((s) => s.area === area)
      .map((s) => states[s.id])
      .filter((s) => s && (s.placed || s.answered > 0));
  const areas = AREAS.map((a) => {
    const started = startedIn(a.id);
    return { id: a.id, label: a.label, score: started.length ? Math.round(started.reduce((t, s) => t + s.score, 0) / started.length) : null };
  });
  const low = areas.filter((a) => a.score !== null).sort((a, b) => a.score! - b.score!)[0];
  return {
    areas,
    weakest: low ? { label: low.label, score: low.score! } : null,
    weakestSkill: low ? startedIn(low.id).sort((a, b) => a.score - b.score)[0]?.skill ?? null : null,
    practicedAt: Object.values(states).flatMap((s) => (s.practicedAt ? [s.practicedAt] : [])),
  };
}
