import Parser from "rss-parser";
import { RSS_FEEDS, articleFromRSSItem } from "@/lib/rss";
import type { Article } from "@/types";
import { wordCount } from "./skills";

const parser = new Parser({
  customFields: { item: [["content:encoded", "content:encoded"]] },
  timeout: 8000,
});

const MIN_WORDS = 160;
const TARGET_WORDS = 220;
const MAX_WORDS = 280;

function shuffle<T>(xs: T[]): T[] {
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

/** A random recent article from the Library feeds with enough body text. */
export async function pickFreshArticle(exclude: string[] = []): Promise<{ article: Article; text: string } | null> {
  for (const feed of shuffle(RSS_FEEDS).slice(0, 4)) {
    try {
      const parsed = await parser.parseURL(feed.url);
      const candidates = shuffle(
        parsed.items.slice(0, 15).map((item) => articleFromRSSItem(item, feed))
      ).filter((a) => !exclude.includes(a.id) && wordCount(a.content) >= MIN_WORDS + 40);
      for (const article of candidates) {
        const text = excerpt(article.content);
        if (text) return { article, text };
      }
    } catch {
      // feed down or slow; try the next one
    }
  }
  return null;
}
