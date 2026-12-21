"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, X, ExternalLink, FlaskConical, Newspaper, Search, Bookmark, Quote, Settings2 } from "lucide-react";
import type { FeedItem, InterestTopic } from "@/lib/training/fresh";
import { cn } from "@/lib/utils";
import { api, ErrorBox, GhostButton, PageHeader, Panel, PrimaryButton } from "./shared";

const SUGGESTIONS = [
  "artificial intelligence and interventional radiology",
  "artificial intelligence and emergency medicine",
  "large language models and clinical decision support",
];

type Sort = "popular" | "cited" | "newest";
type Kind = "all" | "paper" | "article";
const PAGE = 10;
const KEPT_TAB = "__kept__";

function ageYears(date: string): number {
  const t = new Date(date).getTime();
  return Number.isFinite(t) ? (Date.now() - t) / (365.25 * 864e5) : 0;
}

/** Papers over a year old need some citations to count as "well cited"; new ones get a pass. */
function wellCited(it: FeedItem): boolean {
  if (it.kind !== "paper" || it.citations === undefined) return true;
  const age = ageYears(it.date);
  if (age < 1) return true;
  return it.citations >= Math.min(25, Math.round(5 * age));
}

function sortItems(items: FeedItem[], sort: Sort): FeedItem[] {
  const time = (it: FeedItem) => new Date(it.date).getTime() || 0;
  const by: Record<Sort, (a: FeedItem, b: FeedItem) => number> = {
    // Popular: being cited right now (this year + last); articles fall back to recency.
    popular: (a, b) => (b.recentCitations ?? -1) - (a.recentCitations ?? -1) || (b.citations ?? -1) - (a.citations ?? -1) || time(b) - time(a),
    cited: (a, b) => (b.citations ?? -1) - (a.citations ?? -1) || time(b) - time(a),
    newest: (a, b) => time(b) - time(a),
  };
  return [...items].sort(by[sort]);
}

function showDate(date: string): string {
  const d = new Date(date);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString(undefined, { month: "short", year: "numeric" }) : date;
}

export function InterestFeed() {
  const router = useRouter();
  const [interests, setInterests] = useState<string[] | null>(null);
  const [draft, setDraft] = useState("");
  const [topics, setTopics] = useState<InterestTopic[]>([]);
  const [kept, setKept] = useState<FeedItem[]>([]);
  const [tab, setTab] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>("popular");
  const [years, setYears] = useState(7);
  const [kind, setKind] = useState<Kind>("all");
  const [onlyCited, setOnlyCited] = useState(true);
  const [shown, setShown] = useState(PAGE);
  const [manage, setManage] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<FeedItem[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const d = await api<{ interests: string[]; topics?: InterestTopic[]; kept?: FeedItem[] }>("/api/training/interests");
      setInterests(d.interests);
      setTopics(d.topics ?? []);
      setKept(d.kept ?? []);
      setTab((t) => (t && (t === KEPT_TAB || d.interests.includes(t)) ? t : d.interests[0] ?? KEPT_TAB));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your feed");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, []);

  async function save(next: string[]) {
    setSaving(true);
    try {
      const d = await api<{ interests: string[] }>("/api/training/interests", { interests: next });
      setInterests(d.interests);
      setDraft("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save");
    } finally {
      setSaving(false);
    }
  }

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return setResults(null);
    setSearching(true);
    setError(null);
    try {
      const d = await api<{ results: FeedItem[] }>(`/api/training/interests?search=${encodeURIComponent(query.trim())}`);
      setResults(d.results);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setSearching(false);
    }
  }

  function train(item: FeedItem) {
    sessionStorage.setItem("scouter-item", JSON.stringify(item));
    router.push("/train/diagnostic");
  }

  const list = interests ?? [];
  const keptKeys = useMemo(() => new Set(kept.map((k) => k.key)), [kept]);
  const visible = useMemo(() => {
    const raw = tab === KEPT_TAB ? kept : topics.find((t) => t.interest === tab)?.items ?? [];
    return sortItems(
        raw.filter(
          (it) =>
            (kind === "all" || it.kind === kind) &&
            ageYears(it.date) <= years &&
            (!onlyCited || tab === KEPT_TAB || wellCited(it)),
        ),
        sort,
      );
  }, [kept, topics, kind, years, onlyCited, sort, tab]);

  function pickTab(t: string) {
    setTab(t);
    setShown(PAGE);
  }

  const chip = (active: boolean) =>
    cn("px-3 py-1.5 rounded-lg text-sm whitespace-nowrap", active ? "bg-sky-500/15 text-sky-500" : "text-muted-foreground hover:text-foreground");

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <PageHeader
        title="My Interests"
        subtitle="Stay current on what you care about, and turn any of it into a Scouter passage."
        icon={<Sparkles className="w-6 h-6 text-sky-400" />}
      />

      <form onSubmit={search} className="flex gap-2 mb-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!e.target.value) setResults(null);
            }}
            placeholder="Search everything: kept, last 2 weeks, and all of PubMed"
            className="w-full rounded-xl border border-border bg-background pl-9 pr-3 py-2 text-sm"
          />
        </div>
        <PrimaryButton type="submit" loading={searching} disabled={!query.trim()}>
          Search
        </PrimaryButton>
        <GhostButton type="button" onClick={() => setManage((m) => !m)} aria-label="Manage interests">
          <Settings2 className="w-4 h-4" />
        </GhostButton>
      </form>

      {(manage || (!loading && list.length === 0)) && (
        <Panel className="space-y-4 mb-4">
          <div className="flex flex-wrap gap-2">
            {list.map((i) => (
              <span key={i} className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-sky-500/15 text-sky-500 text-sm">
                {i}
                <button aria-label={`Remove ${i}`} onClick={() => save(list.filter((x) => x !== i))} className="hover:text-foreground">
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}
            {list.length === 0 && <p className="text-sm text-muted-foreground">No interests yet.</p>}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (draft.trim()) save([...list, draft.trim()]);
            }}
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="e.g. artificial intelligence and interventional radiology"
              className="flex-1 rounded-xl border border-border bg-background px-3 py-2 text-sm"
            />
            <PrimaryButton type="submit" loading={saving} disabled={!draft.trim()}>
              Add
            </PrimaryButton>
          </form>
          {list.length === 0 && (
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <GhostButton key={s} onClick={() => save([...list, s])}>
                  + {s}
                </GhostButton>
              ))}
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            Use &ldquo;and&rdquo; to require both ideas, e.g. &ldquo;artificial intelligence and interventional radiology&rdquo;. Research comes from
            OpenAlex (with citation counts, last 7 years), articles from your Library feeds. Every 2 weeks the 10 best matches are kept for good.
          </p>
        </Panel>
      )}

      <ErrorBox message={error} />

      {results ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">{results.length} results for “{query}”</p>
            <GhostButton onClick={() => { setResults(null); setQuery(""); }}>Clear</GhostButton>
          </div>
          {results.map((it) => (
            <ItemCard key={it.key} it={it} kept={keptKeys.has(it.key)} onTrain={train} />
          ))}
        </div>
      ) : (
        <>
          {/* One tab per interest */}
          <div className="flex gap-1 border border-border rounded-xl p-1 mb-3 overflow-x-auto">
            {list.map((i) => (
              <button key={i} onClick={() => pickTab(i)} className={chip(tab === i)} title={i}>
                {i.length > 32 ? `${i.slice(0, 30)}…` : i}
                <span className="ml-1 text-xs opacity-60">{topics.find((t) => t.interest === i)?.items.length ?? ""}</span>
              </button>
            ))}
            <button onClick={() => pickTab(KEPT_TAB)} className={chip(tab === KEPT_TAB)}>
              <Bookmark className="w-3.5 h-3.5 inline -mt-0.5 mr-1" />
              Kept ({kept.length})
            </button>
          </div>

          {/* Sort and filter */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-4 text-sm">
            <label className="flex items-center gap-1.5 text-muted-foreground">
              Sort
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded-lg border border-border bg-background px-2 py-1 text-foreground">
                <option value="popular">Popular now</option>
                <option value="cited">Most cited</option>
                <option value="newest">Newest</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-muted-foreground">
              From the last
              <select value={years} onChange={(e) => { setYears(Number(e.target.value)); setShown(PAGE); }} className="rounded-lg border border-border bg-background px-2 py-1 text-foreground">
                {[1, 2, 3, 5, 7].map((y) => (
                  <option key={y} value={y}>{y} {y === 1 ? "year" : "years"}</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-muted-foreground">
              Show
              <select value={kind} onChange={(e) => { setKind(e.target.value as Kind); setShown(PAGE); }} className="rounded-lg border border-border bg-background px-2 py-1 text-foreground">
                <option value="all">Research + articles</option>
                <option value="paper">Research only</option>
                <option value="article">Articles only</option>
              </select>
            </label>
            {tab !== KEPT_TAB && (
              <label className="flex items-center gap-1.5 text-muted-foreground cursor-pointer" title="Papers over a year old need about 5 citations per year (25 max). Newer papers always show.">
                <input type="checkbox" checked={onlyCited} onChange={(e) => { setOnlyCited(e.target.checked); setShown(PAGE); }} className="accent-sky-500" />
                Well-cited only
              </label>
            )}
          </div>

          {loading && <p className="text-sm text-muted-foreground">Checking research and your feeds…</p>}
          {!loading && list.length > 0 && visible.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {tab === KEPT_TAB ? "Your best matches collect here, 10 every 2 weeks." : "Nothing matches these filters. Try more years or turn off Well-cited only."}
            </p>
          )}
          <div className="space-y-3">
            {visible.slice(0, shown).map((it) => (
              <ItemCard key={it.key} it={it} kept={tab === KEPT_TAB || keptKeys.has(it.key)} onTrain={train} />
            ))}
          </div>
          {visible.length > shown && (
            <div className="mt-4 text-center">
              <GhostButton onClick={() => setShown((n) => n + PAGE)}>
                Show more ({visible.length - shown} left)
              </GhostButton>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ItemCard({ it, kept, onTrain }: { it: FeedItem; kept: boolean; onTrain: (it: FeedItem) => void }) {
  return (
    <Panel className="p-5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground mb-1">
        {it.kind === "paper" ? <FlaskConical className="w-3.5 h-3.5 text-sky-400" /> : <Newspaper className="w-3.5 h-3.5 text-emerald-400" />}
        <span>{it.kind === "paper" ? "Research" : "Article"}</span>·<span className="truncate max-w-[16rem]">{it.source}</span>
        {it.date && <>·<span>{showDate(it.date)}</span></>}
        {it.citations !== undefined && (
          <>
            ·
            <span className="inline-flex items-center gap-1" title={`${it.recentCitations ?? 0} citations this year and last`}>
              <Quote className="w-3 h-3" /> {it.citations.toLocaleString()} cited
            </span>
          </>
        )}
        {kept && (
          <span className="ml-auto inline-flex items-center gap-1 text-amber-500">
            <Bookmark className="w-3 h-3" /> Kept
          </span>
        )}
      </div>
      <p className="font-medium">{it.title}</p>
      {it.summary && <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{it.summary}</p>}
      <div className="flex gap-2 mt-3">
        <PrimaryButton onClick={() => onTrain(it)}>Train on this</PrimaryButton>
        <a
          href={it.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border text-sm hover:bg-accent"
        >
          Read <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    </Panel>
  );
}
