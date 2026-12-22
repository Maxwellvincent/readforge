import { askJSON } from "@/lib/training/ai";
import { SKILL_BY_ID, type LevelSkillId } from "./skills";
import { answerIndex, choiceList, questionList, relabelExplanation } from "./normalize";

export interface LevelQuestion {
  passage?: string;
  question: string;
  choices: string[];
  answer: number; // index into choices
  explanation: string;
  difficulty: number;
}

const LEVEL_GUIDE = `Difficulty 1 = clear, everyday language. 3 = college level. 5 = dense academic or professional text (MCAT CARS / USMLE level), subtle distractors.`;

export async function generateQuestions(skillId: LevelSkillId, difficulty: number, count = 5, avoid: string[] = []): Promise<LevelQuestion[]> {
  const skill = SKILL_BY_ID[skillId];
  if (!skill) throw new Error("Unknown skill");
  const prompt = `Write ${count} multiple-choice practice questions for the reading skill "${skill.label}" at difficulty ${difficulty} of 5.
${LEVEL_GUIDE}

What to test: ${skill.prompt}
${skill.passage ? `Each question needs its own original passage of ${difficulty <= 2 ? "60-100" : difficulty <= 4 ? "100-160" : "150-220"} words in "passage". Vary topics (science, medicine, history, philosophy, social science).` : `Put any example sentence inside "question" (no passage).`}
Exactly 4 choices, one clearly best answer. Explanations: 1-2 sentences on why the answer is right and the most tempting distractor is wrong. Choices are shuffled before display, so in explanations refer to choices by quoting their words, never by number or letter.
${avoid.length ? `Do not repeat these questions:\n${avoid.slice(-15).map((q) => `- ${q.slice(0, 100)}`).join("\n")}` : ""}

Return JSON: [{ ${skill.passage ? `"passage": "...", ` : ""}"question": "...", "choices": ["...","...","...","..."], "answer": <0-3>, "explanation": "..." }]`;
  const raw = await askJSON<unknown>(prompt, 900 * count);
  return questionList(raw)
    .map((q): LevelQuestion | null => {
      const choices = choiceList(q.choices ?? q.options);
      const answer = choices ? answerIndex(q, choices) : null;
      const question = String(q.question ?? q.stem ?? "").trim();
      if (!choices || answer === null || !question) return null;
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
