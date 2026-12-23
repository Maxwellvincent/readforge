"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bookmark, BookmarkCheck, Loader2, Search, Stethoscope } from "lucide-react";
import { format } from "date-fns";
import type { Article } from "@/types";
import type { ReviewSummary } from "@/lib/statpearlsProgress";
import { USMLE_OUTLINE_URL, USMLE_TOPICS } from "@/lib/usmleTopics";

const PAGE = 6;

export function StatPearlsTab({ saved, bookmarkedIds, onBookmark, onView }: {
  saved: Article[];
  bookmarkedIds: Set<string>;
  onBookmark: (a: Article) => void;
  onView: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState("");
  const [results, setResults] = useState<Article[]>([]);
  const [shown, setShown] = useState(PAGE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [system, setSystem] = useState(USMLE_TOPICS[0].system);
  const [recent, setRecent] = useState<ReviewSummary[]>([]);
  const [toLearn, setToLearn] = useState<string[]>([]);
  const [view, setView] = useState<"reading" | "saved" | null>(null);

  useEffect(() => {
    fetch("/api/statpearls/progress")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        setRecent(d?.recent ?? []);
        setToLearn(d?.topics ?? []);
      })
      .catch(() => {});
  }, []);

  async function search(q: string) {
    const term = q.trim();
    if (!term) return clear();
    setQuery(term);
    setLoading(true);
    setError("");
    setShown(PAGE);
    try {
      const res = await fetch(`/api/statpearls?q=${encodeURIComponent(term)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Search failed");
      setResults(data.articles ?? []);
    } catch (err) {
      setResults([]);
      setError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setSearched(term);
      setLoading(false);
    }
  }

  function clear() {
    setQuery("");
    setSearched("");
    setResults([]);
    setError("");
  }

  const progress = new Map(recent.map((r) => [r.article.id, r]));
  const showing = view ?? (saved.length || !recent.length ? "saved" : "reading");
  const list = searched ? results : showing === "saved" ? saved : recent.map((r) => r.article);
  const chip = (t: string) => (
    <button
      key={t}
      onClick={() => search(t)}
      className="text-xs px-3 py-1.5 rounded-full border border-border text-muted-foreground hover:border-primary/40 hover:text-primary transition-colors"
    >
      {t}
    </button>
  );

  return (
    <div>
      <form onSubmit={(e) => { e.preventDefault(); search(query); }} className="flex gap-2 mb-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            type="search"
            aria-label="Search StatPearls"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search a disease, drug or procedure..."
            className="w-full bg-card border border-border rounded-lg pl-9 pr-3.5 py-2 text-sm outline-none focus:border-primary transition-colors"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="bg-primary text-primary-foreground px-4 py-2 rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-50 flex items-center gap-2"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />} Search
        </button>
      </form>

      <div className="mb-6 bg-card border border-border rounded-[10px] p-4 space-y-3">
        {toLearn.length > 0 && (
          <div>
            <p className="text-xs font-semibold mb-2">Topics you marked &ldquo;Haven&apos;t learned this yet&rdquo;</p>
            <div className="flex flex-wrap gap-2">{toLearn.map(chip)}</div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="sp-system" className="text-xs font-semibold">Topics by body system</label>
          <select
            id="sp-system"
            value={system}
            onChange={(e) => setSystem(e.target.value)}
            className="bg-background border border-border rounded-lg px-2 py-1 text-xs"
          >
            {USMLE_TOPICS.map((s) => <option key={s.system}>{s.system}</option>)}
          </select>
          <a href={USMLE_OUTLINE_URL} target="_blank" rel="noopener noreferrer" className="text-xs text-muted-foreground hover:text-primary">
            A few from each system in the USMLE outline
          </a>
        </div>
        <div className="flex flex-wrap gap-2">{USMLE_TOPICS.find((s) => s.system === system)?.topics.map(chip)}</div>
      </div>

      {error && <p role="alert" className="text-sm text-destructive mb-4">{error}</p>}

      {loading ? (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: PAGE }).map((_, i) => (
            <div key={i} className="bg-card border border-border rounded-[10px] p-5 animate-pulse h-44" />
          ))}
        </div>
      ) : (
        <>
          {(searched || saved.length > 0 || recent.length > 0) && !error && (
            <div className="flex items-center justify-between mb-4">
              {searched ? (
                <h2 className="font-semibold text-sm">{`Results for “${searched}”`}</h2>
              ) : (
                <div className="flex gap-4">
                  {([["reading", `Opened (${recent.length})`], ["saved", `Saved (${saved.length})`]] as const).map(([v, label]) => (
                    <button
                      key={v}
                      onClick={() => { setView(v); setShown(PAGE); }}
                      aria-pressed={showing === v}
                      className={`text-sm ${showing === v ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {searched && (
                <button onClick={clear} className="text-xs text-primary hover:underline">Clear search</button>
              )}
            </div>
          )}
          {list.length === 0 && !error ? (
            <div className="text-center py-16 text-muted-foreground">
              <Stethoscope className="w-10 h-10 mx-auto mb-3 opacity-30" />
              <p className="text-sm">
                {searched
                  ? "No StatPearls article matches that. Try the full name of the condition."
                  : showing === "reading" ? "Articles you open show up here with how much you've read." : "Search for a condition, then bookmark the ones you want to keep here."}
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {list.slice(0, shown).map((a) => {
                const isSaved = bookmarkedIds.has(a.id);
                return (
                  <div key={a.id} className="relative bg-card border border-border rounded-[10px] p-5 hover:border-primary/40 transition-all group flex flex-col">
                    <button
                      onClick={() => onBookmark(a)}
                      aria-label={isSaved ? `Remove ${a.title} from saved` : `Save ${a.title}`}
                      className="absolute top-3 right-3 p-1.5 rounded-lg text-muted-foreground hover:text-primary transition-colors"
                    >
                      {isSaved ? <BookmarkCheck className="w-4 h-4 text-primary" /> : <Bookmark className="w-4 h-4" />}
                    </button>
                    <Link href={`/library/${a.id}`} onClick={() => onView(a.id)} className="flex flex-col flex-1">
                      <h3 className="font-semibold text-sm leading-snug mb-1 pr-8 group-hover:text-primary transition-colors">{a.title}</h3>
                      {a.author && <p className="text-xs text-muted-foreground mb-2 line-clamp-1">{a.author}</p>}
                      <p className="text-xs text-muted-foreground line-clamp-3 mb-3 flex-1">{a.excerpt}</p>
                      <p className="text-xs text-muted-foreground">
                        {progress.has(a.id) && <span className="text-primary">{progress.get(a.id)!.read} of {progress.get(a.id)!.total} sections read · </span>}
                        {a.archived ? "Archived, no longer updated" : a.published_at ? `Updated ${format(new Date(a.published_at), "MMM yyyy")}` : "StatPearls"}
                      </p>
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
          {list.length > shown && (
            <button
              onClick={() => setShown(shown + PAGE)}
              className="mt-6 mx-auto block text-sm text-primary border border-border rounded-lg px-4 py-2 hover:border-primary/40 transition-colors"
            >
              Show more
            </button>
          )}
        </>
      )}
      <p className="text-xs text-muted-foreground mt-6 text-center">
        StatPearls via NCBI Bookshelf · CC BY-NC-ND 4.0 · For study, not for treating patients
      </p>
    </div>
  );
}
