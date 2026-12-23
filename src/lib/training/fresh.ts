import Parser from "rss-parser";
import { RSS_FEEDS, articleFromRSSItem } from "@/lib/rss";
import { extractArticleText } from "@/lib/articleText";
import { archiveArticles, listArchive, searchArchive } from "@/lib/articleArchive";
import type { Article } from "@/types";
import { wordCount } from "./skills";
import { fetchPapers, searchPapers, type PaperSummary } from "./pubmed";
import { fetchScholar, searchScholar, type ScholarPaper } from "./openalex";

const parser = new Parser({
  customFields: { item: [["content:encoded", "content:encoded"]] },
  timeout: 8000,
});

const MIN_WORDS = 160;
const TARGET_WORDS = 220;
const MAX_WORDS = 280;

export interface SourceText {
  key: string; // stable id for "already seen"
  title: string;
  text: string; // the excerpt to read
  source: { name: string; url: string };
  domain: "medical" | "nonmedical";
}

/** Something the interest feed lists and the Scouter can train on. */
export interface FeedItem {
  kind: "paper" | "article";
  key: string;
  title: string;
  source: string;
  url: string;
  date: string;
  summary: string;
  score?: number; // how well it matches your interests
  article?: Article; // full article, for articles kept in the Library
  citations?: number; // papers: times cited (OpenAlex)
  recentCitations?: number; // papers: cited this year + last year
}

export interface InterestTopic {
  interest: string;
  items: FeedItem[];
  source: "openalex" | "pubmed";
}

export function shuffle<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Cut a contiguous ~220-word excerpt that starts and ends on sentence
 * boundaries. Starts a little way in (skipping the lede) when the article
 * is long enough, so passages don't all read like intros.
 */
export function excerpt(text: string): string | null {
  const sentences = text.replace(/\s+/g, " ").match(/[^.!?]+[.!?]+["')\]]*\s*/g) ?? [];
  if (sentences.length < 4) return null;
  const total = wordCount(text);
  const startAt = total > TARGET_WORDS * 3 ? Math.min(3, Math.floor(sentences.length / 4)) : 0;
  let out = "";
  for (let i = startAt; i < sentences.length; i++) {
    const next = out + sentences[i];
    if (wordCount(next) > MAX_WORDS && wordCount(out) >= MIN_WORDS) break;
    out = next;
    if (wordCount(out) >= TARGET_WORDS) break;
  }
  out = out.trim();
  return wordCount(out) >= MIN_WORDS ? out : null;
}

async function feedArticles(feeds = RSS_FEEDS, perFeed = 15): Promise<Article[]> {
  const results = await Promise.allSettled(
    feeds.map(async (feed) => {
      const parsed = await parser.parseURL(feed.url);
      return parsed.items.slice(0, perFeed).map((item) => articleFromRSSItem(item, feed));
    })
  );
  return results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
}

// Most feeds only carry a short teaser, so fall back to the full page.
export async function articleText(a: Article): Promise<string | null> {
  if (wordCount(a.content) >= MIN_WORDS + 40) return a.content;
  try {
    const full = await extractArticleText(a.source_url, 7000);
    return full.wordCount >= MIN_WORDS + 40 ? full.text : null;
  } catch {
    return null;
  }
}

async function firstUsableArticle(candidates: Article[], exclude: string[], domain: SourceText["domain"]) {
  let tries = 0;
  for (const a of candidates) {
    if (exclude.includes(a.id) || tries >= 5) continue;
    tries++;
    const text = await articleText(a);
    const cut = text && excerpt(text);
    if (cut) {
      return { key: a.id, title: a.title, text: cut, source: { name: a.source, url: a.source_url }, domain } satisfies SourceText;
    }
  }
  return null;
}

/** A random recent article from the Library feeds (non-medical control). */
export async function pickFreshArticle(exclude: string[] = []): Promise<SourceText | null> {
  const articles = shuffle(await feedArticles(shuffle(RSS_FEEDS).slice(0, 4)));
  return firstUsableArticle(articles, exclude, "nonmedical");
}

// ── Interests ──

export function keywords(interests: string[]): string[] {
  const stop = new Set(["in", "and", "or", "the", "of", "for", "on", "at", "to", "a", "an", "with", "play"]);
  return [...new Set(interests.flatMap((i) => i.toLowerCase().split(/[^a-z0-9]+/)).filter((w) => w.length > 1 && !stop.has(w)))];
}

function matchesInterests(a: Article, words: string[]): number {
  const hay = `${a.title} ${a.excerpt}`.toLowerCase();
  return words.filter((w) => new RegExp(`\\b${w}\\b`).test(hay)).length;
}

function paperToSource(p: PaperSummary): SourceText | null {
  const text = excerpt(p.abstract) ?? (wordCount(p.abstract) >= 120 ? p.abstract : null);
  if (!text) return null;
  return { key: `pmid:${p.pmid}`, title: p.title, text, source: { name: p.journal || "PubMed", url: p.url }, domain: "medical" };
}

function textScore(text: string, words: string[]): number {
  const hay = text.toLowerCase();
  return words.filter((w) => new RegExp(`\\b${w}\\b`).test(hay)).length;
}

function paperItem(p: PaperSummary, words: string[]): FeedItem {
  return {
    kind: "paper",
    key: `pmid:${p.pmid}`,
    title: p.title,
    source: p.journal || "PubMed",
    url: p.url,
    date: p.date,
    summary: p.abstract.slice(0, 280),
    // Title hits count double: a paper about the topic beats one that mentions it.
    score: textScore(p.title, words) * 2 + textScore(p.abstract, words),
  };
}

function articleItem(a: Article, score: number): FeedItem {
  return {
    kind: "article",
    key: a.id,
    title: a.title,
    source: a.source,
    url: a.source_url,
    date: a.published_at,
    summary: a.excerpt,
    score,
    article: { ...a, content: a.excerpt },
  };
}

function scholarItem(p: ScholarPaper, words: string[]): FeedItem {
  const pmid = p.url.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)/)?.[1];
  return {
    kind: "paper",
    key: pmid ? `pmid:${pmid}` : `oa:${p.id}`,
    title: p.title,
    source: p.journal || "Research",
    url: p.url,
    date: p.date,
    summary: p.abstract.slice(0, 280),
    score: textScore(p.title, words) * 2 + textScore(p.abstract, words) + Math.log10(1 + p.citations),
    citations: p.citations,
    recentCitations: p.recentCitations,
  };
}

/** Article must carry most of the interest's words, so broad feeds don't leak in. */
export function articleFits(a: Article, words: string[]): number {
  const hits = matchesInterests(a, words);
  const need = words.length <= 2 ? words.length : words.length - 1;
  return hits >= need ? hits : 0;
}

/**
 * One topic per interest: papers from the last 7 years (OpenAlex, with
 * citation counts; PubMed if OpenAlex is down) plus matching Library articles.
 * The page sorts and filters these itself.
 */
export async function interestTopics(interests: string[]): Promise<InterestTopic[]> {
  if (interests.length === 0) return [];
  const [live, archived] = await Promise.all([
    feedArticles(RSS_FEEDS, 20).catch(() => [] as Article[]),
    listArchive({ limit: 1000 }).catch(() => [] as Article[]),
  ]);
  await archiveArticles(live).catch(() => {});
  const liveIds = new Set(live.map((a) => a.id));
  const articles = [...live, ...archived.filter((a) => !liveIds.has(a.id))];

  return Promise.all(
    interests.map(async (interest): Promise<InterestTopic> => {
      const words = keywords([interest]);
      let source: InterestTopic["source"] = "openalex";
      let papers: FeedItem[] = [];
      try {
        // Most relevant over 7 years, plus the newest from the past year so "Newest" has fresh papers.
        const [best, fresh] = await Promise.all([
          searchScholar(interest, { years: 7, perPage: 50 }),
          searchScholar(interest, { years: 1, perPage: 50, newest: true }).catch(() => []),
        ]);
        const seen = new Set<string>();
        papers = [...best, ...fresh]
          .filter((p) => !seen.has(p.id) && !!seen.add(p.id))
          .map((p) => scholarItem(p, words));
      } catch (err) {
        console.error("OpenAlex failed, using PubMed:", err);
      }
      if (papers.length === 0) {
        source = "pubmed";
        papers = (await searchPapers([interest], 20).catch(() => [] as PaperSummary[])).map((p) => paperItem(p, words));
      }
      const arts = articles
        .map((a) => ({ a, score: articleFits(a, words) }))
        .filter((x) => x.score > 0)
        .sort((x, y) => y.score - x.score)
        .slice(0, 15)
        .map(({ a, score }) => articleItem(a, score));
      return { interest, items: [...papers, ...arts], source };
    }),
  );
}

/** Search everything: kept items are added by the caller; this covers the 2-week archive and all of PubMed. */
export async function searchEverything(query: string): Promise<FeedItem[]> {
  const words = keywords([query]);
  if (words.length === 0) return [];
  const [papers, articles] = await Promise.all([
    searchPapers([query], 15, 36500).catch(() => [] as PaperSummary[]),
    searchArchive(query).catch(() => [] as Article[]),
  ]);
  return [...articles.map((a) => articleItem(a, matchesInterests(a, words))), ...papers.map((p) => paperItem(p, words))];
}

/** A passage on one of the interests: a recent paper abstract or a matching article. */
export async function pickInterestPassage(interests: string[], exclude: string[] = []): Promise<SourceText | null> {
  const papers = shuffle(await searchPapers(interests, 20).catch(() => [] as PaperSummary[]));
  for (const p of papers) {
    if (exclude.includes(`pmid:${p.pmid}`)) continue;
    const s = paperToSource(p);
    if (s) return s;
  }
  const words = keywords(interests);
  const matching = (await feedArticles()).filter((a) => matchesInterests(a, words) > 0);
  return firstUsableArticle(shuffle(matching), exclude, "medical");
}

/** A passage from one specific feed item (the "Train on this" button). */
export async function passageFromItem(item: Pick<FeedItem, "kind" | "key" | "title" | "source" | "url">): Promise<SourceText | null> {
  if (item.kind === "paper" && item.key.startsWith("oa:")) {
    const w = await fetchScholar(item.key.slice(3)).catch(() => null);
    if (!w) return null;
    const text = excerpt(w.abstract) ?? (wordCount(w.abstract) >= 120 ? w.abstract : null);
    return text ? { key: item.key, title: w.title, text, source: { name: w.journal || "Research", url: w.url }, domain: "medical" } : null;
  }
  if (item.kind === "paper") {
    const [p] = await fetchPapers([item.key.replace(/^pmid:/, "")]);
    return p ? paperToSource(p) : null;
  }
  try {
    const full = await extractArticleText(item.url, 9000);
    const cut = excerpt(full.text);
    return cut ? { key: item.key, title: item.title, text: cut, source: { name: item.source, url: item.url }, domain: "medical" } : null;
  } catch {
    return null;
  }
}
