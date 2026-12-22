// StatPearls (peer-reviewed clinical reviews): search through NCBI's
// E-utilities, full text from our copy of NCBI's download (statpearlsStore.ts).
// NCBI's web pages are never scraped: they block automated readers.
// StatPearls is CC BY-NC-ND 4.0: show the text unaltered, with its authors,
// source and license, and never commercially.
import * as cheerio from "cheerio/slim";
import { sectionText } from "@/lib/articleSections";
import { isFirstImport, loadReviewXml } from "@/lib/statpearlsStore";
import type { Article, ArticleBlock, ArticleSection } from "@/types";

const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
const DAY = 86_400;

export const STATPEARLS_LICENSE = "CC BY-NC-ND 4.0";

export interface StatPearl {
  /** Bookshelf accession, for the link to NCBI. */
  nbk: string;
  /** StatPearls' own article number, which names the full-text file. */
  articleId: string;
  title: string;
  authors: string[];
  updated: string;
  abstract: string;
  archived: boolean;
}

export class StatPearlsError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

/** Reader ids look like "statpearls-NBK560551-42576". */
export function parseStatPearlId(id: string): { nbk: string; articleId: string } | null {
  const m = id.match(/^statpearls-(NBK\d{1,9})-(\d{1,9})$/);
  return m ? { nbk: m[1], articleId: m[2] } : null;
}

const clean = (t: string) => t.replace(/\s+/g, " ").trim();
const SUPERSCRIPTS: Record<string, string> = Object.fromEntries([..."0123456789+-−=()n"].map((ch, i) => [ch, [..."⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻⁼⁽⁾ⁿ"][i]]));
/** Real superscript characters, or "^x" where Unicode has none. */
function superscript(t: string): string {
  const chars = [...t.trim()];
  return chars.every((c) => c in SUPERSCRIPTS) ? chars.map((c) => SUPERSCRIPTS[c]).join("") : /\d/.test(t) ? `^${t.trim()}` : t;
}
const words = (t: string) => t.split(/\s+/).filter(Boolean).length;

/** Titles of retired reviews end in "(Archived)": no longer updated. */
function splitTitle(raw: string) {
  const title = clean(raw).replace(/\.$/, "");
  return { title: title.replace(/\s*\(Archived\)$/i, ""), archived: /\(Archived\)$/i.test(title) };
}

function isoDate(y: string, m: string, d: string): string {
  const year = Number(y);
  if (!year) return "";
  return new Date(Date.UTC(year, (Number(m) || 1) - 1, Number(d) || 1)).toISOString().slice(0, 10);
}

/** StatPearls reviews for a disease, drug or topic, best match first. */
export async function searchStatPearls(query: string, max = 24): Promise<StatPearl[]> {
  // Field tags and brackets would let the text escape the StatPearls filter.
  const q = clean(query.replace(/[[\]()"]/g, " ")).slice(0, 200);
  if (!q) return [];
  const url = new URL(`${EUTILS}/esearch.fcgi`);
  url.search = `db=pubmed&retmode=json&sort=relevance&retmax=${max}&tool=readforge`;
  url.searchParams.set("term", `(${q}) AND statpearls[book]`);
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), next: { revalidate: DAY } });
  if (!res.ok) throw new StatPearlsError("NCBI search is busy. Try again in a moment.", 502);
  const ids: string[] = (await res.json())?.esearchresult?.idlist ?? [];
  if (ids.length === 0) return [];

  const detail = await fetch(`${EUTILS}/efetch.fcgi?db=pubmed&retmode=xml&tool=readforge&id=${ids.join(",")}`, {
    signal: AbortSignal.timeout(12000),
    next: { revalidate: DAY },
  });
  if (!detail.ok) throw new StatPearlsError("NCBI search is busy. Try again in a moment.", 502);
  return rank(parseSearchXml(await detail.text()), q);
}

/** A review named after the search comes first; retired reviews go last. */
function rank(items: StatPearl[], q: string): StatPearl[] {
  const terms = q.toLowerCase().split(" ").filter((w) => w.length > 2);
  const score = (s: StatPearl) =>
    (terms.length > 0 && terms.every((t) => s.title.toLowerCase().includes(t)) ? 2 : 0) - (s.archived ? 1 : 0);
  return items
    .map((s, i) => ({ s, i }))
    .sort((a, b) => score(b.s) - score(a.s) || a.i - b.i)
    .map((x) => x.s);
}

export function parseSearchXml(xml: string): StatPearl[] {
  const $ = cheerio.load(xml, { xml: true });
  return $("PubmedBookArticle")
    .toArray()
    .map((el) => {
      const a = $(el).find("BookDocument");
      const date = a.children("DateRevised").add(a.children("ContributionDate")).first();
      return {
        nbk: a.children("ArticleIdList").find('ArticleId[IdType="bookaccession"]').first().text().trim(),
        articleId: a.children("ArticleTitle").attr("part")?.replace(/^article-/, "") ?? "",
        ...splitTitle(a.children("ArticleTitle").text()),
        authors: a
          .children('AuthorList[Type="authors"]')
          .children("Author")
          .toArray()
          .map((p) => clean(`${$(p).children("ForeName").text()} ${$(p).children("LastName").text()}`))
          .filter(Boolean),
        updated: isoDate(date.children("Year").text(), date.children("Month").text(), date.children("Day").text()),
        abstract: clean(a.children("Abstract").children("AbstractText").toArray().map((t) => $(t).text()).join(" ")),
      };
    })
    .filter((s) => parseStatPearlId(readerId(s)) && s.title);
}

// Course admin and link lists, not reading material. They stay on the NCBI page.
const SKIP_SECTIONS = /^(continuing education activity|review questions|references|objectives)$/i;

const NOT_AVAILABLE = "This article's full text isn't in the app yet. Read it on NCBI.";

/** One full review, split into its own sections. */
export async function getStatPearl(id: string): Promise<Article> {
  const ref = parseStatPearlId(id);
  if (!ref) throw new StatPearlsError("That isn't a StatPearls article.", 400);
  const xml = await loadReviewXml(ref.articleId);
  if (!xml) {
    throw (await isFirstImport())
      ? new StatPearlsError("StatPearls is still being copied into your Library. Try this article again in a few minutes.", 503)
      : new StatPearlsError(NOT_AVAILABLE, 404);
  }
  return parseFullText(xml, ref);
}

export function parseFullText(xml: string, ref: { nbk: string; articleId: string }): Article {
  const $ = cheerio.load(xml, { xml: true });
  const part = $("book-part").first();
  const meta = part.children("book-part-meta");
  const { title, archived } = splitTitle(meta.find("title-group > title").first().text());
  const authors = meta
    .find('contrib[contrib-type="author"]')
    .toArray()
    .map((c) => clean(`${$(c).find("given-names").first().text()} ${$(c).find("surname").first().text()}`))
    .filter(Boolean);
  const dateEl = ["updated", "revised", "created"]
    .map((t) => meta.find(`date[date-type="${t}"]`).first())
    .find((d) => d.length > 0);
  const updated = dateEl
    ? isoDate(dateEl.children("year").text(), dateEl.children("month").text(), dateEl.children("day").text())
    : "";

  type Node = Parameters<typeof $>[0];
  const text = (n: Node) => {
    const c = $(n).clone();
    // Citation numbers ("[1][2]") link to the reference list, which isn't shown.
    c.find('xref[ref-type="bibr"]').remove();
    // Plain text would turn 10<sup>9</sup>/L into "109/L".
    c.find("sup").each((_, el) => {
      $(el).text(superscript($(el).text()));
    });
    return clean(c.text()).replace(/\s*\[[\s,–-]*\]/g, "").replace(/\s+([.,;:])/g, "$1");
  };

  function blocks(parent: Node, depth: number): ArticleBlock[] {
    const out: ArticleBlock[] = [];
    for (const el of $(parent).children().toArray()) {
      const name = "name" in el ? el.name : "";
      if (name === "title" && depth > 0) {
        const t = text(el);
        if (t) out.push({ kind: "heading", text: t });
      } else if (name === "p") {
        // Lists and tables can sit inside a paragraph.
        const own = $(el).clone();
        own.children("list, table-wrap, disp-quote").remove();
        const t = text(own);
        // Many reviews mark subheadings as a paragraph that is all bold.
        const bold = own.children("bold");
        const isHeading = bold.length === 1 && t.length < 90 && !/[.:;]$/.test(t) && clean(own.text()) === clean(bold.text());
        if (t) out.push({ kind: isHeading ? "heading" : "p", text: t });
        const inner = $(el).children("list, table-wrap, disp-quote");
        inner.each((_, child) => {
          out.push(...block(child, depth));
        });
      } else {
        out.push(...block(el, depth));
      }
    }
    return out;
  }

  function block(el: Node, depth: number): ArticleBlock[] {
    const name = $(el).prop("tagName")?.toString().toLowerCase();
    if (name === "sec" || name === "disp-quote" || name === "boxed-text") return blocks(el, depth + 1);
    if (name === "list") {
      return $(el)
        .children("list-item")
        .toArray()
        .flatMap((li) => {
          const own = $(li).clone();
          own.find("list").remove();
          const t = text(own);
          const nested = $(li).find("list").first();
          return [...(t ? [{ kind: "item" as const, text: t }] : []), ...(nested.length ? block(nested, depth) : [])];
        });
    }
    if (name === "table-wrap") {
      const rows = $(el)
        .find("tr")
        .toArray()
        .map((tr) => $(tr).children("td, th").toArray().map((c) => text(c)));
      const caption = clean(`${text($(el).children("label"))} ${text($(el).children("caption"))}`);
      return rows.length ? [{ kind: "table", text: caption, rows }] : [];
    }
    return [];
  }

  const sections: ArticleSection[] = part
    .children("body")
    .children("sec")
    .toArray()
    .map((s) => ({ title: text($(s).children("title")), blocks: blocks(s, 0) }))
    .filter((s) => s.title && !SKIP_SECTIONS.test(s.title) && s.blocks.length > 0);
  if (sections.length === 0) {
    throw new StatPearlsError(NOT_AVAILABLE, 404);
  }

  const content = sections.map((s) => sectionText(s)).join("\n\n");
  return {
    ...cardFrom({ ...ref, title, authors, updated, archived, abstract: "" }),
    excerpt: content.slice(0, 200),
    content,
    word_count: words(content),
    sections,
  };
}

const readerId = (s: { nbk: string; articleId: string }) => `statpearls-${s.nbk}-${s.articleId}`;

/** The Library's card for a review. The reader loads the full text when it opens. */
export function cardFrom(s: StatPearl): Article {
  return {
    id: readerId(s),
    title: s.title,
    source: "StatPearls",
    source_url: `https://www.ncbi.nlm.nih.gov/books/${s.nbk}/`,
    content: "",
    excerpt: s.abstract.slice(0, 300),
    author: s.authors.join(", "),
    published_at: s.updated && `${s.updated}T12:00:00.000Z`, // midday, so no time zone shifts the day
    topic: ["Medicine"],
    reading_level: "professional",
    flesch_score: 0,
    word_count: 0,
    estimated_wpm: 0,
    essay_type: "expository",
    image_url: "",
    cached_at: new Date().toISOString(),
    license: STATPEARLS_LICENSE,
    archived: s.archived,
  };
}
