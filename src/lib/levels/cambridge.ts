import type { LevelSkillId } from "./skills";

/**
 * Cambridge modules and Level Up are one system: the modules teach a skill,
 * their drills feed that skill's score, and Level Up links back to the lesson.
 * Modules 9–10 (rapid reading, morning ritual) train speed and habit, not a scored skill.
 */
const MODULE_SKILL: Record<string, LevelSkillId> = {
  "module-1": "parts_of_speech",
  "module-2": "sentence_core",
  "module-3": "clauses_phrases",
  "module-4": "clauses_phrases",
  "module-6": "purpose_tone",
  "module-7": "context_vocab",
  "module-8": "inference",
};

const LESSON_SKILL: Record<string, LevelSkillId> = {
  "m5-rhetoric": "transitions",
  "m5-key-clause": "main_idea",
};

export function cambridgeSkill(moduleId: string, lessonId: string): LevelSkillId | null {
  return LESSON_SKILL[lessonId] ?? MODULE_SKILL[moduleId] ?? null;
}

/** Module numbers that teach each skill, for "Study it" links. */
export const SKILL_MODULES: Partial<Record<LevelSkillId, number[]>> = {
  parts_of_speech: [1],
  sentence_core: [2],
  clauses_phrases: [3, 4],
  transitions: [5],
  main_idea: [5],
  purpose_tone: [6],
  context_vocab: [7],
  inference: [8],
};
