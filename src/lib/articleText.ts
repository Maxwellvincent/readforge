import { JSDOM } from "jsdom";
import { Readability } from "@mozilla/readability";

// Domains that block scrapers or need a login.
export const BLOCKED_DOMAINS = [
  "nytimes.com", "wsj.com", "ft.com", "bloomberg.com",
  "washingtonpost.com", "newyorker.com",
];

export class ArticleFetchError extends Error {
  constructor(message: string, public status: number, public blocked = false) {
    super(message);
  }
}

/** Full readable text of an article page (Mozilla Readability). */
export async function extractArticleText(url: string, timeoutMs = 10000) {
  let hostname: string;
  try {
    hostname = new URL(url).hostname.replace("www.", "");
  } catch {
    throw new ArticleFetchError("Invalid URL", 400);
  }
  if (BLOCKED_DOMAINS.some((d) => hostname.includes(d))) {
    throw new ArticleFetchError(
      "This publisher doesn't allow full-text access. Read the excerpt or visit their site.",
      403,
      true
    );
  }

  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; ReadForge/1.0; +https://readforge-one.vercel.app)",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.5",
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new ArticleFetchError(`Publisher returned ${res.status}. Try visiting the site directly.`, 502);
  if (!(res.headers.get("content-type") ?? "").includes("html")) {
    throw new ArticleFetchError("Not an HTML page", 422);
  }

  const dom = new JSDOM(await res.text(), { url });
  const parsed = new Readability(dom.window.document).parse();
  if (!parsed?.textContent || parsed.textContent.trim().length < 200) {
    throw new ArticleFetchError(
      "Could not extract article text. The publisher may require a subscription or login.",
      422,
      true
    );
  }

  const text = parsed.textContent
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\t/g, " ")
    .replace(/[ ]{2,}/g, " ")
    .trim();

  return {
    title: parsed.title ?? "",
    byline: parsed.byline ?? "",
    text,
    wordCount: text.split(/\s+/).length,
    siteName: parsed.siteName ?? "",
  };
}
