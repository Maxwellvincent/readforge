import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/firebase/session";
import Parser from "rss-parser";
import { RSS_FEEDS, articleFromRSSItem } from "@/lib/rss";
import type { Article } from "@/types";
import { archiveArticles, listArchive, readableOnly, verifyPending } from "@/lib/articleArchive";
import { listKept } from "@/lib/training/keepers";

const parser = new Parser({
  customFields: {
    item: [
      ["content:encoded", "content:encoded"],
      ["media:content", "media:content", { keepArray: false }],
    ],
  },
});

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const source = searchParams.get("source");
  const level = searchParams.get("level");
  const topic = searchParams.get("topic");
  const limit = parseInt(searchParams.get("limit") ?? "30");

  const feeds = source
    ? RSS_FEEDS.filter((f) => f.name === source)
    : RSS_FEEDS;

  const articlePromises = feeds.map(async (feed) => {
    try {
      const parsed = await parser.parseURL(feed.url);
      return parsed.items
        .slice(0, 15)
        .map((item) => articleFromRSSItem(item, feed));
    } catch {
      return [] as Article[];
    }
  });

  const results = await Promise.allSettled(articlePromises);
  const live: Article[] = results
    .flatMap((r) => (r.status === "fulfilled" ? r.value : []))
    .filter((a) => a.content.length > 200 || a.excerpt.length > 100);

  // Keep what the feeds show today, and add everything seen before.
  let archived: Article[] = [];
  try {
    await archiveArticles(live);
    // Check a few unverified articles each visit (bounded so the page stays fast).
    await Promise.race([verifyPending(6).catch(() => {}), new Promise((r) => setTimeout(r, 8000))]);
    archived = await listArchive({ limit: Math.max(limit, 300), source: source ?? undefined });
  } catch (err) {
    console.error("Article archive unavailable:", err);
  }
  const seen = new Set(live.map((a) => a.id));
  // Older items go out as teasers to keep the response small; the reader
  // fetches the full text when it opens one.
  const older = archived
    .filter((a) => !seen.has(a.id))
    .map((a) => ({ ...a, content: a.excerpt }));
  // Articles kept for good (your best interest matches) stay after the 2-week window.
  const keptArticles = (await listKept(user.uid).catch(() => []))
    .map((k) => k.article)
    .filter((a): a is Article => !!a && !seen.has(a.id) && !older.some((o) => o.id === a.id))
    .filter((a) => !source || a.source === source);
  // Readability comes from the archive (live items were just written there).
  const status = new Map(archived.map((a) => [a.id, a.readable]));
  const withStatus = live.map((a) => ({ ...a, readable: status.has(a.id) ? status.get(a.id) : a.readable }));
  // Hide articles whose publisher blocks full text, so the Library only offers what you can read.
  let articles: Article[] = readableOnly([...withStatus, ...older, ...keptArticles]);

  // Filter
  if (level) articles = articles.filter((a) => a.reading_level === level);
  if (topic)
    articles = articles.filter((a) =>
      a.topic.some((t) => t.toLowerCase().includes(topic.toLowerCase()))
    );

  // Sort by publish date desc
  articles.sort(
    (a, b) =>
      new Date(b.published_at).getTime() - new Date(a.published_at).getTime()
  );

  return NextResponse.json(articles.slice(0, limit));
}
