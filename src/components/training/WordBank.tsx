"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookA, Bookmark, Brain, Pencil, Plus, RotateCcw, Trash2, Trophy } from "lucide-react";
import type { WordInfo } from "@/lib/vocab/ai";
import type { InboxEntry, WordEntry } from "@/lib/vocab/store";
import {
  GENERAL_TOPICS,
  GRADE_LABELS,
  isExtraRoot,
  MASTERED_STABILITY_DAYS,
  MEDICAL_TOPICS,
  quizKind,
  type ExplainGrade,
  type Grade,
  type QuizKind,
  type WordCategory,
} from "@/lib/vocab/shared";
import { cn } from "@/lib/utils";
import type { RootEntry } from "@/lib/vocab/roots";
import { NextOnToday } from "./NextOnToday";
import { RootQuiz, RootsDeck } from "./RootsDeck";
import { WordPacks } from "./WordPacks";
import { api, ErrorBox, GhostButton, PageHeader, Panel, PrimaryButton, ScorePill, TextArea } from "./shared";

type Tab = "review" | "saved" | "add" | "words" | "roots" | "packs";

function isDue(w: Pick<WordEntry, "mastered" | "dueAt">, now: number) {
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
  const [inbox, setInbox] = useState<InboxEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [roots, setRoots] = useState<RootEntry[]>([]);
  /** Graded since the last load, so "Due now" counts down as you review. */
  const [graded, setGraded] = useState(0);

  const load = useCallback(async () => {
    try {
      // Due roots are reviewed in the same sitting as due words. If they can't load, words still work.
      const [res, rootData] = await Promise.all([fetch("/api/vocab"), api<{ roots: RootEntry[] }>("/api/vocab/roots").catch(() => null)]);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
      setWords(data.words);
      setInbox(data.inbox ?? []);
      if (rootData) setRoots(rootData.roots);
      setGraded(0);
      setNow(Date.now());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your words");
      setWords((w) => w ?? []);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  // Patch in place, so editing mid-review doesn't reload the queue.
  const setMeaning = (id: string, myMeaning: string) =>
    setWords((ws) => (ws ?? []).map((w) => (w.id === id ? { ...w, myMeaning } : w)));

  const due = useMemo(() => (words ?? []).filter((w) => isDue(w, now)), [words, now]);
  const dueRoots = useMemo(() => roots.filter((r) => isDue(r, now) && !isExtraRoot(r, now)), [roots, now]);
  const dueLeft = due.length + dueRoots.length - graded;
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
        <Stat label="Due now" value={dueLeft} />
        <Stat label="Learning" value={learning} />
        <Stat label="Mastered" value={mastered} icon={<Trophy className="w-4 h-4 text-amber-400" />} />
      </div>

      <div className="flex gap-1 border border-border rounded-xl p-1 mb-6 text-sm w-fit">
        {(
          [
            ["review", `Review${dueLeft ? ` (${dueLeft})` : ""}`],
            ["saved", `Saved${inbox.length ? ` (${inbox.length})` : ""}`],
            ["add", "Add a word"],
            ["words", "My words"],
            ["roots", "Roots"],
            ["packs", "Word packs"],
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
        <ReviewQueue due={due} roots={dueRoots} onMeaning={setMeaning} onGraded={() => setGraded((n) => n + 1)} onDone={load} onAdd={() => setTab("add")} />
      ) : tab === "saved" ? (
        <SavedForLater inbox={inbox} onChange={load} />
      ) : tab === "add" ? (
        <Panel>
          <AddWordForm
            onSaved={() => {
              load();
            }}
          />
        </Panel>
      ) : tab === "roots" ? (
        <RootsDeck />
      ) : tab === "packs" ? (
        <WordPacks words={words} onChange={load} />
      ) : (
        <WordList words={words} onMeaning={setMeaning} onChange={load} />
      )}
    </div>
  );
}

/** Words you tapped "Save word" on while reading. Define them when you're ready. */
function SavedForLater({ inbox, onChange }: { inbox: InboxEntry[]; onChange: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const PER = 12;
  const shown = inbox.filter((e) => !q || e.word.toLowerCase().includes(q.toLowerCase()) || e.source.toLowerCase().includes(q.toLowerCase()));
  const pages = Math.max(1, Math.ceil(shown.length / PER));
  const slice = shown.slice(page * PER, page * PER + PER);

  async function remove(id: string) {
    await api("/api/vocab", { action: "inbox-remove", id }).catch(() => {});
    onChange();
  }

  if (!inbox.length) {
    return (
      <Panel>
        <p className="text-sm text-muted-foreground flex items-start gap-2">
          <Bookmark className="w-4 h-4 mt-0.5 shrink-0" />
          Nothing saved yet. While reading anywhere in ReadForge, select a word and tap <b>Save word</b>. It lands here so you can define it later, no meaning needed yet.
        </p>
      </Panel>
    );
  }

  return (
    <div className="space-y-3">
      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setPage(0);
        }}
        placeholder="Search saved words or where you found them"
        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
      />
      {slice.map((e) => (
        <Panel key={e.id}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-lg">{e.word}</p>
              {e.context && <p className="text-sm text-muted-foreground italic mt-1">&ldquo;{e.context}&rdquo;</p>}
              <p className="text-xs text-muted-foreground mt-1">
                {e.source || "Reading"} · {new Date(e.createdAt).toLocaleDateString()}
              </p>
            </div>
            <div className="flex gap-2 shrink-0">
              <GhostButton onClick={() => setOpen(open === e.id ? null : e.id)}>{open === e.id ? "Close" : "Define"}</GhostButton>
              <button onClick={() => remove(e.id)} aria-label="Remove" className="text-muted-foreground hover:text-destructive">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
          {open === e.id && (
            <div className="mt-4 border-t border-border pt-4">
              <AddWordForm
                initialWord={e.word}
                context={e.context}
                source={e.source}
                autoLookUp
                onSaved={() => {
                  setOpen(null);
                  onChange();
                }}
              />
            </div>
          )}
        </Panel>
      ))}
      {pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          <GhostButton onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}>
            Prev
          </GhostButton>
          <span className="text-muted-foreground">
            {page + 1} / {pages}
          </span>
          <GhostButton onClick={() => setPage((p) => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1}>
            Next
          </GhostButton>
        </div>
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

// ── Your meaning ──

/** Asks whether a meaning is only a cause or effect. If the check itself fails, saving goes ahead. */
async function checkMeaning(w: Pick<WordInfo, "word" | "definition">, myMeaning: string): Promise<string | null> {
  try {
    const d = await api<{ nudge: string | null }>("/api/vocab", {
      action: "check-meaning",
      word: w.word,
      definition: w.definition,
      myMeaning,
    });
    return d.nudge;
  } catch {
    return null;
  }
}

function MeaningNudge({ text }: { text: string }) {
  return (
    <p role="status" className="text-sm border border-violet-500/30 bg-violet-500/5 rounded-xl px-4 py-3">
      {text} <span className="text-muted-foreground">You can change it above, or keep your version.</span>
    </p>
  );
}

/** Your saved meaning, with an edit button. You get at most one nudge per edit. */
function MyMeaning({ w, onSaved }: { w: WordEntry; onSaved: (id: string, myMeaning: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [nudge, setNudge] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setDraft(null);
    setNudge(null);
    setError(null);
  }

  async function save() {
    const text = (draft ?? "").trim();
    setLoading(true);
    setError(null);
    try {
      const n = nudge ? null : await checkMeaning(w, text);
      if (n) {
        setNudge(n);
        return;
      }
      await api("/api/vocab", { action: "meaning", id: w.id, myMeaning: text });
      onSaved(w.id, text);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setLoading(false);
    }
  }

  if (draft === null) {
    return (
      <p className="text-sm">
        <span className="text-muted-foreground">Your meaning: </span>
        {w.myMeaning}{" "}
        <button
          onClick={() => setDraft(w.myMeaning)}
          className="inline-flex items-center gap-1 text-violet-500 hover:underline"
          aria-label={`Edit your meaning of ${w.word}`}
        >
          <Pencil className="w-3.5 h-3.5" /> Edit
        </button>
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <TextArea
        rows={2}
        maxLength={500}
        className="min-h-0"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        disabled={loading}
        aria-label="Your meaning"
      />
      {nudge && <MeaningNudge text={nudge} />}
      <ErrorBox message={error} />
      <div className="flex gap-2">
        <PrimaryButton loading={loading} disabled={draft.trim().length < 3} onClick={save}>
          Save
        </PrimaryButton>
        <GhostButton disabled={loading} onClick={close}>
          Cancel
        </GhostButton>
      </div>
    </div>
  );
}

// ── Add ──

export function AddWordForm({
  initialWord = "",
  context = "",
  source = "",
  autoLookUp = false,
  onSaved,
}: {
  initialWord?: string;
  context?: string;
  source?: string;
  autoLookUp?: boolean;
  onSaved?: (w: WordEntry) => void;
}) {
  const [word, setWord] = useState(initialWord);
  const [ctx, setCtx] = useState(context);
  const [info, setInfo] = useState<WordInfo | null>(null);
  const [meaning, setMeaning] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [nudge, setNudge] = useState<string | null>(null);

  async function lookUp() {
    setLoading(true);
    setError(null);
    setNudge(null);
    setSaved(null);
    try {
      setInfo(await api<WordInfo>("/api/vocab", { action: "define", word, context: ctx }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lookup failed");
    } finally {
      setLoading(false);
    }
  }

  // Opened from a word pack: look it up straight away.
  const looked = useRef(false);
  useEffect(() => {
    if (!autoLookUp || looked.current || !initialWord) return;
    looked.current = true;
    void lookUp();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLookUp, initialWord]);

  async function save() {
    if (!info) return;
    setLoading(true);
    setError(null);
    try {
      // One nudge at most: the next tap saves whatever you wrote.
      const n = nudge ? null : await checkMeaning(info, meaning);
      if (n) {
        setNudge(n);
        return;
      }
      const w = await api<WordEntry>("/api/vocab", { action: "save", ...info, myMeaning: meaning, context: ctx, source });
      setSaved(w.word);
      setInfo(null);
      setWord("");
      setCtx("");
      setMeaning("");
      setNudge(null);
      onSaved?.(w);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      {saved && <p className="text-sm text-emerald-500">Saved “{saved}”. First quiz tomorrow, and its roots joined your Roots deck.</p>}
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
          {nudge && <MeaningNudge text={nudge} />}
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
  score?: number;
  feedback?: string;
  explain?: ExplainGrade; // "Explain it" only: meaning and concept scored apart
  firstMeaning?: number; // meaning score before the nudge
  nudge?: string | null; // set while the missing meaning can still be filled in
  why?: string;
  suggested: Grade;
  intervals: Record<Grade, number>;
}

/** Due words, then due roots, as one sitting. */
function ReviewQueue({
  due,
  roots,
  onMeaning,
  onGraded,
  onDone,
  onAdd,
}: {
  due: WordEntry[];
  roots: RootEntry[];
  onMeaning: (id: string, myMeaning: string) => void;
  onGraded: () => void;
  onDone: () => Promise<void>;
  onAdd: () => void;
}) {
  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState("");
  const [check, setCheck] = useState<Check | null>(null);
  const [addition, setAddition] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneCount, setDoneCount] = useState(0);

  const w = due[i];
  const kind: QuizKind | null = w ? quizKind(w.reviews, w.clozes.length > 0) : null;
  const cloze = w && kind === "cloze" ? w.clozes[w.reviews % w.clozes.length] : null;

  if (!w && roots.length) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">{doneCount ? "Words done. Now your roots." : "Roots due today."}</p>
        <RootQuiz
          key={roots.map((r) => r.id).join()}
          cards={roots}
          onDone={onDone}
          onGraded={(_, left) => {
            setDoneCount((n) => n + 1);
            onGraded();
            if (!left) void onDone();
          }}
        />
      </div>
    );
  }

  if (!w) {
    return (
      <div className="space-y-4">
      <Panel className="text-center space-y-3">
        <Brain className="w-8 h-8 mx-auto text-violet-400" />
        <p className="font-medium">{doneCount ? `Done: ${doneCount} reviewed.` : "Nothing due right now."}</p>
        <p className="text-sm text-muted-foreground">FSRS will bring words back when they&apos;re about to slip.</p>
        <div className="flex justify-center gap-2">
          <GhostButton onClick={onAdd}>
            <Plus className="w-4 h-4" /> Add a word
          </GhostButton>
          {doneCount > 0 && due.length > 0 && <GhostButton onClick={() => setI(0)}>Review {due.length} more</GhostButton>}
        </div>
      </Panel>
      <NextOnToday />
      </div>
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

  // Fill in the missing meaning, then get the suggested rating.
  async function fillIn() {
    if (!check?.explain) return;
    const first = check.explain;
    setLoading(true);
    setError(null);
    try {
      const next = await api<Check>("/api/vocab/review", {
        action: "check",
        id: w.id,
        kind,
        answer,
        addition,
        firstConcept: first.concept,
      });
      setCheck({ ...next, firstMeaning: first.meaning });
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
      onGraded();
      // Last word: reload first, so the counts are right and any due roots follow on.
      if (i + 1 >= due.length) await onDone();
      setI((n) => n + 1);
      setAnswer("");
      setAddition("");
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
      ) : check.nudge && check.explain ? (
        <div className="space-y-4">
          <ExplainScores grade={check.explain} />
          <div className="border border-violet-500/30 bg-violet-500/5 rounded-xl p-4 space-y-3">
            <p className="text-sm">{check.nudge}</p>
            <TextArea
              rows={2}
              className="min-h-0"
              value={addition}
              onChange={(e) => setAddition(e.target.value)}
              disabled={loading}
              aria-label="The missing meaning"
              placeholder="Just the missing piece. Your first answer still counts."
            />
            <div className="flex gap-2">
              <PrimaryButton loading={loading} disabled={!addition.trim()} onClick={fillIn}>
                Add it
              </PrimaryButton>
              <GhostButton
                disabled={loading}
                onClick={() => {
                  setAddition("");
                  setCheck({ ...check, nudge: null });
                }}
              >
                Show the answer
              </GhostButton>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {check.firstMeaning !== undefined && (
            <p className="text-sm">
              <span className="text-muted-foreground">You added: </span>
              {addition}
            </p>
          )}
          {check.explain ? (
            <ExplainScores grade={check.explain} firstMeaning={check.firstMeaning} notes />
          ) : (
            <div className="flex items-center gap-2">
              <ScorePill score={check.score ?? 0} />
              <p className="text-sm">{check.feedback}</p>
            </div>
          )}
          <div className="bg-muted/30 rounded-xl p-4 space-y-2">
            <p className="font-semibold">
              {w.word} <span className="text-sm text-muted-foreground italic font-normal">{w.partOfSpeech}</span>
            </p>
            <Roots w={w} />
            <p className="text-sm">{w.definition}</p>
            <MyMeaning key={w.id} w={w} onSaved={onMeaning} />
          </div>
          <div>
            {check.why && <p className="text-sm mb-1">{check.why}</p>}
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

/** Meaning and concept side by side. Notes stay hidden during the nudge, since they can name the answer. */
function ExplainScores({ grade, firstMeaning, notes = false }: { grade: ExplainGrade; firstMeaning?: number; notes?: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-xl border border-border p-3 space-y-1.5">
        <p className="text-sm font-medium flex flex-wrap items-center gap-2">
          Meaning
          {firstMeaning !== undefined && (
            <>
              <ScorePill score={firstMeaning} />
              <span className="text-xs font-normal text-muted-foreground">after the nudge</span>
            </>
          )}
          <ScorePill score={grade.meaning} />
        </p>
        <p className={cn("text-sm", !notes && "text-muted-foreground")}>{(notes && grade.meaningNote) || "What the word is"}</p>
      </div>
      <div className="rounded-xl border border-border p-3 space-y-1.5">
        <p className="text-sm font-medium flex flex-wrap items-center gap-2">
          Concept
          {grade.concept === null ? (
            <span className="text-xs font-normal text-muted-foreground">not in your answer</span>
          ) : (
            <ScorePill score={grade.concept} />
          )}
        </p>
        <p className={cn("text-sm", !notes && "text-muted-foreground")}>
          {(notes && grade.conceptNote) || "Why it happens and what it leads to"}
        </p>
      </div>
    </div>
  );
}

// ── List ──

type Status = "all" | "due" | "learning" | "mastered";
type WordSort = "newest" | "az" | "due" | "weakest";
const WORD_PAGE = 12;

function WordList({
  words,
  onMeaning,
  onChange,
}: {
  words: WordEntry[];
  onMeaning: (id: string, myMeaning: string) => void;
  onChange: () => void;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [cat, setCat] = useState<"all" | WordCategory>("all");
  const [topic, setTopic] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("all");
  const [sort, setSort] = useState<WordSort>("newest");
  const [shownCount, setShownCount] = useState(WORD_PAGE);
  const [sorting, setSorting] = useState(false);
  const [now] = useState(() => Date.now());
  const triedSort = useRef(false);

  // Words saved before categories existed get sorted once, in the background.
  const uncategorized = words.filter((w) => !w.category).length;
  useEffect(() => {
    if (!uncategorized || triedSort.current) return;
    triedSort.current = true;
    setSorting(true);
    api<{ categorized: number }>("/api/vocab", { action: "categorize" })
      .then((d) => d.categorized && onChange())
      .catch(() => {})
      .finally(() => setSorting(false));
  }, [uncategorized, onChange]);

  const inCat = useMemo(() => words.filter((w) => cat === "all" || (w.category ?? "general") === cat), [words, cat]);
  const topics = useMemo(() => {
    const m = new Map<string, number>();
    for (const w of inCat) if (w.topic) m.set(w.topic, (m.get(w.topic) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [inCat]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = inCat.filter((w) => {
      if (topic && w.topic !== topic) return false;
      if (status === "due" && !isDue(w, now)) return false;
      if (status === "learning" && w.mastered) return false;
      if (status === "mastered" && !w.mastered) return false;
      if (!needle) return true;
      // Search covers roots too, so "hepat" finds every liver word.
      return `${w.word} ${w.definition} ${w.myMeaning} ${w.roots.map((r) => `${r.part} ${r.meaning}`).join(" ")}`
        .toLowerCase()
        .includes(needle);
    });
    const by: Record<WordSort, (a: WordEntry, b: WordEntry) => number> = {
      newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
      az: (a, b) => a.word.localeCompare(b.word),
      due: (a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime(),
      weakest: (a, b) => (a.stability ?? 0) - (b.stability ?? 0) || b.lapses - a.lapses,
    };
    return [...list].sort(by[sort]);
  }, [inCat, topic, status, q, sort, now]);

  async function act(action: "relearn" | "delete", id: string) {
    await api("/api/vocab", { action, id });
    onChange();
  }

  async function move(id: string, value: string) {
    const [category, t] = value.split("|");
    await api("/api/vocab", { action: "category", id, category, topic: t });
    onChange();
  }

  function reset<T>(set: (v: T) => void) {
    return (v: T) => {
      set(v);
      setShownCount(WORD_PAGE);
    };
  }

  if (words.length === 0) return <p className="text-sm text-muted-foreground">No words yet. Add one, or highlight a word while reading.</p>;

  const count = (c: "all" | WordCategory) => (c === "all" ? words.length : words.filter((w) => (w.category ?? "general") === c).length);
  const pill = (active: boolean) =>
    cn("px-3 py-1.5 rounded-lg text-sm whitespace-nowrap", active ? "bg-violet-500/15 text-violet-500" : "text-muted-foreground hover:text-foreground");

  return (
    <div className="space-y-3">
      <div className="flex gap-1 border border-border rounded-xl p-1 w-fit">
        {(["all", "medical", "general"] as const).map((c) => (
          <button
            key={c}
            onClick={() => {
              reset(setCat)(c);
              setTopic(null);
            }}
            className={pill(cat === c)}
          >
            {c === "all" ? "All" : c === "medical" ? "Medical" : "General"} <span className="text-xs opacity-60">{count(c)}</span>
          </button>
        ))}
      </div>

      {topics.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          <button onClick={() => reset(setTopic)(null)} className={cn("text-xs px-2.5 py-1 rounded-full border", !topic ? "border-violet-400 text-violet-500" : "border-border text-muted-foreground")}>
            Every topic
          </button>
          {topics.map(([t, n]) => (
            <button
              key={t}
              onClick={() => reset(setTopic)(topic === t ? null : t)}
              className={cn("text-xs px-2.5 py-1 rounded-full border", topic === t ? "border-violet-400 text-violet-500" : "border-border text-muted-foreground")}
            >
              {t} <span className="opacity-60">{n}</span>
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <input
          value={q}
          onChange={(e) => reset(setQ)(e.target.value)}
          placeholder="Search words, meanings or roots (e.g. hepat)"
          className="flex-1 min-w-[12rem] rounded-xl border border-border bg-background px-3 py-2 text-sm"
        />
        <select value={status} onChange={(e) => reset(setStatus)(e.target.value as Status)} className="rounded-xl border border-border bg-background px-2 py-2 text-sm">
          <option value="all">Any status</option>
          <option value="due">Due now</option>
          <option value="learning">Learning</option>
          <option value="mastered">Mastered</option>
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as WordSort)} className="rounded-xl border border-border bg-background px-2 py-2 text-sm">
          <option value="newest">Newest</option>
          <option value="az">A–Z</option>
          <option value="due">Due soonest</option>
          <option value="weakest">Weakest memory</option>
        </select>
      </div>

      {sorting && <p className="text-xs text-muted-foreground">Sorting your older words into categories…</p>}
      {shown.length === 0 && <p className="text-sm text-muted-foreground">No words match.</p>}

      {shown.slice(0, shownCount).map((w) => {
        const progress = Math.min(100, Math.round(((w.stability ?? 0) / MASTERED_STABILITY_DAYS) * 100));
        return (
          <div key={w.id} className="bg-card border border-border rounded-2xl p-4">
            <button className="w-full text-left" onClick={() => setOpen(open === w.id ? null : w.id)}>
              <div className="flex items-center justify-between gap-3">
                <p className="font-medium">
                  {w.word} {w.mastered && <Trophy className="w-3.5 h-3.5 inline text-amber-400" />}
                  {w.topic && <span className="ml-2 text-xs font-normal text-muted-foreground">{w.topic}</span>}
                </p>
                <span className="text-xs text-muted-foreground shrink-0">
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
                <MyMeaning w={w} onSaved={onMeaning} />
                {w.context && <p className="text-muted-foreground italic">Seen: “{w.context}”</p>}
                <p className="text-xs text-muted-foreground">
                  {w.reviews} reviews · {w.lapses} lapses · memory strength {w.stability ?? 0} days
                  {w.source && ` · from ${w.source}`}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={`${w.category ?? "general"}|${w.topic ?? ""}`}
                    onChange={(e) => move(w.id, e.target.value)}
                    className="rounded-xl border border-border bg-background px-2 py-1.5 text-xs"
                    aria-label="Category"
                  >
                    {!w.topic && <option value={`${w.category ?? "general"}|`}>Uncategorized</option>}
                    <optgroup label="Medical">
                      {MEDICAL_TOPICS.map((t) => (
                        <option key={t} value={`medical|${t}`}>{t}</option>
                      ))}
                    </optgroup>
                    <optgroup label="General">
                      {GENERAL_TOPICS.map((t) => (
                        <option key={t} value={`general|${t}`}>{t}</option>
                      ))}
                    </optgroup>
                  </select>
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

      {shown.length > shownCount && (
        <div className="text-center">
          <GhostButton onClick={() => setShownCount((n) => n + WORD_PAGE)}>Show more ({shown.length - shownCount} left)</GhostButton>
        </div>
      )}
    </div>
  );
}
