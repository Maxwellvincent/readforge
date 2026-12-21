"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BookA, Brain, Plus, RotateCcw, Trash2, Trophy } from "lucide-react";
import type { WordInfo } from "@/lib/vocab/ai";
import type { WordEntry } from "@/lib/vocab/store";
import { GRADE_LABELS, MASTERED_STABILITY_DAYS, quizKind, type Grade, type QuizKind } from "@/lib/vocab/shared";
import { cn } from "@/lib/utils";
import { api, ErrorBox, GhostButton, PageHeader, Panel, PrimaryButton, ScorePill, TextArea } from "./shared";

type Tab = "review" | "add" | "words";

function isDue(w: WordEntry, now: number) {
  return !w.mastered && new Date(w.dueAt).getTime() <= now;
}

function days(d: number) {
  if (d < 1) return "<1d";
  if (d < 30) return `${Math.round(d)}d`;
  if (d < 365) return `${Math.round(d / 30)}mo`;
  return `${(d / 365).toFixed(1)}y`;
}

export function WordBank() {
  const [tab, setTab] = useState<Tab>("review");
  const [words, setWords] = useState<WordEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/vocab");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
      setWords(data.words);
      setNow(Date.now());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your words");
      setWords([]);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const due = useMemo(() => (words ?? []).filter((w) => isDue(w, now)), [words, now]);
  const mastered = (words ?? []).filter((w) => w.mastered).length;
  const learning = (words?.length ?? 0) - mastered;

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <PageHeader
        title="Word Bank"
        subtitle="Words you meet while reading. Learn the roots, write the meaning yourself, and FSRS brings each one back just before you'd forget it."
        icon={<BookA className="w-6 h-6 text-violet-400" />}
      />

      <div className="grid grid-cols-3 gap-3 mb-6">
        <Stat label="Due now" value={due.length} />
        <Stat label="Learning" value={learning} />
        <Stat label="Mastered" value={mastered} icon={<Trophy className="w-4 h-4 text-amber-400" />} />
      </div>

      <div className="flex gap-1 border border-border rounded-xl p-1 mb-6 text-sm w-fit">
        {(
          [
            ["review", `Review${due.length ? ` (${due.length})` : ""}`],
            ["add", "Add a word"],
            ["words", "My words"],
          ] as [Tab, string][]
        ).map(([t, label]) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn("px-3 py-1.5 rounded-lg", tab === t ? "bg-violet-500/15 text-violet-500" : "text-muted-foreground")}
          >
            {label}
          </button>
        ))}
      </div>

      <ErrorBox message={error} />

      {words === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : tab === "review" ? (
        <ReviewQueue due={due} onDone={load} onAdd={() => setTab("add")} />
      ) : tab === "add" ? (
        <Panel>
          <AddWordForm
            onSaved={() => {
              load();
            }}
          />
        </Panel>
      ) : (
        <WordList words={words} onChange={load} />
      )}
    </div>
  );
}

function Stat({ label, value, icon }: { label: string; value: number; icon?: React.ReactNode }) {
  return (
    <div className="bg-card border border-border rounded-2xl px-4 py-3">
      <p className="text-xs text-muted-foreground flex items-center gap-1">
        {icon} {label}
      </p>
      <p className="text-2xl font-bold">{value}</p>
    </div>
  );
}

function Roots({ w }: { w: Pick<WordInfo, "roots" | "etymology"> }) {
  if (!w.roots?.length) return null;
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-2">
        {w.roots.map((r, i) => (
          <span key={i} className="text-xs bg-violet-500/10 border border-violet-500/20 rounded-lg px-2 py-1">
            <b>{r.part}</b> = {r.meaning}
            {r.origin && <span className="text-muted-foreground"> · {r.origin}</span>}
          </span>
        ))}
      </div>
      {w.etymology && <p className="text-xs text-muted-foreground">{w.etymology}</p>}
    </div>
  );
}

// ── Add ──

export function AddWordForm({
  initialWord = "",
  context = "",
  source = "",
  onSaved,
}: {
  initialWord?: string;
  context?: string;
  source?: string;
  onSaved?: (w: WordEntry) => void;
}) {
  const [word, setWord] = useState(initialWord);
  const [ctx, setCtx] = useState(context);
  const [info, setInfo] = useState<WordInfo | null>(null);
  const [meaning, setMeaning] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  async function lookUp() {
    setLoading(true);
    setError(null);
    setSaved(null);
    try {
      setInfo(await api<WordInfo>("/api/vocab", { action: "define", word, context: ctx }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lookup failed");
    } finally {
      setLoading(false);
    }
  }

  async function save() {
    if (!info) return;
    setLoading(true);
    setError(null);
    try {
      const w = await api<WordEntry>("/api/vocab", { action: "save", ...info, myMeaning: meaning, context: ctx, source });
      setSaved(w.word);
      setInfo(null);
      setWord("");
      setCtx("");
      setMeaning("");
      onSaved?.(w);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      {saved && <p className="text-sm text-emerald-500">Saved “{saved}”. First quiz tomorrow.</p>}
      <div className="flex gap-2">
        <input
          value={word}
          onChange={(e) => setWord(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && word.trim() && lookUp()}
          placeholder="Word or short phrase, e.g. hepatomegaly"
          className="flex-1 rounded-xl border border-border bg-background px-3 py-2 text-sm"
        />
        <PrimaryButton loading={loading && !info} disabled={!word.trim()} onClick={lookUp}>
          Look up
        </PrimaryButton>
      </div>
      <TextArea
        rows={2}
        className="min-h-0"
        value={ctx}
        onChange={(e) => setCtx(e.target.value)}
        placeholder="Optional: the sentence where you saw it (gives the right sense)"
      />

      {info && (
        <div className="space-y-3 border-t border-border pt-4">
          <p>
            <span className="text-lg font-semibold">{info.word}</span>{" "}
            <span className="text-sm text-muted-foreground italic">{info.partOfSpeech}</span>
          </p>
          <Roots w={info} />
          <p className="text-sm">{info.definition}</p>
          {info.example && <p className="text-sm text-muted-foreground italic">“{info.example}”</p>}
          <div>
            <p className="text-sm font-medium mb-1">Now in your own words</p>
            <p className="text-xs text-muted-foreground mb-2">
              Don&apos;t copy the definition. Link it to something you know, e.g. the roots, a patient, a picture.
            </p>
            <TextArea rows={3} className="min-h-0" value={meaning} onChange={(e) => setMeaning(e.target.value)} />
          </div>
          <PrimaryButton loading={loading} disabled={meaning.trim().length < 3} onClick={save}>
            <Plus className="w-4 h-4" /> Add to Word Bank
          </PrimaryButton>
        </div>
      )}
      <ErrorBox message={error} />
    </div>
  );
}

// ── Review ──

interface Check {
  score: number;
  feedback: string;
  suggested: Grade;
  intervals: Record<Grade, number>;
}

function ReviewQueue({ due, onDone, onAdd }: { due: WordEntry[]; onDone: () => void; onAdd: () => void }) {
  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState("");
  const [check, setCheck] = useState<Check | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneCount, setDoneCount] = useState(0);

  const w = due[i];
  const kind: QuizKind | null = w ? quizKind(w.reviews, w.clozes.length > 0) : null;
  const cloze = w && kind === "cloze" ? w.clozes[w.reviews % w.clozes.length] : null;

  if (!w) {
    return (
      <Panel className="text-center space-y-3">
        <Brain className="w-8 h-8 mx-auto text-violet-400" />
        <p className="font-medium">{doneCount ? `Done: ${doneCount} reviewed.` : "Nothing due right now."}</p>
        <p className="text-sm text-muted-foreground">FSRS will bring words back when they&apos;re about to slip.</p>
        <div className="flex justify-center gap-2">
          <GhostButton onClick={onAdd}>
            <Plus className="w-4 h-4" /> Add a word
          </GhostButton>
          {doneCount > 0 && <GhostButton onClick={onDone}>Refresh</GhostButton>}
        </div>
      </Panel>
    );
  }

  async function submit() {
    setLoading(true);
    setError(null);
    try {
      setCheck(await api<Check>("/api/vocab/review", { action: "check", id: w.id, kind, answer }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Grading failed");
    } finally {
      setLoading(false);
    }
  }

  async function rate(grade: Grade) {
    setLoading(true);
    setError(null);
    try {
      await api("/api/vocab/review", { action: "rate", id: w.id, grade });
      setDoneCount((n) => n + 1);
      setI((n) => n + 1);
      setAnswer("");
      setCheck(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Panel className="space-y-4">
      <p className="text-xs text-muted-foreground">
        {i + 1} of {due.length} ·{" "}
        {kind === "explain" ? "Explain it" : kind === "cloze" ? "Fill the blank" : "Use it in a sentence"}
      </p>

      {kind === "cloze" && cloze ? (
        <p className="text-lg leading-relaxed">{cloze}</p>
      ) : (
        <div>
          <p className="text-2xl font-semibold">{w.word}</p>
          {w.context && kind === "explain" && <p className="text-sm text-muted-foreground mt-1 italic">“{w.context}”</p>}
        </div>
      )}

      {kind === "cloze" ? (
        <input
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !check && answer.trim() && submit()}
          disabled={!!check}
          placeholder="The missing word"
          className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
        />
      ) : (
        <TextArea
          rows={3}
          className="min-h-0"
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          disabled={!!check}
          placeholder={kind === "explain" ? "What does it mean? Your words." : "Write your own sentence using it"}
        />
      )}

      <ErrorBox message={error} />

      {!check ? (
        <div className="flex gap-2">
          <PrimaryButton loading={loading} disabled={!answer.trim()} onClick={submit}>
            Check
          </PrimaryButton>
          <GhostButton
            onClick={() => setCheck({ score: 0, feedback: "Shown without answering.", suggested: 1, intervals: { 1: 0, 2: 0, 3: 0, 4: 0 } })}
          >
            I don&apos;t know
          </GhostButton>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <ScorePill score={check.score} />
            <p className="text-sm">{check.feedback}</p>
          </div>
          <div className="bg-muted/30 rounded-xl p-4 space-y-2">
            <p className="font-semibold">
              {w.word} <span className="text-sm text-muted-foreground italic font-normal">{w.partOfSpeech}</span>
            </p>
            <Roots w={w} />
            <p className="text-sm">{w.definition}</p>
            <p className="text-sm">
              <span className="text-muted-foreground">Your meaning: </span>
              {w.myMeaning}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-2">How well did you know it? (suggested: {GRADE_LABELS[check.suggested]})</p>
            <div className="grid grid-cols-4 gap-2">
              {([1, 2, 3, 4] as Grade[]).map((g) => (
                <button
                  key={g}
                  disabled={loading}
                  onClick={() => rate(g)}
                  className={cn(
                    "rounded-xl border px-2 py-2 text-sm",
                    g === check.suggested ? "border-violet-500 bg-violet-500/10" : "border-border hover:bg-accent",
                    g === 1 && "text-red-500",
                    g === 4 && "text-emerald-500"
                  )}
                >
                  {GRADE_LABELS[g]}
                  {check.intervals[g] > 0 && <span className="block text-xs text-muted-foreground">{days(check.intervals[g])}</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}

// ── List ──

function WordList({ words, onChange }: { words: WordEntry[]; onChange: () => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const shown = words.filter((w) => !q || `${w.word} ${w.definition} ${w.myMeaning}`.toLowerCase().includes(q.toLowerCase()));

  async function act(action: "relearn" | "delete", id: string) {
    await api("/api/vocab", { action, id });
    onChange();
  }

  if (words.length === 0) return <p className="text-sm text-muted-foreground">No words yet. Add one, or highlight a word while reading.</p>;

  return (
    <div className="space-y-3">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search your words"
        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
      />
      {shown.map((w) => {
        const progress = Math.min(100, Math.round(((w.stability ?? 0) / MASTERED_STABILITY_DAYS) * 100));
        return (
          <div key={w.id} className="bg-card border border-border rounded-2xl p-4">
            <button className="w-full text-left" onClick={() => setOpen(open === w.id ? null : w.id)}>
              <div className="flex items-center justify-between gap-3">
                <p className="font-medium">
                  {w.word} {w.mastered && <Trophy className="w-3.5 h-3.5 inline text-amber-400" />}
                </p>
                <span className="text-xs text-muted-foreground">
                  {w.mastered ? "Mastered" : `next ${new Date(w.dueAt).toLocaleDateString()}`}
                </span>
              </div>
              <p className="text-sm text-muted-foreground truncate">{w.myMeaning}</p>
              <div className="h-1 bg-muted rounded-full mt-2" title={`Memory strength: ${w.stability ?? 0} days`}>
                <div className="h-1 rounded-full bg-violet-400" style={{ width: `${progress}%` }} />
              </div>
            </button>
            {open === w.id && (
              <div className="mt-3 space-y-2 text-sm">
                <Roots w={w} />
                <p>{w.definition}</p>
                {w.context && <p className="text-muted-foreground italic">Seen: “{w.context}”</p>}
                <p className="text-xs text-muted-foreground">
                  {w.reviews} reviews · {w.lapses} lapses · memory strength {w.stability ?? 0} days
                  {w.source && ` · from ${w.source}`}
                </p>
                <div className="flex gap-2">
                  {w.mastered && (
                    <GhostButton onClick={() => act("relearn", w.id)}>
                      <RotateCcw className="w-4 h-4" /> Relearn
                    </GhostButton>
                  )}
                  <GhostButton onClick={() => act("delete", w.id)}>
                    <Trash2 className="w-4 h-4" /> Remove
                  </GhostButton>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
