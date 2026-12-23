// Texts for the Speed Reading Trainer. Only sources that hand over real text to
// reuse: public-domain books, Wikipedia (CC BY-SA), CC BY papers from PubMed
// Central, StatPearls (our licensed copy), and feeds that carry the article
// itself. Pages behind a teaser are never fetched here.
import * as cheerio from "cheerio/slim";
import Parser from "rss-parser";
import { encodeDocId } from "@/lib/db/ids";
import { adminDb } from "@/lib/firebase/admin";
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
const DEADLINE_MS = 10_000;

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

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Fetches for one site, one at a time with a gap between, with two retries when it says "slow down". */
function politeFetch(gapMs: number) {
  let queue: Promise<unknown> = Promise.resolve();
  return (url: string | URL, init: RequestInit = {}): Promise<Response> => {
    const turn = queue.then(async () => {
      const get = () => fetch(url, { ...init, signal: AbortSignal.timeout(8000) });
      let res = await get();
      for (let i = 0; i < 2 && res.status === 429; i++) {
        await wait(Math.min(5000, Math.max(1000, Number(res.headers.get("retry-after")) * 1000 || 0)));
        res = await get();
      }
      return res;
    });
    queue = turn.catch(() => {}).then(() => wait(gapMs));
    return turn;
  };
}

// NCBI allows three requests a second; Wikipedia turns away parallel ones.
const ncbi = politeFetch(350);
const wikipedia = politeFetch(50);

// ── Wikipedia ──

interface WikiPage { pageid: number; title: string; index?: number; extract?: string }
type WikiPages = { query?: { pages?: WikiPage[] } };

async function wiki<T>(params: Record<string, string>): Promise<T> {
  const url = `${WIKI}?${new URLSearchParams({ action: "query", format: "json", formatversion: "2", ...params })}`;
  const res = await wikipedia(url, { headers: { "User-Agent": "readforge" }, next: { revalidate: DAY } });
  if (!res.ok) throw new Error(`Wikipedia ${res.status}`);
  return (await res.json()) as T;
}

/** Article introductions, plus a section from inside a couple of the best matches. */
async function wikiTexts(topic: string, add: (t: SpeedText[]) => void): Promise<void> {
  // One request returns up to 20 introductions, so a busy Wikipedia still gives something to read.
  const found = await wiki<WikiPages>({
    generator: "search", gsrsearch: topic, gsrlimit: "20", prop: "extracts", exintro: "1", explaintext: "1", exlimit: "20",
  });
  const pages = (found.query?.pages ?? [])
    .filter((p) => !/^(list|lists|outline|index) of\b|disambiguation|\bseason \d/i.test(p.title))
    .sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  const text = (p: WikiPage, s: { title: string; text: string }): SpeedText => ({
    key: `wiki:${p.pageid}:${s.title.slice(0, 60)}`,
    title: s.title ? `${p.title}: ${s.title}` : p.title,
    source: "Wikipedia",
    url: `https://en.wikipedia.org/?curid=${p.pageid}`,
    license: "CC BY-SA 4.0",
    text: s.text,
    level: levelOf(s.text),
    topic,
  });
  add(pages.flatMap((p) => wikiSections(p.extract ?? "").map((s) => text(p, s))));
  for (const p of shuffle(pages.slice(0, 5)).slice(0, 2)) {
    // Whole-page extracts come one page per request.
    const d = await wiki<WikiPages>({ prop: "extracts", explaintext: "1", pageids: String(p.pageid) });
    const section = shuffle(wikiSections(d.query?.pages?.[0]?.extract ?? "").filter((s) => s.title))[0];
    if (section) add([text(p, section)]);
  }
}

// Wikipedia limits how often an app may ask, so each topic's passages are kept
// for a week (speedTexts/{topic}, server only) and reused in between.
const WIKI_KEEP_MS = 7 * DAY * 1000;

async function savedWikiTexts(topic: string, add: (t: SpeedText[]) => void): Promise<void> {
  const doc = () => adminDb().collection("speedTexts").doc(encodeDocId(topic.toLowerCase()));
  const saved = await (async () => (await doc().get()).data() as { at: number; texts: SpeedText[] } | undefined)().catch(() => undefined);
  const kept = (saved?.texts ?? []).map((t) => ({ ...t, topic }));
  add(kept);
  if (saved && kept.length >= PER_PAGE && Date.now() - saved.at < WIKI_KEEP_MS) return;
  const fresh: SpeedText[] = [];
  try {
    await wikiTexts(topic, (t) => {
      fresh.push(...t);
      add(t);
    });
  } finally {
    if (fresh.length) {
      const texts = [...new Map([...fresh, ...kept].map((t) => [t.key, t])).values()].slice(0, 40);
      await (async () => doc().set({ at: Date.now(), texts }))().catch((err) => console.error("Saving texts failed:", err));
    }
  }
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

async function openPapers(topic: string, max: number): Promise<SpeedText[]> {
  const url = new URL(`${EUTILS}/esearch.fcgi`);
  url.search = "db=pmc&retmode=json&sort=relevance&retmax=20&tool=readforge";
  url.searchParams.set("term", `(${toQuery(topic).replace(/[[\]]/g, " ")}) AND "cc by license"[filter]`);
  const found = await ncbi(url, { next: { revalidate: DAY } });
  if (!found.ok) throw new Error(`PubMed Central ${found.status}`);
  const ids: string[] = (await found.json())?.esearchresult?.idlist ?? [];
  if (!ids.length) return [];
  const pick = shuffle(ids).slice(0, max + 2); // spares, for papers with a short introduction
  const res = await ncbi(`${EUTILS}/efetch.fcgi?db=pmc&retmode=xml&tool=readforge&id=${pick.join(",")}`);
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

  const seen = recentReading(uid, 200).then((r) => new Set(r.map((e) => e.articleId))).catch(() => new Set<string | null>());
  const [reference, medical, fiction] = await Promise.all([
    collect(async (add) => {
      await Promise.all(active.map((t) => savedWikiTexts(t, add).catch((err) => console.error("Wikipedia failed:", err))));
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
        // Some classics print slurs; one shouldn't flash up on its own.
        if (!p || !text || /nigger/i.test(text)) return;
        add([{ key: p.key, title: p.source.title, author: p.source.author, source: p.source.name, url: p.source.url, license: "Public domain", text, level: levelOf(text), topic: FICTION }]);
      }));
    }, DEADLINE_MS),
  ]);

  const read = await seen;
  const fresh = [...medical, ...reference, ...fiction].filter((t) => !read.has(t.key));
  const groups = [...active, FICTION].map((t) => shuffle(fresh.filter((x) => x.topic === t)));
  return takeTurns(shuffle(groups), PER_PAGE);
}

const parser = new Parser({ customFields: { item: [["content:encoded", "content:encoded"]] }, timeout: 8000 });

/** An article's own paragraphs, without photo captions and credits. */
function feedText(html: string): string {
  const $ = cheerio.load(html);
  $("figure, figcaption, .wp-caption, .originally-published, script, style").remove();
  return $("p").toArray().map((p) => $(p).text().replace(/\s+/g, " ").trim()).filter(Boolean).join("\n\n");
}

async function openFeed(feed: (typeof OPEN_FEEDS)[number]): Promise<Article[]> {
  try {
    const parsed = await parser.parseURL(feed.url);
    return parsed.items.slice(0, 25).map((i) => ({
      ...articleFromRSSItem(i, feed),
      content: feedText(i["content:encoded"] || i.content || ""),
      license: feed.license,
    }));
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
