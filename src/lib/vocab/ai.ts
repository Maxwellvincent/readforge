import { askJSON } from "@/lib/training/ai";
import { cleanCategory, cleanExplainGrade, GENERAL_TOPICS, MEDICAL_TOPICS, type ExplainGrade, type WordCategory } from "./shared";

const TOPIC_RULE = `"category": "medical" for clinical, anatomical, pharmacological or disease terms; otherwise "general".
"topic": for medical words one of: ${MEDICAL_TOPICS.join(", ")}. For general words one of: ${GENERAL_TOPICS.join(", ")}.`;

export interface WordInfo {
  word: string; // dictionary form
  partOfSpeech: string;
  definition: string; // short, plain
  roots: { part: string; meaning: string; origin: string }[]; // origin: Latin, Greek, Old English...
  etymology: string;
  example: string;
  clozes: string[]; // new sentences with the word replaced by ____
  category?: WordCategory;
  topic?: string; // body system (medical) or theme (general)
}

export async function defineWord(word: string, context?: string): Promise<WordInfo> {
  const prompt = `Define a word for a medical student's personal vocabulary bank.

WORD: "${word.slice(0, 60)}"
${context ? `SEEN IN: """${context.slice(0, 600)}"""\nDefine the sense used there.` : ""}

Return:
{
  "word": "<dictionary form>",
  "partOfSpeech": "noun | verb | adjective | ...",
  "definition": "<one plain sentence, max 25 words>",
  "roots": [{ "part": "<prefix/root/suffix, e.g. hepat->", "meaning": "<meaning>", "origin": "Greek | Latin | ..." }],
  "etymology": "<one short line: how the parts combine into today's meaning>",
  "example": "<one natural example sentence>",
  "clozes": ["<two NEW sentences that use the word, with the word replaced by ____>"],
  "category": "medical | general",
  "topic": "<see below>"
}
${TOPIC_RULE}
Always break the word into its Greek or Latin parts when it has them (especially medical terms: prefixes, roots, combining forms, suffixes), and name each part's origin. Use an empty roots array only when the word has no useful classical parts.`;
  const info = await askJSON<WordInfo>(prompt, 800);
  return {
    word: info.word || word,
    partOfSpeech: info.partOfSpeech ?? "",
    definition: info.definition ?? "",
    roots: Array.isArray(info.roots) ? info.roots.slice(0, 5).map((r) => ({ part: r.part, meaning: r.meaning, origin: r.origin ?? "" })) : [],
    etymology: info.etymology ?? "",
    example: info.example ?? "",
    clozes: (Array.isArray(info.clozes) ? info.clozes : []).filter((c) => c.includes("____")).slice(0, 3),
    ...cleanCategory(info.category, info.topic),
  };
}

/** Sort words saved before categories existed, in one call. */
export async function categorizeWords(
  items: { id: string; word: string; definition: string }[],
): Promise<Record<string, { category: WordCategory; topic: string }>> {
  if (!items.length) return {};
  const prompt = `Categorize each word from a medical student's vocabulary bank.
${TOPIC_RULE}

WORDS:
${items.map((w) => `${w.id} | ${w.word} | ${w.definition.slice(0, 120)}`).join("\n")}

Return: { "<id>": { "category": "...", "topic": "..." }, ... } with every id above.`;
  const out = await askJSON<Record<string, { category?: string; topic?: string }>>(prompt, 60 + items.length * 40);
  const result: Record<string, { category: WordCategory; topic: string }> = {};
  for (const w of items) if (out[w.id]) result[w.id] = cleanCategory(out[w.id].category, out[w.id].topic);
  return result;
}

export interface WordGrade {
  score: number; // 0-100
  feedback: string;
}

/** Grade a sentence the student wrote with the word. */
export async function gradeSentence(args: { word: string; definition: string; answer: string }): Promise<WordGrade> {
  const prompt = `The student wrote their own sentence using the word. Judge whether the word is used with the correct meaning and grammar.

WORD: ${args.word}
DEFINITION: ${args.definition}
ANSWER: """${args.answer.slice(0, 800)}"""

Return { "score": 0-100, "feedback": "<one or two short sentences; if wrong, say what the word actually means>" }
70+ means they know it.`;
  const g = await askJSON<WordGrade>(prompt, 300);
  return { score: Math.max(0, Math.min(100, Number(g.score) || 0)), feedback: g.feedback ?? "" };
}

/** Grade an explanation from memory: the meaning and the concept, separately. */
export async function gradeExplanation(args: {
  word: string;
  definition: string;
  myMeaning?: string;
  answer: string;
  addition?: string; // what they added after being asked for the missing meaning
}): Promise<ExplainGrade> {
  const prompt = `A medical student explained a word from memory. Score two separate things. Wording, spelling and length don't matter.

WORD: ${args.word}
DEFINITION: ${args.definition}
${args.myMeaning ? `STUDENT'S SAVED NOTE (may be incomplete or wrong; the DEFINITION is the standard): ${args.myMeaning}` : ""}
ANSWER: """${args.answer.slice(0, 800)}"""
${args.addition ? `ADDED WHEN ASKED WHAT THE WORD ITSELF MEANS: """${args.addition.slice(0, 400)}"""
Judge ANSWER and this addition together as one answer.` : ""}

"meaning": does the answer say what the word IS? Give credit only for what is stated. A cause, mechanism or effect does not count as the meaning, even when it is correct: score below 40 if that is all they gave.
"concept": how correct are the causes, mechanism, effects or clinical links they gave? Score what they said, not what they left out. Lower it for wrong facts. Use null if they gave none; a bare definition is a complete answer.
70+ means they know it.

Return {
  "meaning": 0-100,
  "meaningNote": "<one short sentence: what was right or missing about the meaning>",
  "concept": 0-100 or null,
  "conceptNote": "<one or two short sentences: what they connected correctly, and a correction for any wrong detail; empty if null>"
}`;
  return cleanExplainGrade(await askJSON<unknown>(prompt, 400));
}

/** What a student's own meaning describes: the word itself, or only a cause or effect of it. */
export async function classifyMeaning(args: { word: string; definition: string; myMeaning: string }): Promise<unknown> {
  const prompt = `A medical student wrote their own meaning for a word they are saving. Decide what it describes.

WORD: ${args.word}
DEFINITION: ${args.definition}
STUDENT'S MEANING: """${args.myMeaning.slice(0, 500)}"""

Return { "kind": "meaning" | "cause" | "effect" | "wrong" }
"meaning": it says what the word is, even loosely, partly, or through a picture or analogy. Also use this when it gives the meaning plus causes or effects, and whenever you are unsure.
"cause": it gives only something that leads to it, not what it is.
"effect": it gives only what it leads to, not what it is.
"wrong": it contradicts the definition.`;
  return (await askJSON<{ kind?: unknown }>(prompt, 60)).kind;
}
