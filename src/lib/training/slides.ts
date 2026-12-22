// Turns a lecture PDF into clean per-slide text: slide titles and bullets kept, repeated footers and page
// numbers dropped, and slides with pictures or charts flagged (their content isn't in the text).
// Pure functions only: safe to import from client components. Reading the PDF itself is in slides-pdf.ts.
import type { LectureSection } from "./ai";

export interface Slide {
  /** 1-based page number in the PDF. */
  n: number;
  title: string;
  /** Lines after the title. Bullets start with "• ". */
  body: string[];
  /** The slide has a picture, chart or diagram. */
  visual: boolean;
}

const BULLET = /^\s*([•●▪■◦○‣∙·]\s*|[-–*]\s+|\d+[.)]\s+)/;
const SOURCE = /^(source|image credit|adapted from)/i;
// A line ending in one of these finished its sentence (but not "no." or "vol." inside a citation).
const ENDS = /(?<!\b(?:no|vol|pp|al|vs|e\.g|i\.e))[.?!:;]["”’)]?$/i;

/** Pure part of readSlides, for testing. */
export function cleanSlides(pages: { n: number; text: string; images: number }[]): Slide[] {
  const lines = pages.map((p) => p.text.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean));
  // Footers and headers repeat on many slides, sometimes with a changing number or tail. Key on the start.
  const key = (l: string) => l.toLowerCase().replace(/[^a-z]/g, "").slice(0, 14);
  const seen = new Map<string, number>();
  for (const ls of lines) for (const k of new Set(ls.map(key))) if (k.length >= 8) seen.set(k, (seen.get(k) ?? 0) + 1);
  const repeated = new Set([...seen].filter(([, c]) => pages.length >= 4 && c >= Math.max(3, pages.length * 0.3)).map(([k]) => k));

  return pages.map((p, i) => {
    const kept = lines[i].filter((l) => !repeated.has(key(l)) && !/^\d{1,3}$/.test(l));
    // Re-join lines that a text box wrapped. A new line starts at a bullet, a source, or after a finished sentence;
    // a line that starts in lower case always continues the one before.
    const chunks: string[] = [];
    let titleWrapped = false;
    for (const l of kept) {
      const prev = chunks[chunks.length - 1];
      // The first line is usually the slide title: it ends there unless the next line carries on in lower case.
      const afterTitle = chunks.length === 1 && !titleWrapped && !SOURCE.test(prev) && !prev.startsWith("• ");
      const fresh = !prev || BULLET.test(l) || SOURCE.test(l) || ((ENDS.test(prev) || afterTitle) && !/^[a-z]/.test(l));
      if (fresh) chunks.push(BULLET.test(l) ? `• ${l.replace(BULLET, "")}` : l);
      else {
        if (chunks.length === 1) titleWrapped = true;
        chunks[chunks.length - 1] = `${prev} ${l}`;
      }
    }
    // The title is the first short line that isn't a bullet or a credit.
    const ti = chunks.findIndex((c) => !c.startsWith("• ") && !SOURCE.test(c) && c.split(" ").length <= 14);
    const title = ti >= 0 ? chunks[ti].replace(/[:.]$/, "") : "";
    const body = chunks.filter((_, j) => j !== ti);
    return { n: p.n, title, body, visual: p.images > 0 };
  });
}

export function slideText(s: Slide): string {
  return [s.title ? `## ${s.title}` : "", ...s.body].filter(Boolean).join("\n");
}

export const slideWords = (s: Slide) => slideText(s).split(/\s+/).filter(Boolean).length;

/** The section text the AI sees: says which slides have pictures it can't see, so it won't ask about them. */
export function sectionForAI(s: LectureSection): LectureSection {
  if (!s.visual?.length) return s;
  const list = s.visual.join(", ");
  return {
    ...s,
    text: `${s.text}\n\n[Note: slide${s.visual.length > 1 ? "s" : ""} ${list} also show${s.visual.length > 1 ? "" : "s"} a picture, chart or diagram that is not in this text. Do not ask about, or expect answers to include, anything only that picture shows; stick to the text above.]`,
  };
}

