import Anthropic from "@anthropic-ai/sdk";
import type { IdeaUnit } from "./passages";
import type { ErrorTag, SkillId } from "./skills";

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6";

const COACH = `You are a reading-comprehension coach for a medical student.
You measure reading skills, not medical knowledge. Be accurate and strict but kind.
When a wrong answer comes from missing background knowledge rather than misreading, say so (tag K).
Error tags: K = knowledge gap, C = concept mixed up, M = mechanism / causal chain wrong (right pieces, wrong order or wrong links), R = reading (missed or misread what the text said).
Always respond with valid JSON only, no markdown fences.`;

async function askJSON<T>(prompt: string, maxTokens = 2048): Promise<T> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    system: COACH,
    messages: [{ role: "user", content: prompt }],
  });
  const raw = response.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("");
  const match = raw.match(/[[{][\s\S]*[\]}]/);
  if (!match) throw new Error("Model returned no JSON");
  return JSON.parse(match[0]) as T;
}

// ── Recall grading (free recall, cued recall, reconstruction, 24h) ──

export type UnitStatus = "hit" | "partial" | "miss" | "wrong";

export interface RecallGrade {
  units: { id: string; status: UnitStatus; note: string }[];
  score: number; // 0–100, hit = 1, partial = 0.5
  mainIdea: number; // 0–100
  causalSequencing: number; // 0–100
  synthesis: number; // 0–100: organised into one coherent explanation?
  chainErrors: string[]; // e.g. "Linked sediment trapping to salt build-up (separate mechanisms)"
  errorTags: ErrorTag[];
  feedback: string;
}

export async function gradeRecall(args: {
  sourceText: string;
  ideaUnits: IdeaUnit[];
  chains?: string[];
  answer: string;
  kind: "free" | "cued" | "reconstruction" | "delayed";
}): Promise<RecallGrade> {
  const prompt = `Grade this ${args.kind} recall of a passage against its idea units.

PASSAGE:
${args.sourceText.slice(0, 6000)}

IDEA UNITS:
${args.ideaUnits.map((u) => `${u.id} [${u.kind}]: ${u.text}`).join("\n")}
${args.chains?.length ? `\nCORRECT CAUSAL CHAINS:\n${args.chains.join("\n")}` : ""}

STUDENT ANSWER:
"""${args.answer.slice(0, 4000)}"""

For each idea unit decide: "hit" (clearly stated), "partial" (gist but incomplete), "miss" (absent), "wrong" (stated incorrectly, e.g. pieces linked in the wrong causal order).
Look hard for chain errors: correct pieces combined into a wrong pathway, or two separate mechanisms merged.

Return:
{
  "units": [{ "id": "u1", "status": "hit", "note": "<short>" }],
  "mainIdea": <0-100>,
  "causalSequencing": <0-100, how correctly cause→effect links were ordered; 0 if no causal links attempted>,
  "synthesis": <0-100, how well pieces were organised into one explanation>,
  "chainErrors": ["<plain description>"],
  "errorTags": ["M"],
  "feedback": "<2-3 sentences: what was strong, what to fix next>"
}`;
  const g = await askJSON<Omit<RecallGrade, "score">>(prompt);
  const pts = g.units.reduce(
    (s, u) => s + (u.status === "hit" ? 1 : u.status === "partial" ? 0.5 : 0),
    0
  );
  const score = Math.round((pts / Math.max(1, args.ideaUnits.length)) * 100);
  return { ...g, score, errorTags: dedupeTags(g.errorTags) };
}

// ── Lecture chunking + 7-level ladder ──

export interface LectureSection {
  title: string;
  text: string;
}

export async function chunkLecture(text: string): Promise<LectureSection[]> {
  const prompt = `Split this lecture text into conceptually related sections (not arbitrary slides).
Each section should be one idea a student can read in 1-3 minutes (roughly 80-300 words).
Keep the ORIGINAL wording; do not simplify or summarise. Drop slide numbers, headers/footers and references.
Return at most 12 sections.

LECTURE:
${text.slice(0, 30000)}

Return: [{ "title": "<short topic name>", "text": "<original text of the section>" }]`;
  return askJSON<LectureSection[]>(prompt, 8000);
}

export interface LadderItem {
  skill: SkillId;
  question: string;
  expected: string;
  hints: string[]; // [gentle cue, stronger cue]
}

export interface Ladder {
  items: LadderItem[];
  ideaUnits: IdeaUnit[];
}

export async function buildLadder(section: LectureSection): Promise<Ladder> {
  const prompt = `Build a 7-level comprehension ladder for this lecture section.

SECTION "${section.title}":
${section.text}

Levels, in order (use these exact skill ids):
1 literal: "What is this telling you, in your own words?"
2 semantic: what a key term or phrase means in this context
3 relationships: identify trigger/stimulus, the responding structure and the effect (or the key relationship)
4 mechanism: why does A cause B?
5 inference: predict what happens if a variable changes in the opposite direction or is removed
6 transfer: apply to a new clinical or real-world scenario not in the text
7 reconstruction: "Close the text. Explain the whole thing from memory."

Hints must not give away the answer: hint 1 is a gentle pointer to where to look, hint 2 is a stronger cue (e.g. first step of the chain).
Also extract 4-8 idea units for grading closed-book reconstruction.

Return:
{
  "items": [{ "skill": "literal", "question": "...", "expected": "<model answer>", "hints": ["...", "..."] }],
  "ideaUnits": [{ "id": "u1", "kind": "main" | "fact" | "cause", "text": "..." }]
}`;
  return askJSON<Ladder>(prompt, 4000);
}

export interface AnswerGrade {
  score: number; // 0–100
  verdict: "correct" | "partial" | "incorrect";
  feedback: string;
  errorTags: ErrorTag[];
}

export async function gradeAnswer(args: {
  skill: SkillId;
  question: string;
  expected: string;
  answer: string;
  context: string;
}): Promise<AnswerGrade> {
  const prompt = `Grade the student's answer for the "${args.skill}" step.

CONTEXT:
${args.context.slice(0, 4000)}

QUESTION: ${args.question}
MODEL ANSWER: ${args.expected}
STUDENT ANSWER: """${args.answer.slice(0, 2000)}"""

Grade meaning, not wording. Plain-English paraphrase is fine.
Return: { "score": <0-100>, "verdict": "correct" | "partial" | "incorrect", "feedback": "<1-2 sentences>", "errorTags": [] }`;
  const g = await askJSON<AnswerGrade>(prompt, 800);
  return { ...g, errorTags: dedupeTags(g.errorTags) };
}

// ── Clinical vignette efficiency ──

export interface Vignette {
  topic: string;
  primer: string; // the knowledge needed, so we measure reading not recall
  sentences: string[];
  leadIn: string;
  choices: string[];
  answer: number;
  relevant: number[]; // indices into sentences that matter for THIS question
  oneLiner: string; // model compression
  explanation: string;
}

export async function generateVignette(args: {
  level: number; // 1–5: controls length & distractor load
  topic?: string;
}): Promise<Vignette> {
  const sentenceCount = 4 + args.level * 2; // 6 .. 14
  const prompt = `Write one original USMLE/IMCQ-style clinical vignette for reading-efficiency training.

Difficulty level ${args.level}/5: about ${sentenceCount} sentences in the stem, with more irrelevant-but-realistic details (vitals, meds, social history) at higher levels.
${args.topic ? `Topic: ${args.topic}` : "Pick a common, high-yield topic."}
The knowledge needed should be standard and given in the primer, so the test measures reading, filtering and question interpretation, not memory.
Only a minority of sentences should be needed to answer.

Return:
{
  "topic": "<short>",
  "primer": "<2-3 sentence summary of the knowledge needed, e.g. what CAGE stands for>",
  "sentences": ["<stem sentence 1>", "..."],
  "leadIn": "<the question being asked>",
  "choices": ["A text", "B text", "C text", "D text", "E text"],
  "answer": <index 0-4>,
  "relevant": [<indices of sentences needed>],
  "oneLiner": "<the stem compressed to one sentence of what matters>",
  "explanation": "<why the answer is right and which details were noise>"
}`;
  return askJSON<Vignette>(prompt, 3000);
}

export async function gradeCompression(args: {
  vignette: Vignette;
  oneLiner: string;
  task: string; // student's restatement of what the question asks
}): Promise<{ score: number; taskScore: number; feedback: string }> {
  const prompt = `A student read the question first, restated what it asks, then compressed the clinical vignette into one sentence.

STEM: ${args.vignette.sentences.join(" ")}
QUESTION: ${args.vignette.leadIn}
MODEL ONE-LINER: ${args.vignette.oneLiner}
STUDENT RESTATEMENT OF THE TASK: """${args.task.slice(0, 300)}"""
STUDENT ONE-LINER: """${args.oneLiner.slice(0, 600)}"""

score (0-100): does the one-liner keep exactly what matters for the question and drop the noise?
taskScore (0-100): did the restatement capture what the question is really asking?
Return: { "score": <0-100>, "taskScore": <0-100>, "feedback": "<1-2 sentences>" }`;
  return askJSON(prompt, 500);
}

function dedupeTags(tags: unknown): ErrorTag[] {
  if (!Array.isArray(tags)) return [];
  const ok = new Set(["K", "C", "M", "R"]);
  return [...new Set(tags.filter((t): t is ErrorTag => typeof t === "string" && ok.has(t)))];
}
