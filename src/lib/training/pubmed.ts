import { JSDOM } from "jsdom";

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

export function parsePubmedXml(xml: string): PaperSummary[] {
  const doc = new JSDOM(xml, { contentType: "text/xml" }).window.document;
  return [...doc.querySelectorAll("PubmedArticle")].map((a) => {
    const pmid = a.querySelector("MedlineCitation > PMID")?.textContent?.trim() ?? "";
    const abstract = [...a.querySelectorAll("Abstract > AbstractText")]
      .map((p) => {
        const label = p.getAttribute("Label");
        const text = (p.textContent ?? "").trim();
        return label ? `${label[0]}${label.slice(1).toLowerCase()}: ${text}` : text;
      })
      .join("\n\n");
    const year = a.querySelector("PubDate > Year")?.textContent ?? a.querySelector("PubDate > MedlineDate")?.textContent ?? "";
    const month = a.querySelector("PubDate > Month")?.textContent ?? "";
    return {
      pmid,
      title: (a.querySelector("ArticleTitle")?.textContent ?? "").trim(),
      journal: (a.querySelector("Journal > Title")?.textContent ?? "").trim(),
      date: `${month} ${year}`.trim(),
      abstract,
      url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
    };
  }).filter((p) => p.pmid && p.abstract);
}
