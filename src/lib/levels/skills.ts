// Level Up: practice skills scored 0–100, with questions that get harder as you improve.
// Client-safe (no server imports).

export type LevelSkillId =
  | "context_vocab"
  | "roots_affixes"
  | "medical_terms"
  | "parts_of_speech"
  | "sentence_core"
  | "clauses_phrases"
  | "main_idea"
  | "details"
  | "inference"
  | "transitions"
  | "cause_effect"
  | "purpose_tone"
  | "argument"
  | "vignette_clues"
  | "vignette_question"
  | "vignette_compress"
  | "vignette_pace"
  | "figurative_language"
  | "literary_analysis";

export interface LevelSkill {
  id: LevelSkillId;
  label: string;
  area: AreaId;
  blurb: string;
  prompt: string; // what the generated questions test
  passage: boolean; // questions come with a short passage
}

export type AreaId = "vocab" | "grammar" | "reading" | "literature" | "clinical";

export const AREAS: { id: AreaId; label: string }[] = [
  { id: "vocab", label: "Vocabulary" },
  { id: "grammar", label: "Grammar & sentences" },
  { id: "reading", label: "Reading comprehension" },
  { id: "literature", label: "Literature" },
  { id: "clinical", label: "Step 1 vignettes" },
];

export const LEVEL_SKILLS: LevelSkill[] = [
  { id: "context_vocab", label: "Words in context", area: "vocab", passage: false, blurb: "Work out a word's meaning from the sentence around it.", prompt: "Give a sentence with one challenging word in **bold** and ask what it means in that context. Distractors should be other real meanings of the word or plausible misreadings." },
  { id: "roots_affixes", label: "Greek & Latin roots", area: "vocab", passage: false, blurb: "Use prefixes, roots and suffixes to unlock words.", prompt: "Ask about the meaning of a Greek or Latin prefix, root or suffix, or ask what an unfamiliar word built from them means. Mix general academic and scientific words." },
  { id: "medical_terms", label: "Medical terminology", area: "vocab", passage: false, blurb: "Break medical terms into their parts.", prompt: "Ask what a medical term means or which term fits a description, using combining forms (e.g. -ectomy, -itis, hepat-, nephr-, brady-). Harder levels combine several parts." },
  { id: "parts_of_speech", label: "Parts of speech", area: "grammar", passage: false, blurb: "Nouns, verbs (action vs linking), adjectives, adverbs.", prompt: "Give a sentence and ask what part of speech an underlined/quoted word is, or whether a verb is action or linking. Harder levels use tricky cases (verbals, words that change part of speech)." },
  { id: "sentence_core", label: "Sentence core", area: "grammar", passage: false, blurb: "Find the real subject and verb under the modifiers.", prompt: "Give a sentence and ask for its simple subject, simple predicate, direct or indirect object. Harder levels bury the core under long modifiers." },
  { id: "clauses_phrases", label: "Clauses & phrases", area: "grammar", passage: false, blurb: "Independent vs dependent clauses, and what each phrase does.", prompt: "Ask what type a quoted clause or phrase is (independent, adjective, adverb, noun clause; prepositional, participial, appositive) or what it modifies." },
  { id: "main_idea", label: "Main idea", area: "reading", passage: true, blurb: "What the whole passage is mainly arguing or explaining.", prompt: "Ask for the main idea or best summary of the passage. Distractors: a true detail, a too-broad claim, a too-narrow claim." },
  { id: "details", label: "Key details", area: "reading", passage: true, blurb: "Find the specific fact that answers the question.", prompt: "Ask about a specific stated detail. Distractors should be close paraphrases that change one key fact." },
  { id: "inference", label: "Inference", area: "reading", passage: true, blurb: "What the passage implies but doesn't say.", prompt: "Ask what can be inferred, or what the author would most likely agree with. The answer must be supported but not stated; distractors are unsupported or extreme." },
  { id: "transitions", label: "Connecting sentences", area: "reading", passage: true, blurb: "How sentences link: contrast, cause, example, continuation.", prompt: "Ask how one sentence leads to the next, why the author put it there, or which transition word best fits a blank between two sentences." },
  { id: "cause_effect", label: "Cause & effect chains", area: "reading", passage: true, blurb: "Put the steps of a mechanism in the right order.", prompt: "Use a passage describing a mechanism or process. Ask which step comes directly before/after another, or what causes a stated effect. Distractors put the right pieces in the wrong order." },
  { id: "purpose_tone", label: "Author's purpose & tone", area: "reading", passage: true, blurb: "Why the author wrote it and how they feel about it.", prompt: "Ask about the author's purpose for the passage or one sentence, or the author's attitude/tone." },
  { id: "argument", label: "Evaluating arguments", area: "reading", passage: true, blurb: "What the author wants you to believe, and whether the reasons hold up.", prompt: "Ask what the author wants the reader to believe, which reason carries the most weight, what the author takes for granted, or what new fact would make a careful reader doubt it." },
  { id: "vignette_clues", label: "Vignette clue-finding", area: "clinical", passage: true, blurb: "Spot the findings that matter in a clinical stem.", prompt: "The passage is a short clinical vignette (USMLE style). Ask which finding is most important for the diagnosis or next step, or which detail is a distractor. Test reading, not obscure facts." },
  { id: "vignette_question", label: "Question first", area: "clinical", passage: true, blurb: "Know what the lead-in wants before you read the stem.", prompt: "The passage is a USMLE Step 1 style vignette ending in a lead-in question. Ask what the lead-in is really asking the student to identify (e.g. the mechanism, the next step, the most likely diagnosis, the drug's adverse effect, the location of the lesion). Distractors are tasks the stem tempts you toward but the lead-in doesn't ask." },
  { id: "vignette_compress", label: "One-line summary", area: "clinical", passage: true, blurb: "Squeeze a long stem into the one sentence that matters.", prompt: "The passage is a USMLE Step 1 style vignette. Ask which one-sentence summary best captures the case (age/sex, key findings, tempo). Write each choice as a tight one-liner (12-22 words) the way a resident would present it, and vary the phrasing and order of findings across choices. Exactly one keeps every finding that drives the diagnosis. Each wrong one fails differently: one leaves out the finding that matters most, one leads with a red herring from the stem, one gets the tempo or timeline wrong. Choices summarize the case; they do not argue for or against a diagnosis." },
  { id: "vignette_pace", label: "Step 1 pace", area: "clinical", passage: true, blurb: "Read and answer a full stem at exam pace (about 90 seconds).", prompt: "The passage is a complete USMLE Step 1 style vignette with a lead-in. Ask the lead-in as a normal exam question. Test careful reading of the stem rather than obscure facts; distractors match a misread or skipped detail." },
  { id: "figurative_language", label: "Figurative language", area: "literature", passage: false, blurb: "Metaphor, simile, irony, idiom and what they really mean.", prompt: "Give a sentence or short quotation that uses figurative language (metaphor, simile, personification, hyperbole, irony, understatement, idiom, allusion) and ask what it means or which device it is. Harder levels use subtle irony, extended metaphor and allusion." },
  { id: "literary_analysis", label: "Theme, character & narrator", area: "literature", passage: true, blurb: "Read fiction and essays for theme, motive, point of view and mood.", prompt: "The passage is a short original piece of literary fiction or a personal essay. Ask about its theme, a character's motive or change, the narrator's point of view or reliability, or the mood created. Distractors are surface readings or over-readings. For about one question in three, instead state a fair reading of the passage and ask which line best supports it: set \"lines\": true, and make every choice a different line of 6-25 words copied exactly from the passage. A passage can support several readings, so never call one the only correct reading." },
];

/** Skills where the answer has to be worked out from the text, so the path to it is shown. */
export const WORKED_OUT: ReadonlySet<LevelSkillId> = new Set(["main_idea", "inference", "transitions", "cause_effect", "purpose_tone", "argument", "literary_analysis"]);

export const SKILL_BY_ID = Object.fromEntries(LEVEL_SKILLS.map((s) => [s.id, s])) as Record<LevelSkillId, LevelSkill>;

// ── Score rules ──
// Every step costs more for a miss than it pays for a correct answer, so holding a
// level takes about 55% right below 50, rising to 80% in the 90s. Guessing on four
// choices is right 25% of the time, so it only ever drags a score down.

/** Bump when the rules below change; store.ts re-scores older rows. */
export const SCORE_RULE = 2;
export const MASTERED = 100;
export const CHALLENGE_ZONE = 80;

export function difficultyFor(score: number): 1 | 2 | 3 | 4 | 5 {
  if (score < 30) return 1;
  if (score < 50) return 2;
  if (score < 70) return 3;
  if (score < 90) return 4;
  return 5;
}

/** [points for a correct answer, points lost for a miss] */
function steps(score: number): [number, number] {
  if (score < 50) return [4, 5];
  if (score < 70) return [3, 5];
  if (score < 80) return [2, 4];
  if (score < 90) return [1, 3];
  return [1, 4];
}

export function nextScore(score: number, correct: boolean): number {
  const [gain, loss] = steps(score);
  return correct ? Math.min(MASTERED, score + gain) : Math.max(0, score - loss);
}

/**
 * Placement: one easier (level 2) and one harder (level 4) question per skill.
 * Two questions can both be lucky (1 guesser in 16), so placement tops out at Genin
 * and practice has to earn the rest.
 */
export function placementScore(easyRight: boolean, hardRight: boolean): number {
  if (easyRight && hardRight) return 35;
  if (easyRight) return 25;
  if (hardRight) return 20;
  return 10;
}

/** Starting scores the first placement rule gave, mapped to today's. */
const OLD_PLACEMENT: Record<number, number> = { 60: 35, 45: 20, 30: 25, 10: 10 };

/**
 * A score earned under the first rule, worked out again under this one: replay the
 * same number of right and wrong answers, evenly mixed (their order wasn't kept),
 * from a middling start. Never higher than the old score.
 */
export function rescore(old: { score: number; answered: number; correct: number; placed: boolean }): number {
  if (!old.answered) return Math.min(old.score, OLD_PLACEMENT[old.score] ?? 25);
  let s = old.placed ? 25 : 0;
  for (let i = 0; i < old.answered; i++) {
    s = nextScore(s, Math.floor(((i + 1) * old.correct) / old.answered) > Math.floor((i * old.correct) / old.answered));
  }
  return Math.min(old.score, s);
}

export const RANKS = [
  { min: 0, name: "Academy Student" },
  { min: 20, name: "Genin" },
  { min: 40, name: "Chūnin" },
  { min: 60, name: "Jōnin" },
  { min: 80, name: "ANBU" },
  { min: 90, name: "Kage" },
  { min: 97, name: "Hokage" },
];

export function rankFor(score: number) {
  let r = RANKS[0];
  for (const x of RANKS) if (score >= x.min) r = x;
  const next = RANKS[RANKS.indexOf(r) + 1];
  return { name: r.name, next: next?.name ?? null, toNext: next ? next.min - score : 0 };
}
