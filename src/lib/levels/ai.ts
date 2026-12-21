import { askJSON } from "@/lib/training/ai";
import { SKILL_BY_ID, type LevelSkillId } from "./skills";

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
Exactly 4 choices, one clearly best answer. Explanations: 1-2 sentences on why the answer is right and the most tempting distractor is wrong.
${avoid.length ? `Do not repeat these questions:\n${avoid.slice(-15).map((q) => `- ${q.slice(0, 100)}`).join("\n")}` : ""}

Return JSON: [{ ${skill.passage ? `"passage": "...", ` : ""}"question": "...", "choices": ["...","...","...","..."], "answer": <0-3>, "explanation": "..." }]`;
  const raw = await askJSON<LevelQuestion[]>(prompt, 900 * count);
  const list = Array.isArray(raw) ? raw : [];
  return list
    .filter((q) => q && typeof q.question === "string" && Array.isArray(q.choices) && q.choices.length === 4 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4)
    .map((q) => ({ ...q, difficulty, passage: skill.passage ? q.passage : undefined }))
    .map(shuffleChoices);
}

// Models favour putting the answer first; shuffle so position carries no hint.
function shuffleChoices(q: LevelQuestion): LevelQuestion {
  const order = [0, 1, 2, 3].sort(() => Math.random() - 0.5);
  return { ...q, choices: order.map((i) => q.choices[i]), answer: order.indexOf(q.answer) };
}
