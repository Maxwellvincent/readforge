// Texts for the Speed Reading Trainer. Only sources that hand over real text to
// reuse: public-domain books, Wikipedia (CC BY-SA), CC BY papers from PubMed
// Central, StatPearls (our licensed copy), and feeds that carry the article
// itself. Pages behind a teaser are never fetched here.
import * as cheerio from "cheerio/slim";
import Parser from "rss-parser";
import { listArchive } from "@/lib/articleArchive";
import { sectionText } from "@/lib/articleSections";
import { classicPassage } from "@/lib/levels/sources";
import { recentReading } from "@/lib/reading/log";
import { articleFromRSSItem } from "@/lib/rss";
import { getStatPearl, searchStatPearls, cardFrom, STATPEARLS_LICENSE } from "@/lib/statpearls";
import { articleFits, keywords, shuffle } from "@/lib/training/fresh";
import { toQuery } from "@/lib/training/openalex";
import { calculateFleschScore, fleschToLevel } from "@/lib/utils";
import type { Article, RSSFeed } from "@/types";
import { opening, takeTurns, wikiSections } from "./passage";
import { FICTION, type SpeedText, type SpeedTopics } from "./types";

const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
const WIKI = "https://en.wikipedia.org/w/api.php";
const DAY = 86_400;
const PER_PAGE = 8;
/** Topics looked up per visit, so the list loads in seconds. A new visit draws others. */
const TOPICS_PER_VISIT = 4;
const DEADLINE_MS = 20_000;

/** Feeds that publish whole articles under Creative Commons. */
const OPEN_FEEDS: (RSSFeed & { license: string })[] = [
  // Their rules allow running the opening paragraphs with a link to the full article.
  ...["health", "technology", "arts"].map((t) => ({
    name: "The Conversation",
    url: `https://theconversation.com/us/${t}/articles.atom`,
    category: "science" as const,
    defaultTopics: [t],
    license: "CC BY-ND 4.0",
  })),
  {
    name: "Global Voices",
    url: "https://globalvoices.org/feed/",
    category: "social-science",
    defaultTopics: ["world"],
    license: "CC BY 3.0",
  },
];

const levelOf = (text: string) => fleschToLevel(calculateFleschScore(text));

/** What arrived by the deadline: a slow source costs its own texts, not the whole list. */
async function collect(run: (add: (t: SpeedText[]) => void) => Promise<void>, ms: number): Promise<SpeedText[]> {
  const got: SpeedText[] = [];
  const timer = new Promise<void>((r) => setTimeout(r, ms));
  await Promise.race([run((t) => got.push(...t)).catch((err) => console.error("Speed text source failed:", err)), timer]);
  return [...got];
}

// ── Wikipedia ──

interface WikiPage { pageid: number; title: string; extract?: string }

async function wiki<T>(params: Record<string, string>): Promise<T> {
  const url = `${WIKI}?${new URLSearchParams({ action: "query", format: "json", formatversion: "2", ...params })}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { "User-Agent": "readforge" }, next: { revalidate: DAY } });
  if (!res.ok) throw new Error(`Wikipedia ${res.status}`);
  return (await res.json()) as T;
}

async function wikiTexts(topic: string, max: number): Promise<SpeedText[]> {
  const found = await wiki<{ query?: { search?: WikiPage[] } }>({ list: "search", srsearch: topic, srlimit: "10" });
  const hits = (found.query?.search ?? []).filter((p) => !/^(list|lists|outline|index) of\b|disambiguation|\bseason \d/i.test(p.title));
  // The best match is always in the draw; the rest vary by visit.
  const pages = [...hits.slice(0, 1), ...shuffle(hits.slice(1))].slice(0, max);
  const texts = await Promise.all(
    pages.map(async (p): Promise<SpeedText | null> => {
      // Whole-page extracts come one page per request.
      const d = await wiki<{ query?: { pages?: WikiPage[] } }>({ prop: "extracts", explaintext: "1", pageids: String(p.pageid) }).catch(() => null);
      const section = shuffle(wikiSections(d?.query?.pages?.[0]?.extract ?? ""))[0];
      if (!section) return null;
      return {
        key: `wiki:${p.pageid}:${section.title.slice(0, 60)}`,
        title: section.title ? `${p.title}: ${section.title}` : p.title,
        source: "Wikipedia",
        url: `https://en.wikipedia.org/?curid=${p.pageid}`,
        license: "CC BY-SA 4.0",
        text: section.text,
        level: levelOf(section.text),
        topic,
      };
    })
  );
  return shuffle(texts.filter((t): t is SpeedText => !!t));
}

// ── Medicine ──

async function reviewText(topic: string): Promise<SpeedText | null> {
  const terms = keywords([topic]);
  if (!terms.length) return null;
  const hit = (await searchStatPearls(topic, 10)).find((s) => !s.archived && terms.every((t) => s.title.toLowerCase().includes(t)));
  if (!hit) return null;
  const review = await getStatPearl(cardFrom(hit).id);
  const usable = (review.sections ?? []).flatMap((s) => {
    const text = opening(sectionText(s));
    return text ? [{ title: s.title, text }] : [];
  });
  const section = shuffle(usable)[0];
  if (!section) return null;
  return {
    key: `${review.id}:${section.title.slice(0, 60)}`,
    title: `${review.title}: ${section.title}`,
    author: review.author,
    source: "StatPearls",
    url: review.source_url,
    license: STATPEARLS_LICENSE,
    text: section.text,
    level: levelOf(section.text),
    topic,
  };
}

/** Introductions of papers from PubMed Central XML. Papers not under plain CC BY are left out. */
export function parsePapers(xml: string, topic: string): SpeedText[] {
  const $ = cheerio.load(xml, { xml: true });
  const clean = (t: string) => t.replace(/\s+/g, " ").trim();
  return $("article")
    .toArray()
    .flatMap((el): SpeedText[] => {
      const a = $(el);
      const meta = a.find("article-meta").first();
      const license = $.xml(meta.find("license")).match(/creativecommons\.org\/licenses\/by\/([\d.]+)/i)?.[1];
      const lang = a.attr("xml:lang") ?? "en";
      const title = clean(meta.find("title-group > article-title").first().text());
      const id = clean(meta.children('article-id[pub-id-type="pmcid"], article-id[pub-id-type="pmc"]').first().text()).replace(/^PMC/i, "");
      if (!license || !id || !title || !/^en/i.test(lang) || /^(correction|corrigendum|erratum|retract)/i.test(title)) return [];
      const body = a.children("body");
      const secs = body.children("sec");
      const intro = secs.toArray().find((s) => /introduction|background/i.test($(s).children("title").text())) ?? secs.get(0);
      const paras = body.children("p").length ? body.children("p") : intro ? $(intro).find("p") : null;
      if (!paras) return [];
      const text = paras
        .toArray()
        .filter((p) => $(p).closest("fig, table-wrap, boxed-text").length === 0)
        .map((p) => {
          const c = $(p).clone();
          c.find("fig, table-wrap, disp-formula").remove();
          // Citation numbers would flash by as words.
          c.find("sup").has('xref[ref-type="bibr"]').remove();
          c.find('xref[ref-type="bibr"]').filter((_, x) => /^[\s\d,–-]+$/.test($(x).text())).remove();
          return clean(c.text()).replace(/\s*[[(][\s,;–-]*[\])]/g, "").replace(/\s+([.,;:])/g, "$1");
        })
        .filter(Boolean)
        .join("\n\n");
      const passage = opening(text);
      if (!passage) return [];
      const names = meta.find('contrib[contrib-type="author"]').toArray()
        .map((c) => clean(`${$(c).find("given-names").first().text()} ${$(c).find("surname").first().text()}`))
        .filter(Boolean);
      const journal = clean(a.find("journal-title").first().text());
      return [{
        key: `pmc:${id}`,
        title,
        author: names.length > 3 ? `${names.slice(0, 3).join(", ")}, et al.` : names.join(", ") || undefined,
        source: journal || "PubMed Central",
        url: `https://pmc.ncbi.nlm.nih.gov/articles/PMC${id}/`,
        license: `CC BY ${license}`,
        text: passage,
        level: levelOf(passage),
        topic,
      }];
    });
}

let lastNcbi = 0;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** NCBI answers 429 above three requests a second: space them out, and try once more. */
async function ncbi(url: string | URL, init: RequestInit): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const pause = lastNcbi + 400 - Date.now();
    lastNcbi = Math.max(Date.now(), lastNcbi + 400);
    if (pause > 0) await wait(pause);
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(10000) });
    if (res.status !== 429 || attempt > 0) return res;
    await wait(1100);
  }
}

async function openPapers(topic: string, max: number): Promise<SpeedText[]> {
  const url = new URL(`${EUTILS}/esearch.fcgi`);
  url.search = "db=pmc&retmode=json&sort=relevance&retmax=20&tool=readforge";
  url.searchParams.set("term", `(${toQuery(topic).replace(/[[\]]/g, " ")}) AND "cc by license"[filter]`);
  const found = await ncbi(url, { next: { revalidate: DAY } });
  if (!found.ok) throw new Error(`PubMed Central ${found.status}`);
  const ids: string[] = (await found.json())?.esearchresult?.idlist ?? [];
  if (!ids.length) return [];
  const pick = shuffle(ids).slice(0, max + 2); // spares, for papers with a short introduction
  const res = await ncbi(`${EUTILS}/efetch.fcgi?db=pmc&retmode=xml&tool=readforge&id=${pick.join(",")}`, {});
  if (!res.ok) throw new Error(`PubMed Central ${res.status}`);
  return parsePapers(await res.text(), topic).slice(0, max);
}

// ── Lists ──

/** Real passages on the chosen topics (all of them when none is chosen), a new draw each time. */
export async function curatedTexts(uid: string, topics: SpeedTopics, chosen: string[]): Promise<SpeedText[]> {
  const all = [...new Set([...topics.interests, ...topics.added])];
  const picked = all.filter((t) => chosen.includes(t));
  const wantFiction = chosen.includes(FICTION) || !picked.length;
  const active = shuffle(picked.length ? picked : chosen.includes(FICTION) ? [] : all).slice(0, TOPICS_PER_VISIT);
  const each = Math.max(2, Math.ceil(PER_PAGE / Math.max(1, active.length)));

  const seen = recentReading(uid, 200).then((r) => new Set(r.map((e) => e.articleId))).catch(() => new Set<string | null>());
  const [reference, medical, fiction] = await Promise.all([
    collect(async (add) => {
      await Promise.all(active.map((t) => wikiTexts(t, each).then(add).catch((err) => console.error("Wikipedia failed:", err))));
    }, DEADLINE_MS),
    // One after another: NCBI allows three requests a second.
    collect(async (add) => {
      for (const t of active) {
        const review = await reviewText(t).catch((err) => {
          console.error("StatPearls failed:", err);
          return null;
        });
        if (review) add([review]);
        // Topics added for fun only get papers when medicine has a review by that name.
        if (review || topics.interests.includes(t)) add(await openPapers(t, 2).catch((err) => {
            console.error("Papers failed:", err);
            return [];
          }));
      }
    }, DEADLINE_MS),
    collect(async (add) => {
      if (!wantFiction) return;
      const n = active.length ? 2 : 5;
      await Promise.all(Array.from({ length: n }, async () => {
        const p = await classicPassage(320, false, new Set());
        const text = p && opening(p.text);
        if (!p || !text) return;
        add([{ key: p.key, title: p.source.title, author: p.source.author, source: p.source.name, url: p.source.url, license: "Public domain", text, level: levelOf(text), topic: FICTION }]);
      }));
    }, DEADLINE_MS),
  ]);

  const read = await seen;
  const fresh = [...medical, ...reference, ...fiction].filter((t) => !read.has(t.key));
  const groups = [...active, FICTION].map((t) => fresh.filter((x) => x.topic === t));
  return takeTurns(shuffle(groups), PER_PAGE);
}

const parser = new Parser({ customFields: { item: [["content:encoded", "content:encoded"]] }, timeout: 8000 });

async function openFeed(feed: (typeof OPEN_FEEDS)[number]): Promise<Article[]> {
  try {
    const parsed = await parser.parseURL(feed.url);
    return parsed.items.slice(0, 25).map((i) => ({ ...articleFromRSSItem(i, feed), license: feed.license }));
  } catch (err) {
    console.error(`Feed failed (${feed.name}):`, err);
    return [];
  }
}

/** Recent articles whose feed carries enough of the text, matches for the topics first. */
export async function liveTexts(uid: string, topics: SpeedTopics, chosen: string[]): Promise<{ texts: SpeedText[]; matched: number }> {
  const [open, archived, read] = await Promise.all([
    Promise.all(OPEN_FEEDS.map(openFeed)).then((x) => x.flat()),
    listArchive({ limit: 300 }).catch(() => [] as Article[]),
    recentReading(uid, 200).then((r) => new Set(r.map((e) => e.articleId))).catch(() => new Set<string | null>()),
  ]);
  const all = [...topics.interests, ...topics.added];
  const active = (chosen.length ? all.filter((t) => chosen.includes(t)) : all).map((t) => ({ t, words: keywords([t]) }));
  const texts = [...new Map([...open, ...archived].map((a) => [a.id, a])).values()].flatMap((a): SpeedText[] => {
    const text = read.has(a.id) ? null : opening(a.content ?? "");
    if (!text) return [];
    return [{
      key: a.id,
      title: a.title,
      author: a.author,
      source: a.source,
      url: a.source_url,
      license: a.license,
      text,
      level: levelOf(text),
      topic: active.find((x) => x.words.length > 0 && articleFits(a, x.words) > 0)?.t,
    }];
  });
  const matching = shuffle(texts.filter((t) => t.topic)).slice(0, PER_PAGE);
  const rest = shuffle(texts.filter((t) => !t.topic));
  return { texts: [...matching, ...rest].slice(0, PER_PAGE), matched: matching.length };
}
