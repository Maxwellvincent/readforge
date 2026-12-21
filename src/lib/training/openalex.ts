// OpenAlex: free scholarly index with citation counts (no key needed;
// OPENALEX_API_KEY raises the daily budget). https://help.openalex.org/api/
const BASE = "https://api.openalex.org/works";

export interface ScholarPaper {
  id: string; // OpenAlex id, e.g. W123
  title: string;
  journal: string;
  date: string; // ISO yyyy-mm-dd
  abstract: string;
  url: string;
  citations: number;
  recentCitations: number; // this year + last year: how much it's being cited right now
  type: string;
}

/**
 * "artificial intelligence and interventional radiology" → every concept must
 * appear: "artificial intelligence" AND "interventional radiology".
 */
function concepts(interest: string): string[] {
  return interest
    .toLowerCase()
    .split(/\s+(?:and|&|\+)\s+|,|;/)
    .map((p) => p.replace(/["()]/g, "").trim())
    .filter(Boolean);
}

/**
 * OpenAlex also matches full text, so a paper can mention a concept once in
 * passing. Keep only papers whose title or abstract carries every concept
 * (each word by its first 5 letters, so "radiologists" counts for "radiology";
 * "AI" counts for "artificial intelligence").
 */
export function aboutAll(p: Pick<ScholarPaper, "title" | "abstract">, interest: string): boolean {
  const hay = `${p.title} ${p.abstract}`.toLowerCase();
  return concepts(interest).every((c) => {
    if (c === "artificial intelligence" && /\b(ai|machine learning|deep learning|llms?|large language models?)\b/.test(hay)) return true;
    return c.split(/\s+/).every((w) => hay.includes(w.slice(0, Math.max(4, Math.min(5, w.length)))));
  });
}

export function toQuery(interest: string): string {
  const parts = interest
    .toLowerCase()
    .split(/\s+(?:and|&|\+)\s+|,|;/)
    .map((p) => p.replace(/["()]/g, "").trim())
    .filter(Boolean);
  if (parts.length <= 1) return interest.replace(/["()]/g, "").trim();
  return parts.map((p) => (p.includes(" ") ? `"${p}"` : p)).join(" AND ");
}

export function abstractFrom(index: Record<string, number[]> | null | undefined): string {
  if (!index) return "";
  const words: string[] = [];
  for (const [word, positions] of Object.entries(index)) for (const p of positions) words[p] = word;
  return words.filter(Boolean).join(" ");
}

interface RawWork {
  id: string;
  display_name?: string | null;
  publication_date?: string | null;
  cited_by_count?: number;
  counts_by_year?: { year: number; cited_by_count: number }[];
  abstract_inverted_index?: Record<string, number[]> | null;
  doi?: string | null;
  type?: string | null;
  ids?: { pmid?: string };
  primary_location?: { landing_page_url?: string | null; source?: { display_name?: string | null } | null } | null;
}

export function toPaper(w: RawWork, today = new Date()): ScholarPaper | null {
  const title = (w.display_name ?? "").replace(/<[^>]+>/g, "").trim();
  const date = w.publication_date ?? "";
  if (!title || !date) return null;
  if (new Date(date) > today) return null; // issue dates set in the future
  const year = today.getFullYear();
  const recent = (w.counts_by_year ?? []).filter((c) => c.year >= year - 1).reduce((a, c) => a + c.cited_by_count, 0);
  const pmid = w.ids?.pmid?.match(/(\d+)\/?$/)?.[1];
  return {
    id: w.id.replace("https://openalex.org/", ""),
    title,
    journal: w.primary_location?.source?.display_name ?? "",
    date,
    abstract: abstractFrom(w.abstract_inverted_index),
    url: pmid ? `https://pubmed.ncbi.nlm.nih.gov/${pmid}/` : w.doi ?? w.primary_location?.landing_page_url ?? w.id,
    citations: w.cited_by_count ?? 0,
    recentCitations: recent,
    type: w.type ?? "article",
  };
}

/** Papers on one interest from the last `years` years, most relevant (or newest) first. */
export async function searchScholar(
  interest: string,
  opts: { years?: number; perPage?: number; newest?: boolean } = {},
): Promise<ScholarPaper[]> {
  const years = opts.years ?? 7;
  const today = new Date();
  const from = new Date(today);
  from.setFullYear(today.getFullYear() - years);
  const url = new URL(BASE);
  url.searchParams.set("search", toQuery(interest));
  url.searchParams.set(
    "filter",
    [
      `from_publication_date:${from.toISOString().slice(0, 10)}`,
      `to_publication_date:${today.toISOString().slice(0, 10)}`,
      "has_abstract:true",
      "type:article|review",
    ].join(","),
  );
  url.searchParams.set("sort", opts.newest ? "publication_date:desc" : "relevance_score:desc");
  url.searchParams.set("per_page", String(opts.perPage ?? 50));
  url.searchParams.set(
    "select",
    "id,display_name,publication_date,cited_by_count,counts_by_year,abstract_inverted_index,doi,type,ids,primary_location",
  );
  if (process.env.OPENALEX_API_KEY) url.searchParams.set("api_key", process.env.OPENALEX_API_KEY);
  const res = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { "User-Agent": "readforge" } });
  if (!res.ok) throw new Error(`OpenAlex ${res.status}`);
  const data = (await res.json()) as { results?: RawWork[] };
  return (data.results ?? [])
    .map((w) => toPaper(w, today))
    .filter((p): p is ScholarPaper => !!p && p.abstract.length > 80 && aboutAll(p, interest));
}

/** One work by OpenAlex id (for "Train on this" on a paper with no PubMed id). */
export async function fetchScholar(id: string): Promise<ScholarPaper | null> {
  const url = new URL(`${BASE}/${encodeURIComponent(id)}`);
  if (process.env.OPENALEX_API_KEY) url.searchParams.set("api_key", process.env.OPENALEX_API_KEY);
  const res = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { "User-Agent": "readforge" } });
  if (!res.ok) return null;
  return toPaper((await res.json()) as RawWork);
}
