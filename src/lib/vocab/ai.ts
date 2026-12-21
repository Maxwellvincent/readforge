import { askJSON } from "@/lib/training/ai";

export interface WordInfo {
  word: string; // dictionary form
  partOfSpeech: string;
  definition: string; // short, plain
  roots: { part: string; meaning: string; origin: string }[]; // origin: Latin, Greek, Old English...
  etymology: string;
  example: string;
  clozes: string[]; // new sentences with the word replaced by ____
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
  "clozes": ["<two NEW sentences that use the word, with the word replaced by ____>"]
}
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
  };
}

export interface WordGrade {
  score: number; // 0-100
  feedback: string;
}

export async function gradeWord(args: {
  kind: "explain" | "use";
  word: string;
  definition: string;
  myMeaning?: string;
  answer: string;
}): Promise<WordGrade> {
  const task =
    args.kind === "explain"
      ? "The student explained what the word means from memory. Judge whether the meaning is right; wording and length don't matter."
      : "The student wrote their own sentence using the word. Judge whether the word is used with the correct meaning and grammar.";
  const prompt = `${task}

WORD: ${args.word}
DEFINITION: ${args.definition}
${args.myMeaning ? `STUDENT'S SAVED MEANING: ${args.myMeaning}` : ""}
ANSWER: """${args.answer.slice(0, 800)}"""

Return { "score": 0-100, "feedback": "<one or two short sentences; if wrong, say what the word actually means>" }
70+ means they know it.`;
  const g = await askJSON<WordGrade>(prompt, 300);
  return { score: Math.max(0, Math.min(100, Number(g.score) || 0)), feedback: g.feedback ?? "" };
}
