"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, X, ExternalLink, FlaskConical, Newspaper } from "lucide-react";
import type { FeedItem } from "@/lib/training/fresh";
import { api, ErrorBox, GhostButton, PageHeader, Panel, PrimaryButton } from "./shared";

const SUGGESTIONS = [
  "artificial intelligence interventional radiology",
  "artificial intelligence emergency medicine",
  "large language models clinical decision support",
];

export function InterestFeed() {
  const router = useRouter();
  const [interests, setInterests] = useState<string[] | null>(null);
  const [draft, setDraft] = useState("");
  const [items, setItems] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const d = await api<{ interests: string[]; items: FeedItem[] }>("/api/training/interests");
      setInterests(d.interests);
      setItems(d.items);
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

  function train(item: FeedItem) {
    sessionStorage.setItem("scouter-item", JSON.stringify(item));
    router.push("/train/diagnostic");
  }

  const list = interests ?? [];

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <PageHeader
        title="My Interests"
        subtitle="Stay current on what you care about, and turn any of it into a Scouter passage."
        icon={<Sparkles className="w-6 h-6 text-sky-400" />}
      />

      <Panel className="space-y-4 mb-6">
        <div className="flex flex-wrap gap-2">
          {list.map((i) => (
            <span key={i} className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-sky-500/15 text-sky-300 text-sm">
              {i}
              <button aria-label={`Remove ${i}`} onClick={() => save(list.filter((x) => x !== i))} className="hover:text-foreground">
                <X className="w-3.5 h-3.5" />
              </button>
            </span>
          ))}
          {list.length === 0 && !loading && <p className="text-sm text-muted-foreground">No interests yet.</p>}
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
            placeholder="e.g. artificial intelligence interventional radiology"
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
          Research comes from PubMed (newest first, past year). Articles come from your Library feeds when their titles match.
        </p>
      </Panel>

      <ErrorBox message={error} />
      {loading && <p className="text-sm text-muted-foreground">Checking PubMed and your feeds…</p>}
      {!loading && list.length > 0 && items.length === 0 && (
        <p className="text-sm text-muted-foreground">Nothing new matched. Try broader wording.</p>
      )}

      <div className="space-y-3">
        {items.map((it) => (
          <Panel key={it.key} className="p-5">
            <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
              {it.kind === "paper" ? <FlaskConical className="w-3.5 h-3.5 text-sky-400" /> : <Newspaper className="w-3.5 h-3.5 text-emerald-400" />}
              <span>{it.kind === "paper" ? "Research" : "Article"}</span>·<span>{it.source}</span>
              {it.date && <>·<span>{it.kind === "paper" ? it.date : new Date(it.date).toLocaleDateString()}</span></>}
            </div>
            <p className="font-medium">{it.title}</p>
            {it.summary && <p className="text-sm text-muted-foreground mt-1 line-clamp-3">{it.summary}</p>}
            <div className="flex gap-2 mt-3">
              <PrimaryButton onClick={() => train(it)}>Train on this</PrimaryButton>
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
        ))}
      </div>
    </div>
  );
}
