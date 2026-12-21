// Shared (client + server) helpers for turning a book's text into chapters.

export interface ChapterInput {
  title: string;
  text: string; // paragraphs separated by blank lines
}

export const MIN_CHAPTER_WORDS = 300;
export const MAX_CHAPTER_WORDS = 15000; // keeps each Firestore doc well under 1 MB

export function words(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/** Merge tiny pieces (title pages, epigraphs) forward and split very long ones. */
export function normalizeChapters(raw: ChapterInput[]): ChapterInput[] {
  const merged: ChapterInput[] = [];
  let carry: ChapterInput | null = null;
  for (const c of raw) {
    const text = c.text.trim();
    if (!text) continue;
    const cur: ChapterInput = carry ? { title: c.title || carry.title, text: `${carry.text}\n\n${text}` } : { title: c.title, text };
    if (words(cur.text) < MIN_CHAPTER_WORDS) {
      carry = cur;
      continue;
    }
    carry = null;
    merged.push(cur);
  }
  if (carry) {
    if (merged.length) merged[merged.length - 1].text += `\n\n${carry.text}`;
    else merged.push(carry);
  }

  const out: ChapterInput[] = [];
  for (const c of merged) {
    if (words(c.text) <= MAX_CHAPTER_WORDS) {
      out.push(c);
      continue;
    }
    const paras = splitLongParagraphs(c.text.split(/\n{2,}/));
    let part: string[] = [];
    let count = 0;
    let n = 1;
    for (const p of paras) {
      part.push(p);
      count += words(p);
      if (count >= MAX_CHAPTER_WORDS * 0.8) {
        out.push({ title: `${c.title} (part ${n++})`, text: part.join("\n\n") });
        part = [];
        count = 0;
      }
    }
    if (part.length) out.push({ title: n > 1 ? `${c.title} (part ${n})` : c.title, text: part.join("\n\n") });
  }
  return out.map((c, i) => ({ title: c.title?.trim() || `Chapter ${i + 1}`, text: c.text }));
}

/** PDFs have no chapter structure: use "Chapter N" headings if present, else ~4,000-word parts. */
export function chaptersFromPlainText(text: string): ChapterInput[] {
  const clean = text.replace(/\r/g, "").replace(/[ \t]+\n/g, "\n");
  const heading = /\n\s*((?:chapter|part|section)\s+(?:\d+|[ivxlc]+|one|two|three|four|five|six|seven|eight|nine|ten)\b[^\n]{0,80})\n/gi;
  const marks = [...clean.matchAll(heading)];
  if (marks.length >= 3) {
    const out: ChapterInput[] = [];
    if ((marks[0].index ?? 0) > 0) out.push({ title: "Opening", text: clean.slice(0, marks[0].index) });
    marks.forEach((m, i) => {
      const start = (m.index ?? 0) + m[0].length;
      const end = i + 1 < marks.length ? marks[i + 1].index : clean.length;
      out.push({ title: m[1].trim(), text: clean.slice(start, end) });
    });
    return normalizeChapters(out.map((c) => ({ ...c, text: paragraphs(c.text) })));
  }
  const paras = splitLongParagraphs(paragraphs(clean).split(/\n{2,}/));
  const out: ChapterInput[] = [];
  let part: string[] = [];
  let count = 0;
  for (const p of paras) {
    part.push(p);
    count += words(p);
    if (count >= 4000) {
      out.push({ title: `Part ${out.length + 1}`, text: part.join("\n\n") });
      part = [];
      count = 0;
    }
  }
  if (part.length) out.push({ title: `Part ${out.length + 1}`, text: part.join("\n\n") });
  return normalizeChapters(out);
}

/** Rejoin hard-wrapped lines into paragraphs. */
function paragraphs(text: string): string {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/-\n(?=[a-z])/g, "").replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean)
    .join("\n\n");
}

/** Break walls of text (common in PDF extraction) into ~150-word paragraphs at sentence ends. */
function splitLongParagraphs(paras: string[]): string[] {
  const out: string[] = [];
  for (const p of paras) {
    if (words(p) <= 400) {
      out.push(p);
      continue;
    }
    const sentences = p.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [p];
    let cur = "";
    for (const s of sentences) {
      cur += s;
      if (words(cur) >= 150) {
        out.push(cur.trim());
        cur = "";
      }
    }
    if (cur.trim()) out.push(cur.trim());
    // No sentence breaks at all: cut by word count.
    const last = out[out.length - 1];
    if (last && words(last) > 400) {
      out.pop();
      const ws = last.split(/\s+/);
      for (let i = 0; i < ws.length; i += 150) out.push(ws.slice(i, i + 150).join(" "));
    }
  }
  return out;
}
