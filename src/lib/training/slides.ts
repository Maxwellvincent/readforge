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

export interface TextItem {
  str: string;
  x: number;
  /** Baseline, measured up from the bottom of the page (PDF coordinates). */
  y: number;
  w: number;
  size: number;
}

/** Items into lines, top to bottom. Items on the same baseline far apart become cells joined by " | ". */
function toLines(items: TextItem[]): { y: number; text: string; cells: number }[] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: TextItem[][] = [];
  for (const it of sorted) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row[0].y - it.y) <= Math.max(2, Math.min(row[0].size, it.size) * 0.45)) row.push(it);
    else rows.push([it]);
  }
  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    let text = "";
    let cells = 1;
    let end = -Infinity;
    for (const it of row) {
      const gap = it.x - end;
      if (text && gap > it.size * 2.2) {
        text += " | ";
        cells++;
      } else if (text && gap > it.size * 0.15 && !text.endsWith(" ") && !it.str.startsWith(" ")) text += " ";
      text += it.str;
      end = it.x + it.w;
    }
    return { y: row[0].y, text: text.replace(/\s+/g, " ").trim(), cells };
  });
}

/**
 * Lay a slide's text out in reading order with a recursive XY cut: split the slide at the widest empty
 * horizontal band (separate blocks, table rows), else at the widest empty vertical band (side-by-side columns),
 * and read each part in turn, top to bottom and left to right. So a two-column slide reads one column at a time
 * and a table reads row by row, instead of in the PDF's own, often jumbled, order.
 */
export function layoutLines(items: TextItem[], pageWidth: number): string[] {
  void pageWidth;
  return xyCut(items, 0);
}

function median(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? 10;
}

function widestGap(spans: [number, number][]): { at: number; size: number } | null {
  const sorted = [...spans].sort((a, b) => a[0] - b[0]);
  let reach = sorted[0]?.[1] ?? 0;
  let best: { at: number; size: number } | null = null;
  for (const [a, b] of sorted.slice(1)) {
    if (a > reach && (!best || a - reach > best.size)) best = { at: (a + reach) / 2, size: a - reach };
    reach = Math.max(reach, b);
  }
  return best;
}

/** Marks the first line of each separate block, so lines from different blocks are never run together. */
export const BLOCK = "\u2063";
const leaf = (items: TextItem[]) => toLines(items).map((l, i) => (i === 0 ? BLOCK + l.text : l.text));

function xyCut(items: TextItem[], depth: number): string[] {
  if (items.length <= 1 || depth > 12) return leaf(items);
  const size = median(items.map((i) => i.size));
  // Vertical extent of each item, top-down (PDF y grows upwards, so use -y).
  const h = widestGap(items.map((i) => [-(i.y + i.size * 0.8), -(i.y - i.size * 0.25)] as [number, number]));
  if (h && h.size > size * 0.35) {
    const above = items.filter((i) => -i.y < h.at);
    const below = items.filter((i) => -i.y >= h.at);
    if (above.length && below.length) return [...xyCut(above, depth + 1), ...xyCut(below, depth + 1)];
  }
  const v = widestGap(items.map((i) => [i.x, i.x + i.w] as [number, number]));
  if (v && v.size > size * 1.2) {
    const left = items.filter((i) => i.x < v.at);
    const right = items.filter((i) => i.x >= v.at);
    if (left.length && right.length) return [...xyCut(left, depth + 1), ...xyCut(right, depth + 1)];
  }
  return leaf(items);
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
    const kept = lines[i].filter((l) => !repeated.has(key(l)) && !/^\d{1,3}$/.test(l.replace(BLOCK, "")));
    // Re-join lines that a text box wrapped. A new line starts at a bullet, a source, or after a finished sentence;
    // a line that starts in lower case always continues the one before.
    const chunks: string[] = [];
    let titleWrapped = false;
    for (const raw of kept) {
      const block = raw.startsWith(BLOCK);
      const l = block ? raw.slice(BLOCK.length) : raw;
      if (!l) continue;
      const prev = chunks[chunks.length - 1];
      // The first line is usually the slide title: it ends there unless the next line carries on in lower case.
      const afterTitle = chunks.length === 1 && !titleWrapped && !SOURCE.test(prev) && !prev.startsWith("• ");
      const isRow = l.includes(" | ");
      const fresh =
        !prev || block || BULLET.test(l) || SOURCE.test(l) || isRow || prev.includes(" | ") || ((ENDS.test(prev) || afterTitle) && !/^[a-z]/.test(l));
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

