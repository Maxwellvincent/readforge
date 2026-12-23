// Keeps the explained thought process honest: one clue at a time, with the diagnosis named only once the clues support it.
import type { Finding } from "./ai";

export const REASONING_RULES = `"findings" is the correct thought process, one step for each sentence that is needed, 2 to 5 in all, in stem order. If a needed sentence holds several findings, take them together.
Reason the way a careful clinician does, seeing only the case up to that sentence:
- "meaning" is what the finding tells you ON ITS OWN, as if you had read nothing else. A nonspecific finding stays nonspecific. Never use later findings, never name a triad or syndrome whose other parts haven't appeared yet, and never jump to the final diagnosis.
- "open" is what is still reasonably possible after this step, given only the sentences so far. Start broad: cover every organ or process that fits (fever with right upper quadrant pain leaves the gallbladder, bile ducts, liver, right kidney, pancreas and right lower lung). Shorten it only when a finding justifies it. Reuse the same wording for an item from step to step. Use 3-6 items at first; the last step may leave one.
- "link" is what this finding changes given the earlier ones: what it makes more likely, what it makes less likely, and why. For the first step, say what to look for next. Say "less likely", not "rules out", unless the finding truly makes something impossible. Weakness of the hips and thighs makes a muscle or neuromuscular junction problem more likely than a nerve one, but some nerve disorders, such as Guillain-Barré syndrome, can start there too, so nerve stays possible until another finding argues against it. The same goes for "choiceNotes", "conclusion" and "explanation".
- Name the diagnosis as the answer only at the step where the clues together support it over the alternatives.
Write for a student who has not been taught this disease yet and explain any term you use. If the question isn't about a disease (a study, a conversation), use the same steps for the possible readings of the situation. Never refer to choices by letter.`;

const core = (s: string) =>
  s
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/\b(acute|chronic|primary|secondary|severe|mild)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();

const names = (text: string, diagnosis: string) => {
  const d = core(diagnosis);
  return d.length > 3 && core(text).includes(d);
};

/** Steps that claim more than the clues so far allow. Empty means the reasoning holds up as far as code can tell. */
export function jumpsAhead(findings: Finding[], diagnosis: string): number[] {
  if (!diagnosis || findings.length < 2) return [];
  return findings.flatMap((f, i) => {
    const tooNarrow = i === 0 && f.open.length < 2;
    const tooSure = f.open.length !== 1 && names(f.meaning, diagnosis);
    return tooNarrow || tooSure ? [i] : [];
  });
}

/** Steps that claim certainty. Sometimes that's right, so this only asks for a second look. */
export const overclaims = (findings: Finding[]): number[] =>
  findings.flatMap((f, i) => (/\brul(e|es|ed|ing) out\b|\bexclud(e|es|ed|ing)\b|\b(cannot|can't|can only) be\b/i.test(`${f.meaning} ${f.link}`) ? [i] : []));

/** Last resort when a rewrite still jumps: drop the sentences that name the diagnosis too early. */
export function trimJumps(findings: Finding[], diagnosis: string): Finding[] {
  const bad = new Set(jumpsAhead(findings, diagnosis));
  return findings.map((f, i) => {
    if (!bad.has(i)) return f;
    const kept = f.meaning.split(/(?<=[.!?])\s+/).filter((s) => !names(s, diagnosis)).join(" ");
    return kept ? { ...f, meaning: kept } : f;
  });
}

/** What dropped off the list at this step. */
export function lessLikely(findings: Finding[], i: number): string[] {
  if (i === 0 || !findings[i].open.length) return [];
  const now = new Set(findings[i].open.map((x) => x.toLowerCase()));
  return findings[i - 1].open.filter((x) => !now.has(x.toLowerCase()));
}
