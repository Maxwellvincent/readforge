import { askJSON } from "@/lib/training/ai";
import { SKILL_BY_ID, type LevelSkillId } from "./skills";
import { answerIndex, CHOICE_RULES, choiceList, questionList, relabelExplanation, repetitiveChoices } from "./normalize";
import { realPassages, targetWords, type PassageSource } from "./sources";

export interface LevelQuestion {
  passage?: string;
  question: string;
  choices: string[];
  answer: number; // index into choices
  explanation: string;
  difficulty: number;
  /** Where the passage comes from; absent with aiWritten for passages the AI wrote. */
  source?: PassageSource;
  aiWritten?: boolean;
  /** Set on real test questions, which score their own skill rather than the one being practiced. */
  test?: { id: string; skill: LevelSkillId; national: number; note: string; number: number; of: number };
}

const LEVEL_GUIDE = `Difficulty 1 = clear, everyday language. 3 = college level. 5 = dense academic or professional text (MCAT CARS / USMLE level), subtle distractors.`;

/**
 * Questions for a skill. Passage skills use real text where it can be found
 * (classic fiction, papers and articles on your interests, your own books),
 * cited; the AI writes passages only to fill the gap, and those are labelled.
 */
export async function generateQuestions(
  skillId: LevelSkillId,
  difficulty: number,
  count = 5,
  avoid: string[] = [],
  uid: string | null = null
): Promise<LevelQuestion[]> {
  const skill = SKILL_BY_ID[skillId];
  if (!skill) throw new Error("Unknown skill");
  if (!skill.passage) return (await writeQuestions(skillId, difficulty, count + 1, avoid)).slice(0, count);
  const real = await realPassages(uid, skillId, difficulty, count).catch(() => []);
  const [onReal, written] = await Promise.all([
    real.length ? questionsOnPassages(skillId, difficulty, real) : Promise.resolve([]),
    real.length < count ? writeQuestions(skillId, difficulty, count - real.length + 1, avoid) : Promise.resolve([]),
  ]);
  return [...onReal, ...written.map((q) => ({ ...q, aiWritten: true }))].slice(0, count);
}

/** One question on each real passage. The passage text is kept exactly as published. */
async function questionsOnPassages(skillId: LevelSkillId, difficulty: number, passages: Awaited<ReturnType<typeof realPassages>>): Promise<LevelQuestion[]> {
  const skill = SKILL_BY_ID[skillId];
  const prompt = `Below are ${passages.length} real excerpts (from published books, research abstracts or articles). Write ONE multiple-choice question on each, for the reading skill "${skill.label}" at difficulty ${difficulty} of 5.
${LEVEL_GUIDE}

What to test: ${skill.prompt.replace(/The passage is a short original piece of literary fiction or a personal essay\.\s*/, "")}
The excerpts are cut from longer works, so ask only what the excerpt itself supports. Do not rely on knowing the rest of the book or paper.
${CHOICE_RULES}
Explanations: 1-2 sentences, citing words from the excerpt, on why the answer is right and the most tempting distractor is wrong. Choices are shuffled before display, so in explanations refer to choices by quoting their words, never by number or letter.

${passages.map((p, i) => `EXCERPT ${i + 1} (${p.source.title}${p.source.author ? `, ${p.source.author}` : ""}):\n${p.text}`).join("\n\n")}

Return JSON: [{ "excerpt": <1-${passages.length}>, "question": "...", "choices": ["...","...","...","..."], "answer": <0-3>, "explanation": "..." }]`;
  const raw = await askJSON<unknown>(prompt, 700 * passages.length);
  const used = new Set<number>();
  return questionList(raw)
    .map((q, i): LevelQuestion | null => {
      const n = Number(q.excerpt ?? q.passage ?? i + 1) - 1;
      const p = passages[n] ?? passages[i];
      const choices = choiceList(q.choices ?? q.options);
      const answer = choices ? answerIndex(q, choices) : null;
      const question = String(q.question ?? q.stem ?? "").trim();
      if (!p || !choices || answer === null || !question || repetitiveChoices(choices) || used.has(passages.indexOf(p))) return null;
      used.add(passages.indexOf(p));
      return { question, choices, answer, explanation: String(q.explanation ?? ""), difficulty, passage: p.text, source: p.source };
    })
    .filter((q): q is LevelQuestion => !!q)
    .map(shuffleChoices);
}

async function writeQuestions(skillId: LevelSkillId, difficulty: number, count: number, avoid: string[]): Promise<LevelQuestion[]> {
  const skill = SKILL_BY_ID[skillId];
  const prompt = `Write ${count} multiple-choice practice questions for the reading skill "${skill.label}" at difficulty ${difficulty} of 5.
${LEVEL_GUIDE}

What to test: ${skill.prompt}
${skill.passage ? `Each question needs its own original passage of about ${targetWords(difficulty)} words in "passage". Vary topics (science, medicine, history, philosophy, social science).` : `Put any example sentence inside "question" (no passage).`}
${CHOICE_RULES}
Explanations: 1-2 sentences on why the answer is right and the most tempting distractor is wrong. Choices are shuffled before display, so in explanations refer to choices by quoting their words, never by number or letter.
${avoid.length ? `Do not repeat these questions:\n${avoid.slice(-15).map((q) => `- ${q.slice(0, 100)}`).join("\n")}` : ""}

Return JSON: [{ ${skill.passage ? `"passage": "...", ` : ""}"question": "...", "choices": ["...","...","...","..."], "answer": <0-3>, "explanation": "..." }]`;
  const raw = await askJSON<unknown>(prompt, 900 * count);
  return questionList(raw)
    .map((q): LevelQuestion | null => {
      const choices = choiceList(q.choices ?? q.options);
      const answer = choices ? answerIndex(q, choices) : null;
      const question = String(q.question ?? q.stem ?? "").trim();
      // Passage questions with near-identical choices test nothing; grammar choices may legitimately differ by a word.
      if (!choices || answer === null || !question || (skill.passage && repetitiveChoices(choices))) return null;
      return {
        question,
        choices,
        answer,
        explanation: String(q.explanation ?? ""),
        difficulty,
        passage: skill.passage && typeof q.passage === "string" ? q.passage : undefined,
      };
    })
    .filter((q): q is LevelQuestion => !!q)
    .map(shuffleChoices);
}

// Models favour putting the answer first; shuffle so position carries no hint.
function shuffleChoices(q: LevelQuestion): LevelQuestion {
  const order = [0, 1, 2, 3].sort(() => Math.random() - 0.5);
  return { ...q, choices: order.map((i) => q.choices[i]), answer: order.indexOf(q.answer), explanation: relabelExplanation(q.explanation, order) };
}
