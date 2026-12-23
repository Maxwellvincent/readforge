// Pure helpers for speed-reading texts: how long a text must be to count, and
// cutting a passage out of a longer source. No server imports, so the page and
// the tests can use it too.

/** Below this a run is practice only: too little text to measure speed or fill a fair quiz. */
export const MIN_LEVEL_WORDS = 200;
/** Where a cut passage aims to end, and the most it may run to. */
const TARGET_WORDS = 320;
const MAX_WORDS = 420;

export const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
export const countsForLevel = (wordCount: unknown) => typeof wordCount === "number" && wordCount >= MIN_LEVEL_WORDS;

/** The next speed to aim for: about 10% up, on a 25 WPM step. */
export const nextTarget = (wpm: number) => Math.round((wpm * 1.1) / 25) * 25;

const sentenceSplitter = new Intl.Segmenter("en", { granularity: "sentence" });
const sentences = (t: string) => [...sentenceSplitter.segment(t)].map((s) => s.segment);

/**
 * The start of a text, wording unchanged, ending on a whole sentence.
 * Null when the source is too short to count.
 */
export function opening(text: string): string | null {
  const paras = text.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  const out: string[] = [];
  let n = 0;
  for (const p of paras) {
    if (n + words(p) <= MAX_WORDS) {
      out.push(p);
      n += words(p);
    } else {
      let part = "";
      for (const s of sentences(p)) {
        if (n + words(part + s) > MAX_WORDS || n + words(part) >= TARGET_WORDS) break;
        part += s;
      }
      if (part.trim()) out.push(part.trim());
      break;
    }
    if (n >= TARGET_WORDS) break;
  }
  const passage = out.join("\n\n");
  return words(passage) >= MIN_LEVEL_WORDS ? passage : null;
}

// Lists, link sections, and anything that gives the story away.
const SKIP_WIKI =
  /^(see also|references|notes|footnotes|citations|sources|bibliography|further reading|external links|works|awards|discography|filmography|plot|synopsis|story|storyline|summary|characters|cast|episodes?|volumes|chapters)\b/i;

/** Readable sections of a Wikipedia plain-text extract. The lead has an empty title. */
export function wikiSections(extract: string): { title: string; text: string }[] {
  const parts = extract.split(/^==\s*([^=\n].*?)\s*==\s*$/m);
  const out: { title: string; text: string }[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    const title = i === 0 ? "" : parts[i - 1];
    if (SKIP_WIKI.test(title)) continue;
    const text = parts[i]
      .split("\n")
      .map((l) => l.trim())
      // Drops sub-headings and list lines; prose paragraphs stay whole.
      .filter((l) => !l.startsWith("=") && words(l) >= 12)
      .join("\n\n");
    const passage = opening(text);
    // A lowercase start means a formula or list was cut off the front.
    if (passage && !/^[a-z]/.test(passage)) out.push({ title, text: passage });
  }
  return out;
}

/** Up to `max` items, taking one from each group in turn so no topic crowds out the rest. */
export function takeTurns<T extends { key: string }>(groups: T[][], max: number): T[] {
  const out = new Map<string, T>();
  const longest = Math.max(0, ...groups.map((g) => g.length));
  for (let i = 0; i < longest; i++) {
    for (const g of groups) {
      if (out.size >= max) return [...out.values()];
      if (g[i] && !out.has(g[i].key)) out.set(g[i].key, g[i]);
    }
  }
  return [...out.values()];
}
