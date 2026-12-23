// AI help on a StatPearls review: what to look for at your stage, and a quiz on
// the sections you've read. Both are checked against the review's own text.
import { askJSON } from "@/lib/training/ai";
import { CHOICE_RULES, answerIndex, choiceList, questionList, relabelExplanation, repetitiveChoices } from "@/lib/levels/normalize";
import { sectionText } from "@/lib/articleSections";
import { focusSections, type Stage } from "@/lib/reviewFocus";
import type { GuidePoint } from "@/lib/statpearlsProgress";
import type { Article, ArticleSection } from "@/types";

const BUDGET = 14_000;
const flat = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Every section gets a fair share of the prompt; short ones leave room for long ones. */
export function shareText(sections: ArticleSection[], budget = BUDGET): { title: string; text: string }[] {
  const texts = sections.map((s) => ({ title: s.title, text: sectionText(s) }));
  let left = budget;
  const byLength = [...texts].sort((a, b) => a.text.length - b.text.length);
  byLength.forEach((t, i) => {
    const share = Math.floor(left / (byLength.length - i));
    if (t.text.length > share) t.text = t.text.slice(0, share).replace(/\s+\S*$/, "");
    left -= t.text.length;
  });
  return texts.filter((t) => t.text);
}

const listing = (parts: { title: string; text: string }[]) => parts.map((p) => `## ${p.title}\n${p.text}`).join("\n\n");

const STAGE_NOTE: Record<Stage, string> = {
  M1: "a first-year medical student learning normal structure, function and basic mechanisms",
  M2: "a second-year medical student preparing for USMLE Step 1, who may not have been taught this disease yet",
  M3: "a third-year medical student on clinical rotations preparing for USMLE Step 2 CK",
  M4: "a fourth-year medical student preparing for residency",
  Resident: "a resident physician",
};

export async function buildGuide(article: Article, stage: Stage): Promise<GuidePoint[]> {
  const all = article.sections ?? [];
  const focus = new Set(focusSections(all.map((s) => s.title), stage));
  const parts = shareText(all.filter((s) => focus.has(s.title)));
  const raw = await askJSON<unknown>(
    `Pick the key topics to look for in this StatPearls review of "${article.title}" for ${STAGE_NOTE[stage]}.

${listing(parts)}

Choose 4 to 6, the ones that matter most at this stage, spread across the sections, in reading order. Prefer how one thing causes another over lists and statistics. Use only what the text says.
Return: { "points": [{
  "topic": "<2-6 words>",
  "lookFor": "<one short question the reader should be able to answer after reading. Don't give the answer>",
  "section": "<exact section heading it is in>",
  "quote": "<5-12 consecutive words copied exactly from that section, where the answer is>"
}] }`,
    1500
  );
  const o = raw as { points?: unknown };
  const list = (Array.isArray(raw) ? raw : Array.isArray(o?.points) ? o.points : []) as Record<string, unknown>[];
  return list
    .flatMap((p) => {
      const part = parts.find((x) => flat(x.title) === flat(String(p?.section ?? "")));
      const quote = flat(String(p?.quote ?? ""));
      const topic = String(p?.topic ?? "").trim().slice(0, 80);
      const lookFor = String(p?.lookFor ?? "").trim().slice(0, 240);
      // Keep only points whose quote really is in that section.
      if (!part || !topic || !lookFor || quote.split(" ").length < 3 || !flat(part.text).includes(quote)) return [];
      return [{ topic, lookFor, section: part.title }];
    })
    .slice(0, 6);
}

export interface ReviewQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  type: string;
  section: string;
}

const TYPES = new Set(["main-idea", "detail", "inference"]);

export const quizLength = (sections: number) => Math.min(10, Math.max(5, sections + 2));

/** A quiz on exactly these sections. */
export async function buildQuiz(title: string, sections: ArticleSection[]): Promise<ReviewQuestion[]> {
  const parts = shareText(sections);
  const count = quizLength(parts.length);
  const raw = await askJSON<unknown>(
    `Write ${count} multiple-choice questions checking what a medical student understood from the parts of a StatPearls review of "${title}" they have just read.

${listing(parts)}

Rules:
- Every question must be answerable from the text above alone. Never test anything it doesn't say.
- Spread the questions across the sections${parts.length > 1 ? `; every section gets at least one if there is room` : ""}.
- Mix: "main-idea" (the point of a section), "detail" (something stated), "inference" (what follows from it, such as why one thing leads to another). At least a third "inference".
- Don't say "the passage" or "the author"; ask about the medicine.
${CHOICE_RULES}

Return: { "questions": [{
  "section": "<exact section heading>",
  "type": "main-idea" | "detail" | "inference",
  "question": "...",
  "choices": ["...", "...", "...", "..."],
  "answer": <0-3>,
  "explanation": "<1-2 sentences: why it's right, from the text>"
}] }`,
    4000
  );
  return questionList(raw).flatMap((q) => {
    const options = choiceList(q.choices ?? q.options);
    const question = String(q.question ?? q.stem ?? "").trim();
    if (!options || !question || repetitiveChoices(options)) return [];
    const correct = answerIndex(q, options);
    if (correct === null) return [];
    // Only sections that were read may be tested; an unknown heading is untrustworthy.
    const section =
      parts.length === 1 ? parts[0].title : parts.find((p) => flat(p.title) === flat(String(q.section ?? "")))?.title;
    if (!section) return [];
    const order = options.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    return [{
      question,
      options: order.map((i) => options[i]),
      correctIndex: order.indexOf(correct),
      explanation: relabelExplanation(String(q.explanation ?? ""), order),
      type: TYPES.has(String(q.type)) ? String(q.type) : "detail",
      section,
    }];
  });
}
