// Real passages for Level Up and placement: classic fiction, papers and articles
// on your interests, and your own books. Every passage carries where it came from.
import { listArchive, readableOnly } from "@/lib/articleArchive";
import { getChapter, listBooks } from "@/lib/books/store";
import { articleText, shuffle } from "@/lib/training/fresh";
import { searchPapers } from "@/lib/training/pubmed";
import { getInterests } from "@/lib/training/store";
import { wordCount } from "@/lib/training/skills";
import { SKILL_BY_ID, type LevelSkillId } from "./skills";

export interface PassageSource {
  kind: "book" | "your-book" | "paper" | "article" | "test";
  title: string;
  author?: string;
  /** Journal, outlet, or "Project Gutenberg" */
  name: string;
  url?: string;
  date?: string;
  /** Something to know before reading it. */
  note?: string;
}

export interface RealPassage {
  key: string;
  text: string;
  source: PassageSource;
}

interface Classic {
  id: number;
  nonfiction?: boolean;
  note?: string;
}

/**
 * Public-domain fiction and essays on Project Gutenberg. Title and author shown
 * to you are read from the book file itself, so a wrong id here can't mislabel a passage.
 */
const CLASSICS: Classic[] = [
  { id: 1342 }, { id: 158 }, { id: 84 }, { id: 98 }, { id: 1400 }, { id: 2701 }, { id: 64317 }, { id: 174 },
  { id: 345 }, { id: 1661 }, { id: 1260 }, { id: 768 }, { id: 2554 }, { id: 28054 }, { id: 5200 }, { id: 43 },
  { id: 219 }, { id: 145 }, { id: 1952 }, { id: 2814 }, { id: 76 }, { id: 25344 }, { id: 160 }, { id: 35 },
  { id: 36 }, { id: 1184 }, { id: 514 }, { id: 541 }, { id: 4217 }, { id: 1399 },
  { id: 1080, nonfiction: true }, { id: 205, nonfiction: true }, { id: 1228, nonfiction: true }, { id: 3600, nonfiction: true },
];

const DATED = "A historical text. Judge how it argues; its medicine is out of date.";

/** Public-domain books that argue a case, across subjects, for the reasoning skills. */
const ARGUMENTS: Classic[] = [
  // Law and politics
  { id: 34901 }, { id: 3420 }, { id: 1404 }, { id: 7370 }, { id: 408 }, { id: 6456 },
  // Philosophy
  { id: 11224 }, { id: 9662 }, { id: 5116 }, { id: 5827 }, { id: 852 },
  // Science and medicine
  { id: 1228 }, { id: 2700, note: DATED }, { id: 12439, note: DATED },
  // Literary criticism
  { id: 57795 }, { id: 64457 }, { id: 5429 }, { id: 5428 },
];

/** Words per passage by difficulty (1-5). */
export function targetWords(difficulty: number) {
  return difficulty <= 2 ? 120 : difficulty <= 4 ? 200 : 300;
}

/** A run of whole sentences (whole paragraphs when possible) of about `target` words, starting at `from` (0-1) of the text. */
export function cutPassage(text: string, target: number, from = Math.random()): string | null {
  let paras = text
    .replace(/\r/g, "")
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => wordCount(p) >= 12 && !/^(chapter|book|part|section)\b/i.test(p) && !/^[A-Z0-9 .,'’:;-]+$/.test(p));
  let join = "\n\n";
  if (paras.length < 3) {
    // One long block (common for scraped articles): work in sentences instead.
    paras = (text.replace(/\s+/g, " ").match(/[^.!?]+[.!?]+["'’”)\]]*\s*/g) ?? []).map((x) => x.trim());
    join = " ";
    if (paras.length < 4) return null;
  }
  const start = Math.floor(from * Math.max(1, paras.length - 8));
  let out = "";
  for (let i = start; i < paras.length; i++) {
    const p = paras[i];
    if (wordCount(out) + wordCount(p) <= target * 1.3) {
      out += (out ? join : "") + p;
    } else {
      // Finish with whole sentences from this paragraph.
      let tail = "";
      for (const sent of p.match(/[^.!?]+[.!?]+["'’”)\]]*\s*/g) ?? []) {
        if (wordCount(out) + wordCount(tail + sent) > target * 1.3) break;
        tail += sent;
      }
      if (tail.trim()) out += (out ? join : "") + tail.trim();
      break;
    }
    if (wordCount(out) >= target * 0.8) break;
  }
  out = out.trim();
  return wordCount(out) >= Math.min(80, target * 0.6) ? out : null;
}

async function timed<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

// Book files are big; keep the last few per server instance.
const bookCache = new Map<number, { title: string; author: string; body: string }>();

async function gutenberg(id: number) {
  const hit = bookCache.get(id);
  if (hit) return hit;
  const raw = await fetch(`https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`, { signal: AbortSignal.timeout(8000) }).then((r) =>
    r.ok ? r.text() : ""
  );
  const title = raw.match(/^Title:\s*(.+)$/m)?.[1]?.trim();
  const author = raw.match(/^Author:\s*(.+)$/m)?.[1]?.trim();
  const startAt = raw.search(/\*\*\* ?START OF (THE|THIS) PROJECT GUTENBERG/i);
  const endAt = raw.search(/\*\*\* ?END OF (THE|THIS) PROJECT GUTENBERG/i);
  if (!title || startAt < 0) return null;
  const body = raw.slice(raw.indexOf("\n", startAt) + 1, endAt > startAt ? endAt : undefined);
  const book = { title, author: author ?? "Unknown", body };
  if (bookCache.size > 6) bookCache.delete(bookCache.keys().next().value!);
  bookCache.set(id, book);
  return book;
}

async function classicPassage(target: number, from: Classic[], exclude: Set<string>): Promise<RealPassage | null> {
  const pool = shuffle(from);
  for (const c of pool.slice(0, 2)) {
    const book = await gutenberg(c.id).catch(() => null);
    if (!book) continue;
    // Skip the first and last 10%: prefaces, contents and endnotes.
    const text = cutPassage(book.body, target, 0.1 + Math.random() * 0.8);
    const key = `pg:${c.id}:${text?.slice(0, 40)}`;
    if (!text || exclude.has(key)) continue;
    return {
      key,
      text,
      source: { kind: "book", title: book.title, author: book.author, name: "Project Gutenberg", url: `https://www.gutenberg.org/ebooks/${c.id}`, note: c.note },
    };
  }
  return null;
}

async function yourBookPassage(uid: string, target: number): Promise<RealPassage | null> {
  const books = (await listBooks(uid)).filter((b) => b.chapters.length);
  const book = shuffle(books)[0];
  if (!book) return null;
  // Chapters you've already reached, so nothing gets spoiled.
  const upTo = Math.max(0, Math.min(book.chapters.length - 1, book.position?.chapter ?? 0));
  const n = Math.floor(Math.random() * (upTo + 1));
  const ch = await getChapter(uid, book.id, n);
  const text = ch?.text ? cutPassage(String(ch.text), target) : null;
  if (!text) return null;
  return {
    key: `book:${book.id}:${n}:${text.slice(0, 30)}`,
    text,
    source: { kind: "your-book", title: book.title, author: book.author || undefined, name: `My Books · ${ch?.title || `Chapter ${n + 1}`}` },
  };
}

async function paperPassages(interests: string[], target: number, max: number): Promise<RealPassage[]> {
  if (!interests.length) return [];
  const papers = shuffle(await searchPapers(interests, 15, 730));
  return papers
    .map((p): RealPassage | null => {
      // Abstracts are already short; keep them whole up to ~1.5x the target.
      const text = wordCount(p.abstract) <= target * 1.5 ? p.abstract : cutPassage(p.abstract, target, 0);
      if (!text || wordCount(text) < 80) return null;
      return {
        key: `pmid:${p.pmid}`,
        text,
        source: { kind: "paper", title: p.title, author: p.authors || undefined, name: p.journal || "PubMed", url: p.url, date: p.date },
      };
    })
    .filter((x): x is RealPassage => !!x)
    .slice(0, max);
}

async function articlePassages(interests: string[], target: number, max: number): Promise<RealPassage[]> {
  const words = interests.flatMap((i) => i.toLowerCase().split(/[^a-z0-9]+/)).filter((w) => w.length > 3);
  const all = readableOnly(await listArchive({ limit: 200 }));
  const matching = all.filter((a) => words.some((w) => `${a.title} ${a.excerpt}`.toLowerCase().includes(w)));
  const pool = shuffle(matching.length >= max ? matching : [...matching, ...shuffle(all)]);
  const out: RealPassage[] = [];
  for (const a of pool.slice(0, max + 2)) {
    if (out.length >= max) break;
    const full = await timed(articleText(a), 6000, null);
    const text = full ? cutPassage(full, target, 0.15 + Math.random() * 0.5) : null;
    if (text) {
      out.push({
        key: a.id,
        text,
        source: { kind: "article", title: a.title, author: a.author || undefined, name: a.source, url: a.source_url, date: a.published_at?.slice(0, 10) },
      });
    }
  }
  return out;
}

// Placement asks for one passage per skill, many at once. Fetch a small pool per
// reader and kind, and hand out distinct passages from it, instead of hitting
// PubMed and the book files a dozen times in parallel.
const pools = new Map<string, { at: number; items: Promise<RealPassage[]> }>();
const POOL_MS = 3 * 60 * 1000;

async function fetchPool(uid: string | null, kind: "literature" | "argument" | "essay" | "reading", target: number, n: number): Promise<RealPassage[]> {
  const tasks: Promise<RealPassage[]>[] = [];
  const one = (p: Promise<RealPassage | null>) => p.then((x) => (x ? [x] : []));
  if (kind === "literature") {
    if (uid) tasks.push(timed(one(yourBookPassage(uid, target)), 6000, []));
    for (let i = 0; i < Math.min(n, 4); i++) tasks.push(timed(one(classicPassage(target, CLASSICS.filter((c) => !c.nonfiction), new Set())), 10000, []));
  } else {
    const interests = uid ? await timed(getInterests(uid), 3000, [] as string[]) : [];
    tasks.push(timed(paperPassages(interests, target, Math.ceil(n / 2)), 10000, []));
    tasks.push(timed(articlePassages(interests, target, Math.ceil(n / 2)), 12000, []));
    // Tone also suits classic essays (Swift, Thoreau, Darwin, Montaigne).
    if (kind === "argument") for (let i = 0; i < 3; i++) tasks.push(timed(one(classicPassage(target, ARGUMENTS, new Set())), 10000, []));
    if (kind === "essay") for (let i = 0; i < 2; i++) tasks.push(timed(one(classicPassage(target, CLASSICS.filter((c) => c.nonfiction), new Set())), 10000, []));
  }
  const found = (await Promise.all(tasks)).flat();
  return shuffle([...new Map(found.map((p) => [p.key, p])).values()]);
}

/**
 * Up to `count` real passages suited to the skill. Returns fewer (even none)
 * when sources are slow or empty; the caller fills the gap with AI-written ones.
 */
export async function realPassages(uid: string | null, skillId: LevelSkillId, difficulty: number, count: number): Promise<RealPassage[]> {
  const skill = SKILL_BY_ID[skillId];
  if (!skill?.passage || skill.area === "clinical") return [];
  const target = targetWords(difficulty);
  const kind = skill.area === "literature" ? "literature" : skill.area === "reasoning" ? "argument" : skill.id === "purpose_tone" ? "essay" : "reading";
  const key = `${uid}:${kind}:${target}`;
  let pool = pools.get(key);
  if (!pool || Date.now() - pool.at > POOL_MS) {
    pool = { at: Date.now(), items: fetchPool(uid, kind, target, Math.max(count, 6)) };
    pools.set(key, pool);
  }
  const items = await pool.items;
  const taken = items.splice(0, count);
  if (!items.length) pools.delete(key);
  return taken;
}
