"use client";

import { useParams, useSearchParams } from "next/navigation";
import { ArticleReader } from "@/components/reader/ArticleReader";
import type { Article } from "@/types";
import { Suspense } from "react";

function ReaderInner() {
  const params = useSearchParams();
  const data = params.get("data");
  let article: Article | null = null;
  try {
    if (data) article = JSON.parse(decodeURIComponent(data));
  } catch {}

  // StatPearls links work without ?data=, so they can be bookmarked or shared.
  const { id } = useParams<{ id: string }>();
  const nbk = id.match(/^statpearls-(NBK\d+)-\d+$/)?.[1];
  if (!article && nbk) {
    article = {
      id,
      title: "StatPearls",
      source: "StatPearls",
      source_url: `https://www.ncbi.nlm.nih.gov/books/${nbk}/`,
      content: "",
      excerpt: "",
      published_at: "",
      topic: ["Medicine"],
      reading_level: "professional",
      flesch_score: 0,
      word_count: 0,
      estimated_wpm: 0,
      essay_type: "expository",
      cached_at: "",
    };
  }

  if (!article) {
    return (
      <div className="p-8 text-center text-muted-foreground">
        Article not found.
      </div>
    );
  }
  return <ArticleReader article={article} />;
}

export default function ArticleReaderPage() {
  return (
    <Suspense>
      <ReaderInner />
    </Suspense>
  );
}
