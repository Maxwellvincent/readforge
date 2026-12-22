
// PubMed E-utilities: free, no key needed (3 requests/second).
const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
const TOOL = "tool=readforge";

export interface PaperSummary {
  pmid: string;
  title: string;
  journal: string;
  date: string;
  abstract: string;
  url: string;
  /** "Smith J, Lee K, et al." */
  authors?: string;
}

/** Newest PubMed papers (with abstracts) matching any of the interests. */
export async function searchPapers(interests: string[], max = 10, days = 365): Promise<PaperSummary[]> {
  const term = interests
    .map((i) => i.trim())
    .filter(Boolean)
    .map((i) => `(${i})`)
    .join(" OR ");
  if (!term) return [];

  const search = new URL(`${EUTILS}/esearch.fcgi`);
  search.search = `db=pubmed&retmode=json&sort=pub_date&datetype=pdat&reldate=${days}&retmax=${max}&${TOOL}`;
  search.searchParams.set("term", `(${term}) AND hasabstract[filter]`);
  const ids: string[] =
    (await fetch(search, { signal: AbortSignal.timeout(8000) }).then((r) => r.json()))?.esearchresult?.idlist ?? [];
  if (ids.length === 0) return [];
  return fetchPapers(ids);
}

export async function fetchPapers(pmids: string[]): Promise<PaperSummary[]> {
  const url = `${EUTILS}/efetch.fcgi?db=pubmed&rettype=abstract&retmode=xml&${TOOL}&id=${pmids.map(encodeURIComponent).join(",")}`;
  const xml = await fetch(url, { signal: AbortSignal.timeout(10000) }).then((r) => r.text());
  return parsePubmedXml(xml);
}

// Plain string parsing: PubMed's XML is regular, and a DOM library here
// crashed the route on Vercel.
function decode(t: string): string {
  return t
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function tag(xml: string, name: string): string {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1]) : "";
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * ISO date the paper actually came out. Prefers the electronic date: the
 * journal issue date (PubDate) is often months ahead, which showed papers as
 * "Dec 2027". Never returns a future date.
 */
function paperDate(a: string): string {
  const pick = (xml: string) => {
    const y = Number(tag(xml, "Year"));
    if (!y) return null;
    const mRaw = tag(xml, "Month").toLowerCase();
    const m = Number(mRaw) || MONTHS.indexOf(mRaw.slice(0, 3)) + 1 || 1;
    const d = Number(tag(xml, "Day")) || 1;
    return new Date(Date.UTC(y, m - 1, d));
  };
  const today = new Date();
  const candidates = [
    a.match(/<ArticleDate[^>]*>([\s\S]*?)<\/ArticleDate>/)?.[1],
    a.match(/<PubMedPubDate PubStatus="pubmed">([\s\S]*?)<\/PubMedPubDate>/)?.[1],
    a.match(/<PubDate>([\s\S]*?)<\/PubDate>/)?.[1],
  ]
    .map((x) => (x ? pick(x) : null))
    .filter((d): d is Date => !!d && d <= today);
  return (candidates[0] ?? today).toISOString().slice(0, 10);
}

export function parsePubmedXml(xml: string): PaperSummary[] {
  const articles = [...xml.matchAll(/<PubmedArticle>([\s\S]*?)<\/PubmedArticle>/g)].map((m) => m[1]);
  return articles
    .map((a) => {
      const pmid = tag(a.match(/<MedlineCitation[\s\S]*?<\/MedlineCitation>/)?.[0] ?? a, "PMID");
      const abstractXml = a.match(/<Abstract>([\s\S]*?)<\/Abstract>/)?.[1] ?? "";
      const abstract = [...abstractXml.matchAll(/<AbstractText([^>]*)>([\s\S]*?)<\/AbstractText>/g)]
        .map(([, attrs, body]) => {
          const label = attrs.match(/Label="([^"]*)"/)?.[1];
          const text = decode(body);
          return label ? `${label[0]}${label.slice(1).toLowerCase()}: ${text}` : text;
        })
        .join("\n\n");
      const date = paperDate(a);
      const journalXml = a.match(/<Journal>([\s\S]*?)<\/Journal>/)?.[1] ?? "";
      const names = [...a.matchAll(/<Author\b[^>]*>([\s\S]*?)<\/Author>/g)]
        .map(([, x]) => [tag(x, "LastName"), tag(x, "Initials")].filter(Boolean).join(" ") || tag(x, "CollectiveName"))
        .filter(Boolean);
      return {
        authors: names.length > 3 ? `${names.slice(0, 3).join(", ")}, et al.` : names.join(", "),
        pmid,
        title: tag(a, "ArticleTitle"),
        journal: tag(journalXml, "Title"),
        date,
        abstract,
        url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
      };
    })
    .filter((p) => p.pmid && p.abstract);
}
