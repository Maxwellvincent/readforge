"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2, Plus, RotateCcw, X } from "lucide-react";
import { api } from "@/components/training/shared";
import { MIN_LEVEL_WORDS, words } from "@/lib/speed/passage";
import { SAMPLE_TEXTS } from "@/lib/speed/samples";
import { FICTION, MAX_TOPICS, type SpeedText, type SpeedTextsResponse, type SpeedTopics, type TextKind } from "@/lib/speed/types";
import { cn, levelBadgeColor, levelLabel } from "@/lib/utils";

// "(manga)" keeps the search on the series: "Bleach" alone is also a chemical.
const SUGGESTIONS: { group: string; topics: string[] }[] = [
  { group: "Anime", topics: ["Dragon Ball (manga)", "Bleach (manga)", "Naruto (manga)", "One Piece (manga)"] },
  { group: "Medicine", topics: ["Heart failure", "Asthma", "Sickle cell disease", "Myasthenia gravis"] },
  { group: "More", topics: ["Space exploration", "Ancient history", "Psychology", "Martial arts"] },
];

const CHOSEN_KEY = "speed-topics";

type Loaded = { texts: SpeedText[]; matched: number; fallback: boolean };

const chip = (on: boolean) =>
  cn(
    "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-colors",
    on
      ? "bg-[color-mix(in_oklab,var(--sage)_28%,transparent)] border-primary/50 text-foreground font-medium"
      : "border-border text-foreground hover:border-primary/40"
  );

function savedChoice(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(CHOSEN_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Topics to read about, and full-titled texts on them. */
export function TextPicker({ kind, selectedKey, onPick }: { kind: TextKind; selectedKey: string | null; onPick: (t: SpeedText | null) => void }) {
  const [topics, setTopics] = useState<SpeedTopics>({ interests: [], added: [] });
  // Null until this browser's last choice is read; empty means every topic.
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [lists, setLists] = useState<Partial<Record<TextKind, Loaded>>>({});
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const request = useRef(0);
  const pick = useRef(onPick);
  useEffect(() => {
    pick.current = onPick;
  });

  const load = useCallback(async (which: TextKind, from: string[]) => {
    const mine = ++request.current;
    setError(null);
    let next: Loaded;
    try {
      const query = new URLSearchParams([["kind", which], ...from.map((t) => ["topic", t])]);
      const d = await api<SpeedTextsResponse>(`/api/speed/texts?${query}`);
      if (mine !== request.current) return;
      setTopics(d.topics);
      next = { texts: d.texts, matched: d.matched, fallback: false };
    } catch (e) {
      if (mine !== request.current) return;
      setError(e instanceof Error ? e.message : "Couldn't load texts.");
      next = { texts: [], matched: 0, fallback: false };
    }
    if (!next.texts.length && which === "curated") next = { texts: SAMPLE_TEXTS, matched: 0, fallback: true };
    setLists((l) => ({ ...l, [which]: next }));
    pick.current(next.texts[0] ?? null);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setChosen(savedChoice());
  }, []);

  const list = lists[kind];
  // Leaving a tab drops its unfinished load, so a late answer can't swap the text you're reading.
  useEffect(() => {
    if (list) pick.current(list.texts[0] ?? null);
    const latest = request;
    return () => {
      latest.current++;
    };
    // Only when the tab changes: load() picks for a new list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  // Each tab loads the first time it's opened, and again when the topics change.
  // The short wait lets several topics be tapped in a row.
  useEffect(() => {
    if (!chosen || list) return;
    const t = setTimeout(() => load(kind, chosen), 400);
    return () => clearTimeout(t);
  }, [kind, chosen, list, load]);

  function choose(next: string[]) {
    request.current++; // drop any answer for the old choice
    setChosen(next);
    setLists({});
    pick.current(null);
    localStorage.setItem(CHOSEN_KEY, JSON.stringify(next));
  }

  async function saveAdded(added: string[], nextChosen: string[]) {
    setSaving(true);
    setError(null);
    try {
      const d = await api<{ added: string[] }>("/api/speed/texts", { added });
      setTopics((t) => ({ ...t, added: d.added }));
      setDraft("");
      choose(nextChosen);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save your topics.");
    } finally {
      setSaving(false);
    }
  }

  const all = [...topics.interests, ...topics.added];
  const active = (chosen ?? []).filter((t) => t === FICTION || all.includes(t));
  const full = topics.added.length >= MAX_TOPICS;

  function add(topic: string) {
    const t = topic.trim().slice(0, 80);
    if (!t) return;
    const known = [...all, FICTION].find((x) => x.toLowerCase() === t.toLowerCase());
    // A new topic is one you want to read now, so it joins the chosen ones.
    if (known) choose([...new Set([...active, known])]);
    else saveAdded([...topics.added, t], [...active, t]);
  }

  const toggle = (t: string) => choose(active.includes(t) ? active.filter((x) => x !== t) : [...active, t]);
  const waiting = !list;
  const selected = list?.texts.find((t) => t.key === selectedKey);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-3" role="group" aria-label="Topics">
        <button type="button" className={chip(!active.length)} aria-pressed={!active.length} onClick={() => choose([])}>
          All topics
        </button>
        {all.map((t) => (
          <span key={t} className={chip(active.includes(t))}>
            <button type="button" aria-pressed={active.includes(t)} onClick={() => toggle(t)} className="text-left">
              {t}
            </button>
            {topics.added.includes(t) && (
              <button
                type="button"
                aria-label={`Remove ${t}`}
                disabled={saving}
                onClick={() => saveAdded(topics.added.filter((x) => x !== t), active.filter((x) => x !== t))}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </span>
        ))}
        <button type="button" className={chip(active.includes(FICTION))} aria-pressed={active.includes(FICTION)} onClick={() => toggle(FICTION)}>
          {FICTION}
        </button>
        <button type="button" className={cn(chip(false), "border-dashed")} aria-expanded={adding} onClick={() => setAdding((a) => !a)}>
          <Plus className="w-3.5 h-3.5" /> Add topics
        </button>
      </div>

      {adding && (
        <div className="rounded-xl border border-border p-4 mb-4 space-y-3">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add(draft);
            }}
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-label="New topic"
              placeholder="Any topic, e.g. lupus or samurai"
              maxLength={80}
              className="flex-1 min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={saving || full || !draft.trim()}
              className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              Add
            </button>
          </form>
          {SUGGESTIONS.map((s) => {
            const left = s.topics.filter((t) => !all.some((x) => x.toLowerCase() === t.toLowerCase()));
            return left.length ? (
              <div key={s.group} className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground w-20">{s.group}</span>
                {left.map((t) => (
                  <button key={t} type="button" disabled={saving || full} onClick={() => add(t)} className={cn(chip(false), "disabled:opacity-50")}>
                    <Plus className="w-3.5 h-3.5" /> {t}
                  </button>
                ))}
              </div>
            ) : null;
          })}
          {full && <p className="text-sm text-muted-foreground">That&apos;s {MAX_TOPICS} topics. Remove one to add another.</p>}
        </div>
      )}

      {error && <p role="alert" className="text-sm text-[var(--rose-ink)] mb-3">{error}</p>}

      {waiting ? (
        <p className="flex items-center gap-2 py-8 text-sm text-muted-foreground" role="status">
          <Loader2 className="w-4 h-4 animate-spin" /> Finding texts on your topics…
        </p>
      ) : (
        <>
          {list.fallback && (
            <p className="text-sm text-[var(--sand-ink)] mb-3">
              No texts came back for these topics just now. These built-in samples are short, so they&apos;re practice only. Tap New texts to try again.
            </p>
          )}
          {kind === "live" && list.texts.length > 0 && list.matched === 0 && all.length > 0 && (
            <p className="text-sm text-muted-foreground mb-3">No recent article matches these topics, so here are others. Curated has more on your topics.</p>
          )}
          {!list.texts.length && (
            <p className="text-sm text-muted-foreground py-4">No full-length articles right now. Try Curated.</p>
          )}
          <div className="grid md:grid-cols-2 gap-3 mb-3">
            {list.texts.map((t) => {
              const on = t.key === selectedKey;
              return (
                <button
                  key={t.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onPick(t)}
                  className={cn(
                    "flex flex-col justify-start text-left rounded-lg border px-4 py-3 transition-colors",
                    on ? "bg-[color-mix(in_oklab,var(--sage)_28%,transparent)] border-primary/50" : "border-border hover:border-primary/40"
                  )}
                >
                  <span className="block text-base font-medium leading-snug text-foreground mb-2 break-words">{t.title}</span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                    <span className={`px-1.5 py-0.5 rounded ${levelBadgeColor(t.level)}`}>{levelLabel(t.level)}</span>
                    <span>{t.source}</span>
                    <span>{words(t.text)} words</span>
                  </span>
                  {t.topic && <span className="block mt-1 text-sm text-muted-foreground">Topic: {t.topic}</span>}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-start justify-between gap-3 text-sm text-muted-foreground">
            <div className="min-w-0 flex-1">
              {selected && !list.fallback && (
                <p>
                  {selected.author && <>By {selected.author.replace(/\.$/, "")}. </>}
                  Passage from {selected.source}
                  {selected.license && <> ({selected.license})</>}.{" "}
                  {selected.url && (
                    <a href={selected.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline text-foreground">
                      {selected.source === "The Conversation" ? "Read the full article on The Conversation" : "Read the whole thing"} <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </p>
              )}
              <p className="mt-1">Quiz at the end. 70% or more on a text of {MIN_LEVEL_WORDS}+ words levels you up.</p>
            </div>
            <button type="button" onClick={() => choose(active)} className="inline-flex items-center gap-1.5 text-foreground hover:underline">
              <RotateCcw className="w-3.5 h-3.5" /> New texts
            </button>
          </div>
        </>
      )}
    </div>
  );
}
