import { askJSON } from "@/lib/training/ai";
import { argumentMap, isQuoteFrom, type ArgumentMap } from "./argument";
import { FIELDS, isReasoning, SKILL_BY_ID, type Field, type LevelSkillId } from "./skills";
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
  /** Set on real test questions. Scored ones count toward their own skill rather than the one being practiced. */
  test?: { id: string; skill?: LevelSkillId; scored: boolean; kind: string; result: string; note: string; number: number; of: number };
  /** Reasoning questions: the argument taken apart, shown after you answer, and its subject. */
  map?: ArgumentMap;
  field?: Field;
}

const LEVEL_GUIDE = `Difficulty 1 = clear, everyday language. 3 = college level. 5 = dense academic or professional text (MCAT CARS / USMLE level), subtle distractors.`;

const QUOTE_RULES = `Answer choices: exactly 4 different lines, each copied character for character from the passage, similar in length. One clearly supports the reading best; each other line fails for its own reason.`;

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
  const argues = skill.area === "reasoning";
  // Reasoning mixes dense published arguments with short exam-style ones; matching logic needs written pairs.
  const want = skillId === "same_logic" ? 0 : argues ? Math.floor(count / 2) : count;
  const real = want ? await realPassages(uid, skillId, difficulty, want).catch(() => []) : [];
  const [onReal, written] = await Promise.all([
    real.length ? questionsOnPassages(skillId, difficulty, real).catch(argues ? () => [] : rethrow) : Promise.resolve([]),
    // One spare, or two for reasoning, where a second look throws some out.
    real.length < count ? writeQuestions(skillId, difficulty, count - real.length + (argues ? 2 : 1), avoid) : Promise.resolve([]),
  ]);
  const all = [...onReal, ...written.map((q) => ({ ...q, aiWritten: true }))];
  return (isReasoning(skillId) ? await keepAgreed(all) : all).slice(0, count);
}

function rethrow(e: unknown): never {
  throw e;
}

/**
 * A wrong answer key teaches bad reasoning, so each reasoning question is solved again
 * without its key, and dropped when the second answer differs or two choices hold up.
 */
async function keepAgreed(qs: LevelQuestion[]): Promise<LevelQuestion[]> {
  if (!qs.length) return qs;
  const prompt = `Solve each question using only its passage. Work strictly: reject a choice that merely sounds plausible.

${qs.map((q, i) => `QUESTION ${i + 1}\n${q.passage ? `Passage: ${q.passage}\n` : ""}${q.question}\n${q.choices.map((c, k) => `${k}. ${c}`).join("\n")}`).join("\n\n")}

Return JSON, one entry per question: [{ "n": <1-${qs.length}>, "answer": <0-3, or -1 when no choice or more than one choice is defensible> }]`;
  try {
    const raw = await askJSON<unknown>(prompt, 60 * qs.length + 200);
    const list = (Array.isArray(raw) ? raw : ((raw as { answers?: unknown })?.answers ?? [])) as { n?: unknown; answer?: unknown }[];
    if (!Array.isArray(list) || !list.length) return qs;
    const second = new Map(list.map((x) => [Number(x.n) - 1, Number(x.answer)]));
    return qs.filter((q, i) => !second.has(i) || second.get(i) === q.answer);
  } catch (e) {
    console.error("Reasoning check skipped:", e);
    return qs;
  }
}

/** Extra fields the prompts ask for on reasoning questions. */
function reasoningAsk(skillId: LevelSkillId) {
  if (!isReasoning(skillId)) return { rules: "", json: "" };
  // "What follows" passages state facts rather than argue, so there is nothing to take apart.
  const parts = SKILL_BY_ID[skillId].area === "reasoning" && skillId !== "must_follow";
  return {
    rules: `"field" is the passage's subject, exactly one of: ${FIELDS.join("; ")}.${
      parts
        ? `\n"map" takes the passage's argument apart in plain words: its claim, 1-3 pieces of evidence, and the gap (the unstated link the claim needs). Each part under 25 words.`
        : ""
    }`,
    json: `, "field": "..."${parts ? `, "map": { "claim": "...", "evidence": ["..."], "gap": "..." }` : ""}`,
  };
}

function reasoningParts(skillId: LevelSkillId, q: Record<string, unknown>): Pick<LevelQuestion, "map" | "field"> {
  if (!isReasoning(skillId)) return {};
  return { field: FIELDS.find((f) => f.toLowerCase() === String(q.field ?? "").trim().toLowerCase()), map: argumentMap(q.map) };
}

/** One question on each real passage. The passage text is kept exactly as published. */
async function questionsOnPassages(skillId: LevelSkillId, difficulty: number, passages: Awaited<ReturnType<typeof realPassages>>): Promise<LevelQuestion[]> {
  const skill = SKILL_BY_ID[skillId];
  const ask = reasoningAsk(skillId);
  const prompt = `Below are ${passages.length} real excerpts (from published books, research abstracts or articles). Write ONE multiple-choice question on each, for the reading skill "${skill.label}" at difficulty ${difficulty} of 5.
${LEVEL_GUIDE}

What to test: ${skill.prompt.replace(/The passage is a short original piece of literary fiction or a personal essay\.\s*/, "")}
The excerpts are cut from longer works, so ask only what the excerpt itself supports. Do not rely on knowing the rest of the book or paper.${
    skill.area === "reasoning" ? "\nIf an excerpt makes no argument (pure narration, a list, bare results), leave it out rather than force a question." : ""
  }
${skillId === "interpretation" ? QUOTE_RULES : CHOICE_RULES}
${ask.rules}
Explanations: 1-2 sentences, citing words from the excerpt, on why the answer is right and the most tempting distractor is wrong. Choices are shuffled before display, so in explanations refer to choices by quoting their words, never by number or letter.

${passages.map((p, i) => `EXCERPT ${i + 1} (${p.source.title}${p.source.author ? `, ${p.source.author}` : ""}):\n${p.text}`).join("\n\n")}

Return JSON: [{ "excerpt": <1-${passages.length}>, "question": "...", "choices": ["...","...","...","..."], "answer": <0-3>, "explanation": "..."${ask.json} }]`;
  const raw = await askJSON<unknown>(prompt, (ask.json ? 900 : 700) * passages.length);
  const used = new Set<number>();
  return questionList(raw)
    .map((q, i): LevelQuestion | null => {
      const n = Number(q.excerpt ?? q.passage ?? i + 1) - 1;
      const p = passages[n] ?? passages[i];
      const choices = choiceList(q.choices ?? q.options);
      const answer = choices ? answerIndex(q, choices) : null;
      const question = String(q.question ?? q.stem ?? "").trim();
      if (!p || !choices || answer === null || !question || repetitiveChoices(choices) || used.has(passages.indexOf(p))) return null;
      if (skillId === "interpretation" && !choices.every((c) => isQuoteFrom(c, p.text))) return null;
      used.add(passages.indexOf(p));
      return { ...reasoningParts(skillId, q), question, choices, answer, explanation: String(q.explanation ?? ""), difficulty, passage: p.text, source: p.source };
    })
    .filter((q): q is LevelQuestion => !!q)
    .map(shuffleChoices);
}

async function writeQuestions(skillId: LevelSkillId, difficulty: number, count: number, avoid: string[]): Promise<LevelQuestion[]> {
  const skill = SKILL_BY_ID[skillId];
  const ask = reasoningAsk(skillId);
  const prompt = `Write ${count} multiple-choice practice questions for the reading skill "${skill.label}" at difficulty ${difficulty} of 5.
${LEVEL_GUIDE}

What to test: ${skill.prompt}
${skill.passage ? `Each question needs its own original passage of about ${skillId === "same_logic" ? "40-80" : targetWords(difficulty)} words in "passage". ${
      ask.json ? `Give each question a different field. Reasoning must be needed; outside knowledge must not.` : `Vary topics (science, medicine, history, philosophy, social science).`
    }` : `Put any example sentence inside "question" (no passage).`}
${skillId === "interpretation" ? QUOTE_RULES : CHOICE_RULES}
${ask.rules}
Explanations: 1-2 sentences on why the answer is right and the most tempting distractor is wrong. Choices are shuffled before display, so in explanations refer to choices by quoting their words, never by number or letter.
${avoid.length ? `Do not repeat these questions:\n${avoid.slice(-15).map((q) => `- ${q.slice(0, 100)}`).join("\n")}` : ""}

Return JSON: [{ ${skill.passage ? `"passage": "...", ` : ""}"question": "...", "choices": ["...","...","...","..."], "answer": <0-3>, "explanation": "..."${ask.json} }]`;
  const raw = await askJSON<unknown>(prompt, (ask.json ? 1100 : 900) * count);
  return questionList(raw)
    .map((q): LevelQuestion | null => {
      const choices = choiceList(q.choices ?? q.options);
      const answer = choices ? answerIndex(q, choices) : null;
      const question = String(q.question ?? q.stem ?? "").trim();
      // Passage questions with near-identical choices test nothing; grammar choices may legitimately differ by a word.
      if (!choices || answer === null || !question || (skill.passage && repetitiveChoices(choices))) return null;
      if (skillId === "interpretation" && !choices.every((c) => isQuoteFrom(c, String(q.passage ?? "")))) return null;
      if (skill.area === "reasoning" && typeof q.passage !== "string") return null;
      return {
        ...reasoningParts(skillId, q),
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
