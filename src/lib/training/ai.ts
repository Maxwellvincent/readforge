import { slideText, slideWords, type Slide } from "./slides";
import { extractJSON, generate, hasLLM } from "@/lib/ai/client";
import { relabelExplanation } from "@/lib/levels/normalize";
import { jumpsAhead, REASONING_RULES, trimJumps } from "./reasoning";
import { difficultyRules, drawSystem, drawTarget, drawTask } from "./step1";
import type { DiagnosticPassage, IdeaUnit } from "./passages";
import { knownIds, recapUnits, scoreRecap, type RecapRow, type RecapUnit, type UnitStatus } from "./recap";
import type { ErrorTag, SkillId } from "./skills";


const COACH = `You are a reading-comprehension coach for a medical student.
You measure reading skills, not medical knowledge. Be accurate and strict but kind.
When a wrong answer comes from missing background knowledge rather than misreading, say so (tag K).
Error tags: K = knowledge gap, C = concept mixed up, M = mechanism / causal chain wrong (right pieces, wrong order or wrong links), R = reading (missed or misread what the text said).
Always respond with valid JSON only, no markdown fences.`;

export async function askJSON<T>(prompt: string, maxTokens = 2048): Promise<T> {
  if (!hasLLM()) throw new Error("No AI provider set: add OLLAMA_API_KEY or ANTHROPIC_API_KEY.");
  let last: Awaited<ReturnType<typeof generate>> | null = null;
  // Second try: more room and a blunt reminder, for models that drift into prose.
  for (const attempt of [0, 1]) {
    last = await generate({
      system: COACH,
      prompt: attempt ? `${prompt}\n\nReply with the JSON only. No explanation, no markdown.` : prompt,
      maxTokens: attempt ? maxTokens * 2 : maxTokens,
    });
    const parsed = extractJSON<T>(last.text) ?? extractJSON<T>(last.thinking);
    if (parsed !== undefined) return parsed;
  }
  console.error("askJSON: no JSON", { stop: last?.stopReason, text: last?.text.slice(0, 500) });
  throw new Error(
    last?.stopReason === "max_tokens"
      ? "The AI ran out of room before finishing. Try again."
      : "The AI's reply couldn't be read. Try again.",
  );
}

// ── Recall grading for the Scouter (free recall, cued recall) ──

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
  kind: "free" | "cued";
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

// ── Lecture recaps and memory checks: big ideas are scored, small facts only listed (see recap.ts) ──

export interface RecapGrade {
  rows: RecapRow[];
  /** How the pieces fit together; null when there is only one big idea. */
  connection: { status: UnitStatus; note: string } | null;
  score: number; // 0–100, big ideas and their connection only
  /** Things actually said wrong, never things left out. */
  mixups: string[];
  errorTags: ErrorTag[];
  feedback: string;
}

export async function gradeRecap(args: {
  sourceText: string;
  ideaUnits: unknown;
  answer: string;
  /** Earlier answers in this section, written from memory without help. */
  earlier?: unknown;
  /** Ids of ideas those answers already got right. */
  covered?: unknown;
}): Promise<RecapGrade> {
  const units = recapUnits(args.ideaUnits);
  if (!units.length) throw new Error("This section has no ideas to grade against. Open it again to rebuild the questions.");
  const covered = knownIds(args.covered, units);
  const earlier = (Array.isArray(args.earlier) ? args.earlier : []).map(String).filter((s) => s.trim());
  const list = (us: RecapUnit[]) => us.map((u) => `${u.id}: ${u.text}`).join("\n");
  const prompt = `A student explained a passage from memory. Grade it against the ideas below.

PASSAGE:
${args.sourceText.slice(0, 6000)}

BIG IDEAS:
${list(units.filter((u) => u.importance === "big"))}

SMALL FACTS (optional, never held against the student):
${list(units.filter((u) => u.importance === "detail")) || "(none)"}
${
  earlier.length
    ? `
WHAT THE STUDENT ALREADY EXPLAINED IN EARLIER STEPS:
"""${earlier.join("\n---\n").slice(0, 4000)}"""
Already credited: ${covered.join(", ") || "none"}. The student was told NOT to repeat these. Mark a credited idea "wrong" only if the new answer contradicts it, and never mention that it wasn't repeated.
`
    : ""
}
STUDENT ANSWER:
"""${args.answer.slice(0, 4000)}"""

Grade the idea, not the wording. Short, casual answers are fine, and the answer may have been dictated, so ignore spelling, punctuation and misheard words.
For every id give a status: "hit" (the idea is there, in any words), "partial" (heading the right way but a key part is missing), "miss" (not mentioned), "wrong" (states something the passage contradicts, such as a reversed relationship).
Leaving something out is "miss", never "wrong".
"connection": do the student's answers, earlier ones included, say how the big ideas fit together? Same four statuses.
"mixups": only things the student actually stated that are wrong, each as one plain sentence saying what they wrote and what is right. Empty if nothing was wrong. Be direct: don't soften a real misunderstanding or hide it among praise.
"errorTags": only for big ideas that were missed or wrong. Never for small facts.

Return:
{
  "units": [{ "id": "u1", "status": "hit", "note": "<short; empty for a miss>" }],
  "connection": { "status": "hit", "note": "<one short sentence>" },
  "mixups": [],
  "errorTags": [],
  "feedback": "<1-2 sentences to the student: what they understood, then the one big idea to fix next. Don't list missed small facts>"
}`;
  const g = await askJSON<Record<string, unknown>>(prompt);
  if (!Array.isArray(g.units)) throw new Error("The AI's grade couldn't be read. Try again.");
  return {
    ...scoreRecap(units, g.units, g.connection, covered),
    mixups: (Array.isArray(g.mixups) ? g.mixups : []).map(String).filter(Boolean),
    errorTags: dedupeTags(g.errorTags),
    feedback: String(g.feedback ?? ""),
  };
}

// ── Fresh Scouter passage from a real article ──

export async function buildDiagnosticPassage(args: {
  id: string;
  title: string;
  text: string;
}): Promise<Omit<DiagnosticPassage, "source">> {
  const prompt = `Turn this article excerpt into a reading-recall diagnostic.

EXCERPT:
${args.text}

Rules:
- 6 or 7 idea units. Exactly one "main" (the point of the excerpt). Mark cause→effect units "cause", plain facts "fact". Each unit must be stated in the excerpt.
- 1-3 causal or logical chains written like "A → B → C", only if the excerpt has them (empty array if not).
- One open "cued" question per idea unit that points at it without giving it away.
- 4 multiple-choice "recognition" questions with 4 choices each, one clearly correct from the excerpt, distractors plausible. At least one should test the order of a chain if a chain exists.

Return:
{
  "ideaUnits": [{ "id": "u1", "kind": "main", "text": "..." }],
  "chains": ["A → B → C"],
  "cued": [{ "unitId": "u1", "question": "..." }],
  "recognition": [{ "unitId": "u2", "question": "...", "choices": ["...", "...", "...", "..."], "answer": <0-3> }]
}`;
  const g = await askJSON<Pick<DiagnosticPassage, "ideaUnits" | "chains" | "cued" | "recognition">>(prompt, 3000);
  if (!g.ideaUnits?.length || !g.cued?.length || !g.recognition?.length) {
    throw new Error("Couldn't build questions for that article. Try again.");
  }
  return {
    id: args.id,
    title: args.title,
    text: args.text,
    ideaUnits: g.ideaUnits,
    chains: g.chains ?? [],
    cued: g.cued,
    recognition: g.recognition.filter(
      (q) => Array.isArray(q.choices) && q.choices.length >= 2 && q.answer >= 0 && q.answer < q.choices.length
    ),
  };
}

// ── Lecture chunking + 7-level ladder ──

export interface LectureSection {
  title: string;
  text: string;
  /** PDF page numbers of the slides in this section (lectures uploaded as PDF since Dec 2026). */
  slides?: number[];
  /** Slides here with a picture, chart or diagram whose content is not in `text`. */
  visual?: number[];
  /** Each slide's own text, in the same order as `slides` (empty for a slide with no text). */
  parts?: string[];
}

/**
 * Group a lecture's slides into concept sections. The AI only picks which slides go together and names the
 * section; the text itself is the slides' own, so nothing gets cut or reworded.
 */
export async function chunkSlides(slides: Slide[]): Promise<LectureSection[]> {
  const listing = slides
    .map((s) => `[Slide ${s.n}]${s.visual ? " (has a picture or chart)" : ""}\n${slideText(s).slice(0, 700)}`)
    .join("\n\n");
  const prompt = `These are the slides of a lecture. Group consecutive slides into sections, one idea per section,
each about 80-400 words a student can read in 1-3 minutes. Leave out slides with no teaching content
(title page, copyright notice, objectives, reading list, references, "questions?"). At most 15 sections.

${listing.slice(0, 40000)}

Return: [{ "title": "<short topic name>", "slides": [<slide numbers, in order>] }]`;
  const byN = new Map(slides.map((s) => [s.n, s]));
  const build = (title: string, ns: number[]): LectureSection => {
    const group = ns.map((n) => byN.get(n)!).filter(Boolean);
    return {
      title: title.slice(0, 200),
      text: group.map(slideText).filter(Boolean).join("\n\n"),
      slides: group.map((g) => g.n),
      parts: group.map(slideText),
      visual: group.filter((g) => g.visual).map((g) => g.n),
    };
  };
  try {
    const raw = await askJSON<unknown>(prompt, 4000);
    let list: unknown = raw;
    if (list && typeof list === "object" && !Array.isArray(list)) {
      const o = list as Record<string, unknown>;
      const k = ["sections", "items", "data", "result", "groups"].find((x) => Array.isArray(o[x]));
      list = k ? o[k] : [o];
    }
    const used = new Set<number>();
    const out: LectureSection[] = [];
    for (const x of Array.isArray(list) ? list : []) {
      const o = (x ?? {}) as Record<string, unknown>;
      const ns = (Array.isArray(o.slides) ? o.slides : [])
        .map(Number)
        .filter((n) => byN.has(n) && !used.has(n))
        .sort((a, b) => a - b);
      ns.forEach((n) => used.add(n));
      const sec = build(String(o.title ?? o.heading ?? `Slides ${ns[0]}-${ns[ns.length - 1]}`), ns);
      if (ns.length && sec.text.split(/\s+/).length >= 15) out.push(sec);
    }
    // Trust the grouping only if it kept most of the slides with real text on them.
    const contentful = slides.filter((s) => slideWords(s) >= 15).length;
    if (out.length && used.size >= contentful * 0.6) return out.slice(0, 15);
  } catch (err) {
    console.error("chunkSlides: AI grouping failed, grouping by length", err);
  }
  // Fallback: consecutive slides until ~250 words.
  const out: LectureSection[] = [];
  let cur: Slide[] = [];
  const flush = () => {
    if (cur.length) out.push(build(cur.find((c) => c.title)?.title ?? `Slides ${cur[0].n}-${cur[cur.length - 1].n}`, cur.map((c) => c.n)));
    cur = [];
  };
  const admin = /^(copyright|(lecture |learning )?objectives|references|bibliography|reading list|book chapters|questions\??|thank you)\b/i;
  for (const s of slides) {
    if (!slideWords(s) || s.n === 1 || admin.test(s.title)) continue;
    cur.push(s);
    if (cur.reduce((n, c) => n + slideWords(c), 0) >= 250) flush();
  }
  flush();
  return out.filter((s) => s.text.split(/\s+/).length >= 15);
}

export async function chunkLecture(text: string): Promise<LectureSection[]> {
  const prompt = `Split this lecture text into conceptually related sections (not arbitrary slides).
Each section should be one idea a student can read in 1-3 minutes (roughly 80-300 words).
Keep the ORIGINAL wording; do not simplify or summarise. Drop slide numbers, headers/footers and references.
Return at most 12 sections.

LECTURE:
${text.slice(0, 30000)}

Return: [{ "title": "<short topic name>", "text": "<original text of the section>" }]`;
  try {
    const sections = sectionList(await askJSON<unknown>(prompt, 8000));
    if (sections.length) return sections;
  } catch (err) {
    console.error("chunkLecture: AI split failed, splitting by paragraphs", err);
  }
  return splitByParagraphs(text);
}

/**
 * Models don't always return a bare array: accept {"sections": [...]}, a single
 * section, and "content"/"heading" instead of "text"/"title". Drops empty sections.
 */
export function sectionList(raw: unknown): LectureSection[] {
  let list: unknown = raw;
  if (list && typeof list === "object" && !Array.isArray(list)) {
    const o = list as Record<string, unknown>;
    const key = ["sections", "items", "data", "result", "chunks"].find((k) => Array.isArray(o[k]));
    list = key ? o[key] : [o];
  }
  if (!Array.isArray(list)) return [];
  return list
    .map((x, i) => {
      const o = (x ?? {}) as Record<string, unknown>;
      const text = String(o.text ?? o.content ?? o.body ?? "").trim();
      const title = String(o.title ?? o.heading ?? o.topic ?? `Section ${i + 1}`).trim();
      return { title: title.slice(0, 200), text };
    })
    .filter((s) => s.text.split(/\s+/).length >= 15)
    .slice(0, 12);
}

/** Fallback when the AI split fails: whole paragraphs grouped into ~250-word sections. */
function splitByParagraphs(text: string): LectureSection[] {
  const paras = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const out: LectureSection[] = [];
  let cur = "";
  for (const p of paras) {
    cur = cur ? `${cur}\n\n${p}` : p;
    if (cur.split(/\s+/).length >= 250) {
      out.push({ title: `Part ${out.length + 1}`, text: cur });
      cur = "";
    }
  }
  if (cur.split(/\s+/).length >= 40 || !out.length) out.push({ title: `Part ${out.length + 1}`, text: cur });
  return out.slice(0, 12);
}

export interface LadderItem {
  skill: SkillId;
  question: string;
  expected: string;
  hints: string[]; // [gentle cue, stronger cue]
}

export interface Ladder {
  items: LadderItem[];
  ideaUnits: RecapUnit[];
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
Also extract 4-8 idea units for grading closed-book reconstruction, each marked "big" or "detail":
- "big" (2 to 4 of them): the main point, the mechanism or logic behind it, and how the pieces relate. What a student must understand to explain the topic or reason through a question about it.
- "detail": lists, names, numbers, examples and single facts. If the idea is a list or a set of levels, the logic behind it is big and its members are one detail.
"ask" is a short question that prompts the idea. It must not state or hint at the answer.

Return:
{
  "items": [{ "skill": "literal", "question": "...", "expected": "<model answer>", "hints": ["...", "..."] }],
  "ideaUnits": [{ "id": "u1", "kind": "main" | "fact" | "cause", "importance": "big" | "detail", "text": "...", "ask": "..." }]
}`;
  const l = await askJSON<Ladder>(prompt, 4000);
  return { ...l, ideaUnits: recapUnits(l.ideaUnits) };
}

export interface AnswerGrade {
  score: number; // 0–100
  verdict: "correct" | "partial" | "incorrect";
  feedback: string;
  errorTags: ErrorTag[];
  /** Ids of idea units this answer already explains, so the last step doesn't ask for them again. */
  covered: string[];
}

export async function gradeAnswer(args: {
  skill: SkillId;
  question: string;
  expected: string;
  answer: string;
  context: string;
  ideaUnits?: unknown;
}): Promise<AnswerGrade> {
  const units = recapUnits(args.ideaUnits);
  const prompt = `Grade the student's answer for the "${args.skill}" step.

CONTEXT:
${args.context.slice(0, 4000)}

QUESTION: ${args.question}
MODEL ANSWER: ${args.expected}
STUDENT ANSWER: """${args.answer.slice(0, 2000)}"""

Grade meaning, not wording. Plain-English paraphrase is fine. The answer may have been dictated, so ignore spelling, punctuation and misheard words.
${
  units.length
    ? `
IDEAS IN THE SECTION:
${units.map((u) => `${u.id}: ${u.text}`).join("\n")}
"covered": ids of the ideas the student's answer itself states correctly, in any words. Leave out ideas that are only hinted at, half right, or found only in the question. This list doesn't affect the score.
`
    : ""
}
Return: { "score": <0-100>, "verdict": "correct" | "partial" | "incorrect", "feedback": "<1-2 sentences>", "errorTags": []${units.length ? ', "covered": ["u1"]' : ""} }`;
  const g = await askJSON<AnswerGrade>(prompt, 800);
  return { ...g, errorTags: dedupeTags(g.errorTags), covered: knownIds(g.covered, units) };
}

// ── Clinical vignette efficiency ──

/** One step of the thought process: a finding the answer turns on, and what it changes. */
export interface Finding {
  sentence: number; // index into sentences
  finding: string; // the words in the stem
  term: string; // short name to look up or save
  meaning: string; // what it tells you on its own
  open: string[]; // what's still possible after this clue and the ones before it
  link: string; // what it changes, given the earlier clues
  hint: string;
}

export interface Vignette {
  topic: string;
  primer: string; // the knowledge needed, so we measure reading not recall
  sentences: string[];
  leadIn: string;
  choices: string[];
  answer: number;
  relevant: number[]; // indices into sentences that matter for THIS question
  findings: Finding[]; // one per relevant sentence, in stem order
  asks: string; // what the lead-in wants, in plain words
  diagnosis: string; // "" when the question isn't about a disease
  conclusion: string; // from the clues to the answer
  choiceNotes: string[]; // why each choice fits or doesn't, in the same order as choices
  oneLiner: string; // model compression
  explanation: string;
  /** The body system the app asked for (absent when you chose the topic). */
  system?: string;
  /** Written to be about as hard as a question this share of Step 1 examinees get right. A target, not a measurement. */
  percentRight: number;
}

/**
 * One vignette. The app chooses the body system and the kind of question in Step 1's proportions, avoiding the systems and topics you've
 * had recently (pass them in `avoid`, including the one on screen now), so questions don't repeat.
 * Answer choices are shuffled here, since models put the right answer in the same spot far too often.
 */
export async function generateVignette(args: {
  level: number; // 1–5: from the easiest Step 1 questions to the real mix (see step1.ts)
  topic?: string;
  avoidTopics?: string[];
  avoidSystems?: string[];
}): Promise<Vignette> {
  const level = Math.max(1, Math.min(5, Math.round(Number(args.level) || 1)));
  const target = drawTarget(level);
  const avoidTopics = (Array.isArray(args.avoidTopics) ? args.avoidTopics : []).map(String).filter(Boolean).slice(-40);
  const system = drawSystem(new Set((Array.isArray(args.avoidSystems) ? args.avoidSystems : []).map(String)));
  const topic = String(args.topic ?? "").trim().slice(0, 120);
  const task = drawTask(topic ? "" : system);
  const prompt = `Write one original USMLE Step 1 style clinical vignette for reading-efficiency training.

Difficulty: about ${target.percentRight}% of students taking Step 1 should get it right. ${difficultyRules(target.percentRight)}
Make it hard only through the reasoning. Never use obscure facts, trick wording, vague terms or missing information.
Case length: about ${target.words} words before the question, one fact or closely linked group of facts per sentence. Follow the usual order, leaving out what isn't needed: age and sex, setting, complaint and how long, history, examination, test results. A few realistic background details are fine; don't pad or mislead.
Give normal ranges beside any lab value a student wouldn't be expected to know.
${
  topic
    ? `The student chose the topic "${topic}". Stay within it, but pick a specific condition and angle they haven't had.`
    : `Body system: ${system}. Choose a specific condition in it that is commonly tested on Step 1, not always the most famous one. If this isn't a disease area, write a realistic scenario in it instead.`
}
The lead-in asks for ${task}.
${avoidTopics.length ? `The student has recently had these. Do NOT repeat any of them or write a near-copy:\n- ${avoidTopics.join("\n- ")}\n` : ""}The knowledge needed must be standard first- or second-year medical school material. The primer states it separately; the case itself must not explain it.
${REASONING_RULES}
Write 5 answer choices of similar length, each wrong one tempting for its own reason. Give "answer" as a 0-based index.

Return:
{
  "topic": "<short name of the specific condition and what is asked>",
  "primer": "<2-3 sentences of the knowledge needed to answer>",
  "sentences": ["<stem sentence 1>", "..."],
  "leadIn": "<the question being asked>",
  "choices": ["A text", "B text", "C text", "D text", "E text"],
  "answer": <index 0-4>,
  "asks": "<one plain sentence: what kind of answer the question wants, and so what to look for in the case. Don't give the answer away>",
  "findings": [{
    "sentence": <0-based index of the stem sentence it is in>,
    "finding": "<the finding, in the stem's words>",
    "term": "<short term a student could look up, under 50 characters>",
    "meaning": "<1-2 plain sentences: what it tells you on its own>",
    "open": ["<still possible>", "..."],
    "link": "<1-2 sentences: what it changes, given the earlier findings>",
    "hint": "<a question that nudges the student toward the meaning without stating it>"
  }],
  "diagnosis": "<the condition the case describes, or an empty string if there isn't one>",
  "conclusion": "<1-3 sentences: how the findings together lead to the answer to the question>",
  "choiceNotes": ["<for each choice, in order: 1 sentence on which finding supports it or argues against it>"],
  "oneLiner": "<the stem compressed to one sentence of what matters>",
  "explanation": "<why the answer is right and which details were noise>"
}`;
  const make = async () => normalizeVignette(await askJSON<unknown>(prompt, 5500), topic ? undefined : system, target.percentRight);
  // One more go if the case comes back unusable (no explained findings, bad answer index).
  const v = await make().catch((err) => {
    console.error("generateVignette: retrying", err);
    return make();
  });
  return jumpsAhead(v.findings, v.diagnosis).length ? { ...v, findings: await rethink(v) } : v;
}

/** The first draft named the diagnosis before the clues did. Ask for just the thought process again. */
async function rethink(v: Vignette): Promise<Finding[]> {
  try {
    const raw = await askJSON<unknown>(
      `The thought process below jumps ahead of the evidence: a step names the diagnosis, or drops the alternatives, before the findings support it. Rewrite it.

CASE:
${v.sentences.map((s, i) => `${i}. ${s}`).join("\n")}
QUESTION: ${v.leadIn}
CORRECT ANSWER: ${v.choices[v.answer]}
DIAGNOSIS: ${v.diagnosis}

DRAFT: ${JSON.stringify(v.findings)}

${REASONING_RULES}

Keep the same sentences, in order. Return: { "findings": [{ "sentence": 0, "finding": "...", "term": "...", "meaning": "...", "open": ["..."], "link": "...", "hint": "..." }] }`,
      3000
    );
    const list = Array.isArray(raw) ? raw : (raw as { findings?: unknown } | null)?.findings;
    const again = normalizeFindings(list, v.sentences.length);
    // The key lines must not change: they were chosen with the question.
    if (again.length === v.findings.length && again.every((f, i) => f.sentence === v.findings[i].sentence)) return trimJumps(again, v.diagnosis);
  } catch (err) {
    console.error("rethink: keeping the first draft", err);
  }
  return trimJumps(v.findings, v.diagnosis);
}

/** One finding per sentence, in stem order; entries without a real sentence or meaning are dropped. */
function normalizeFindings(raw: unknown, sentenceCount: number): Finding[] {
  const seen = new Set<number>();
  return (Array.isArray(raw) ? raw : [])
    .map((x) => {
      const f = (x ?? {}) as Record<string, unknown>;
      const finding = String(f.finding ?? "").trim();
      return {
        sentence: f.sentence === null || f.sentence === "" ? NaN : Number(f.sentence),
        finding,
        term: (String(f.term ?? "").trim() || finding).slice(0, 60),
        meaning: String(f.meaning ?? "").trim(),
        open: (Array.isArray(f.open) ? f.open : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 8),
        link: String(f.link ?? "").trim(),
        hint: String(f.hint ?? "").trim(),
      };
    })
    .filter((f) => {
      const ok = Number.isInteger(f.sentence) && f.sentence >= 0 && f.sentence < sentenceCount && f.finding && f.meaning && !seen.has(f.sentence);
      if (ok) seen.add(f.sentence);
      return ok;
    })
    .sort((a, b) => a.sentence - b.sentence);
}

/** Accept the shapes models return, then shuffle the choices and fix the explanation's letters to match. */
export function normalizeVignette(raw: unknown, system?: string, percentRight = 0): Vignette {
  let o = (raw ?? {}) as Record<string, unknown>;
  if (Array.isArray(raw)) o = (raw[0] ?? {}) as Record<string, unknown>;
  else if (o.vignette && typeof o.vignette === "object") o = o.vignette as Record<string, unknown>;
  const sentences = Array.isArray(o.sentences)
    ? o.sentences.map(String).filter(Boolean)
    : String(o.stem ?? "").split(/(?<=[.!?])\s+/).filter(Boolean);
  const choices = (Array.isArray(o.choices) ? o.choices : Array.isArray(o.options) ? o.options : []).map((c) =>
    String(c).replace(/^\s*\(?[A-Ea-e][).:]\s+/, "")
  );
  let answer = Number(o.answer);
  if (!Number.isInteger(answer) && typeof o.answer === "string") answer = "ABCDE".indexOf(o.answer.trim().toUpperCase().charAt(0));
  if (!sentences.length || choices.length < 2 || !(answer >= 0 && answer < choices.length)) throw new Error("The vignette came back incomplete. Try again.");
  // Fisher-Yates: order[newPosition] = originalIndex.
  const order = choices.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const notes = (Array.isArray(o.choiceNotes) ? o.choiceNotes : []).map((c) => String(c).replace(/^\s*\(?[A-Ea-e][).:]\s+/, ""));
  const findings = normalizeFindings(o.findings, sentences.length);
  if (!findings.length) throw new Error("The vignette came back without its key findings. Try again.");
  return {
    topic: String(o.topic ?? "Clinical vignette").slice(0, 160),
    system,
    percentRight,
    primer: String(o.primer ?? ""),
    sentences,
    leadIn: String(o.leadIn ?? o.question ?? ""),
    choices: order.map((i) => choices[i]),
    answer: order.indexOf(answer),
    relevant: findings.map((f) => f.sentence),
    findings,
    asks: String(o.asks ?? ""),
    diagnosis: String(o.diagnosis ?? "").trim(),
    conclusion: relabelExplanation(String(o.conclusion ?? "").trim(), order),
    // Only usable if there's one per choice; otherwise we can't tell which is which.
    choiceNotes: notes.length === choices.length ? order.map((i) => notes[i]) : [],
    oneLiner: String(o.oneLiner ?? ""),
    explanation: relabelExplanation(String(o.explanation ?? ""), order),
  };
}

export async function gradeCompression(args: {
  vignette: Vignette;
  oneLiner: string;
  task: string; // student's restatement of what the question asks, written BEFORE seeing the stem
}): Promise<{ score: number; taskScore: number; feedback: string; taskFeedback: string; compressFeedback: string }> {
  const v = args.vignette;
  const letters = "ABCDE";
  const prompt = `Grade two short things a student wrote during a timed clinical-vignette drill. Be fair and generous with brief wording.

QUESTION (lead-in): ${v.leadIn}
ANSWER CHOICES:
${v.choices.map((c, i) => `${letters[i]}. ${c}`).join("\n")}
CORRECT ANSWER: ${letters[v.answer]}. ${v.choices[v.answer]}
EXPLANATION (this is right; never contradict it): ${v.explanation}
STEM: ${v.sentences.join(" ")}
MODEL ONE-LINER: ${v.oneLiner}

1) RESTATEMENT, written after reading ONLY the question, BEFORE the stem was shown, so the student could not know any finding or number from the stem:
"""${args.task.slice(0, 300)}"""
taskScore (0-100): does it point at what the question asks for (e.g. "the diagnosis", "the drug's adverse effect", "is the screen positive")? A few words that name the right target score 85-100, even if casual. Score low only if it targets something the question doesn't ask. Never mark down for missing stem details or for brevity.

2) ONE-LINER, written after reading the stem:
"""${args.oneLiner.slice(0, 600)}"""
score (0-100): does it keep the findings that decide the CORRECT ANSWER and drop the noise? Judge against the correct answer and explanation above.

Return: { "taskScore": <0-100>, "taskFeedback": "<1 sentence on the restatement>", "score": <0-100>, "compressFeedback": "<1 sentence on the one-liner>" }`;
  const raw = await askJSON<Record<string, unknown>>(prompt, 600);
  const num = (x: unknown) => Math.max(0, Math.min(100, Math.round(Number(x) || 0)));
  const taskFeedback = String(raw.taskFeedback ?? "");
  const compressFeedback = String(raw.compressFeedback ?? raw.feedback ?? "");
  return {
    score: num(raw.score),
    taskScore: num(raw.taskScore),
    taskFeedback,
    compressFeedback,
    feedback: [taskFeedback, compressFeedback].filter(Boolean).join(" "),
  };
}

export interface MeaningGrade {
  sentence: number;
  score: number; // 0–100
  note: string;
}

/** Grade what the student says each finding means. Lines that aren't key findings are ignored. */
export async function gradeMeanings(args: {
  vignette: Vignette;
  answers: { sentence: number; text: string }[];
}): Promise<{ grades: MeaningGrade[] }> {
  const v = args.vignette;
  const items = (Array.isArray(args.answers) ? args.answers : []).flatMap((a) => {
    const f = v.findings.find((x) => x.sentence === Number(a.sentence));
    const text = String(a.text ?? "").trim();
    return f && text ? [{ f, text: text.slice(0, 500) }] : [];
  });
  if (!items.length) return { grades: [] };
  const prompt = `A medical student is learning to say what findings in a clinical case mean. Grade each answer.

CASE: ${v.sentences.join(" ")}
QUESTION: ${v.leadIn}

${items.map((it, i) => `${i + 1}. FINDING: ${it.f.finding}\nON ITS OWN: ${it.f.meaning}\nSTILL POSSIBLE AT THIS POINT: ${it.f.open.join("; ") || "not listed"}\nWITH THE EARLIER FINDINGS: ${it.f.link}\nSTUDENT: """${it.text}"""`).join("\n\n")}

Grade the idea, not the wording. 80-100: says what the finding means, or names reasonable possibilities for it, or correctly says how it narrows the case. Saying that a nonspecific finding could be several things is a good answer. 40-79: partly right, vague, or settles on one diagnosis when the finding still leaves several (say so in the note). 0-39: wrong, or only repeats the finding.
Return: { "grades": [{ "n": <finding number>, "score": <0-100>, "note": "<one short sentence: what was right, or what to fix>" }] }`;
  const raw = await askJSON<unknown>(prompt, 900);
  const o = (raw ?? {}) as Record<string, unknown>;
  const list = (Array.isArray(raw) ? raw : Array.isArray(o.grades) ? o.grades : []) as Record<string, unknown>[];
  const grades = items.map((it, i) => {
    const g = list.find((x) => Number(x?.n) === i + 1) ?? (list.length === items.length ? list[i] : undefined);
    if (!g || !Number.isFinite(Number(g.score))) throw new Error("The AI didn't grade every finding. Try again.");
    return { sentence: it.f.sentence, score: Math.max(0, Math.min(100, Math.round(Number(g.score)))), note: String(g.note ?? "") };
  });
  return { grades };
}

function dedupeTags(tags: unknown): ErrorTag[] {
  if (!Array.isArray(tags)) return [];
  const ok = new Set(["K", "C", "M", "R"]);
  return [...new Set(tags.filter((t): t is ErrorTag => typeof t === "string" && ok.has(t)))];
}
