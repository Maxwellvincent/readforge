import { adminDb } from "@/lib/firebase/admin";
import { askJSON } from "@/lib/training/ai";
import { SKILL_BY_ID, type LevelSkillId } from "@/lib/levels/skills";
import type { GrammarLesson } from "@/types";
import { answerIndex, CHOICE_RULES, choiceList, questionList, relabelExplanation } from "@/lib/levels/normalize";

/**
 * Adaptive Cambridge practice: endless questions on one lesson's idea, pitched
 * at the Level Up difficulty for its skill, and built on sentences from what
 * you have actually been reading wherever possible.
 */

export interface PracticeQuestion {
  id: string;
  sentence: string;
  question: string;
  choices: string[];
  answer: number;
  explanation: string;
  hint: string;
  source: string | null; // article title when the sentence came from your reading
  difficulty: number;
}

interface RealSentence {
  text: string;
  source: string;
}

const strip = (html: string) =>
  html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&rsquo;|&lsquo;/g, "'")
    .replace(/&quot;|&ldquo;|&rdquo;/g, '"')
    .replace(/\s+/g, " ")
    .trim();

/** Sentences long enough to say something, short enough to analyse. */
function sentencesOf(text: string, minWords: number, maxWords: number): string[] {
  return (text.match(/[^.!?]+[.!?]+(?=\s+[A-Z"“]|\s*$)/g) ?? [])
    .map((s) => s.trim())
    .filter((s) => /^[A-Z"“]/.test(s) && !/https?:|@|\|/.test(s))
    .filter((s) => {
      const n = s.split(/\s+/).length;
      return n >= minWords && n <= maxWords;
    });
}

const shuffle = <T,>(xs: T[]) => xs.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);

/** Real sentences from articles you opened recently, else from the article archive. */
export async function readingSentences(uid: string, difficulty: number, want: number): Promise<RealSentence[]> {
  const db = adminDb();
  // Short, plain sentences early on; long, layered ones once you're stronger.
  const [minW, maxW] = difficulty <= 2 ? [8, 20] : difficulty <= 3 ? [14, 30] : [20, 50];
  const logSnap = await db.collection("users").doc(uid).collection("readingLog").orderBy("at", "desc").limit(25).get();
  const ids = [...new Set(logSnap.docs.map((d) => d.get("articleId") as string | null).filter((x): x is string => !!x))].slice(0, 10);
  let docs = ids.length ? (await db.getAll(...ids.map((id) => db.collection("articles").doc(id)))).filter((d) => d.exists) : [];
  if (docs.filter((d) => String(d.get("content") ?? "").length > 1500).length < 2) {
    const more = await db.collection("articles").orderBy("published_at", "desc").limit(40).get();
    docs = docs.concat(more.docs.filter((d) => d.get("readable") === true));
  }
  const pool: RealSentence[] = [];
  for (const d of docs) {
    const content = strip(String(d.get("content") ?? ""));
    if (content.length < 800) continue;
    const title = String(d.get("title") ?? "an article").slice(0, 120);
    for (const s of shuffle(sentencesOf(content, minW, maxW)).slice(0, 3)) pool.push({ text: s, source: title });
  }
  return shuffle(pool).slice(0, want);
}

const LEVELS: Record<number, string> = {
  1: "Level 1: short, plain sentences; the answer is clear once you apply the rule; distractors are obviously different categories.",
  2: "Level 2: everyday sentences with one modifier or phrase to look past; distractors are common beginner mix-ups.",
  3: "Level 3: college-level sentences with a phrase or clause in the way; distractors are the most tempting near-misses.",
  4: "Level 4: long academic or medical sentences with embedded clauses; test the tricky cases of the rule; distractors are subtle.",
  5: "Level 5: dense MCAT CARS / journal-style sentences; layered clauses, verbals, inverted order or ironic phrasing; every distractor is plausible.",
};

export async function generatePractice(opts: {
  lesson: GrammarLesson;
  moduleTitle: string;
  skill: LevelSkillId;
  difficulty: number;
  real: RealSentence[];
  count: number;
  avoid: string[];
}): Promise<PracticeQuestion[]> {
  const { lesson, moduleTitle, skill, difficulty, real, count, avoid } = opts;
  const own = Math.max(0, count - real.length);
  const prompt = `You are a grammar and reading coach running an adaptive drill for a medical student.
Lesson: "${lesson.title}" (${moduleTitle}). Core idea: ${lesson.concept}
Lesson notes:
${lesson.explanation.slice(0, 1500)}

Level Up skill: ${SKILL_BY_ID[skill].label}. ${LEVELS[difficulty] ?? LEVELS[3]}

Write ${count} multiple-choice questions that make the student APPLY this lesson's idea to a sentence.
${real.length ? `Use these real sentences from their reading, one question each, copied exactly into "sentence" (sourceIndex = its number):
${real.map((r, i) => `${i + 1}. ${r.text}`).join("\n")}
` : ""}${own ? `Write ${own} more with your own original sentence (sourceIndex 0), on varied topics (medicine, science, history, philosophy).` : ""}
Vary the question form: identify a word/phrase/clause, say what something modifies or does, pick which version of a sentence is correct, find the key clause, or name the signal a word sends. Quote the exact words being asked about.
${CHOICE_RULES}
Keep choices short. "explanation": 1-2 sentences on why it's right and why the most tempting wrong choice is wrong. "hint": one short nudge toward the rule without giving the answer away. Choices are shuffled before display, so refer to choices by quoting their words, never by number or letter.
${avoid.length ? `Do not repeat these:\n${avoid.slice(-12).map((q) => `- ${q.slice(0, 90)}`).join("\n")}` : ""}

Return JSON: [{"sourceIndex": <0-${real.length}>, "sentence": "...", "question": "...", "choices": ["...","...","...","..."], "answer": <0-3>, "explanation": "...", "hint": "..."}]`;

  const raw = await askJSON<unknown>(prompt, 700 * count + 400);
  const stamp = Date.now().toString(36);
  return questionList(raw).flatMap((q, i) => {
    const choices = choiceList(q.choices ?? q.options);
    const answer = choices ? answerIndex(q, choices) : null;
    if (!choices || answer === null || typeof q.sentence !== "string" || typeof q.question !== "string") return [];
    const src = Number(q.sourceIndex);
    const order = shuffle([0, 1, 2, 3]);
    return [
      {
        id: `${stamp}-${i}`,
        sentence: q.sentence,
        question: q.question,
        choices: order.map((k) => choices[k]),
        answer: order.indexOf(answer),
        explanation: relabelExplanation(String(q.explanation ?? ""), order),
        hint: String(q.hint ?? ""),
        source: src >= 1 && src <= real.length ? real[src - 1].source : null,
        difficulty,
      },
    ];
  });
}
