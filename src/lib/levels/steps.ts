// How the text gets you to an answer: a few quoted lines, each with what it tells you. Client-safe.

export interface TextStep {
  quote: string;
  means: string;
}

const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[_*]/g, "")
    .replace(/[—–]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

/** True when `quote` appears word for word in the passage, ignoring quote marks around it, dash style and end punctuation. */
export function isQuoteFrom(quote: string, passage: string): boolean {
  const q = plain(quote).replace(/^["'\s]+|["'\s.,;:!?]+$/g, "");
  return q.length > 0 && plain(passage).includes(q);
}

/** Two or three steps whose quotes are really in the passage; undefined when fewer hold up. */
export function textSteps(raw: unknown, passage: string): TextStep[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const steps = raw
    .map((s) => ({ quote: String(s?.quote ?? "").trim().replace(/^["“]+|["”]+$/g, ""), means: String(s?.means ?? "").trim() }))
    .filter((s) => s.means && isQuoteFrom(s.quote, passage))
    .slice(0, 3);
  return steps.length >= 2 ? steps : undefined;
}
