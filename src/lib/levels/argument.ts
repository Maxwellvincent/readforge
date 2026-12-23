// Reading an argument's parts out of an AI reply, and checking quotations. Client-safe.

export interface ArgumentMap {
  claim: string;
  evidence: string[];
  /** The unstated link from the evidence to the claim. */
  gap: string;
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** The argument taken apart, or undefined when the reply left a part out. */
export function argumentMap(raw: unknown): ArgumentMap | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  const claim = text(o.claim ?? o.conclusion);
  const list = Array.isArray(o.evidence) ? o.evidence : [o.evidence];
  const evidence = list.map(text).filter(Boolean).slice(0, 3);
  const gap = text(o.gap ?? o.assumption);
  return claim && evidence.length && gap ? { claim, evidence, gap } : undefined;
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
