"use client";

import { useState } from "react";
import { BookmarkPlus, Check, Lightbulb, Undo2, X } from "lucide-react";
import type { Finding, MeaningGrade, Vignette } from "@/lib/training/ai";
import { verdictOf, type Verdict } from "@/lib/training/guided";
import { lessLikely } from "@/lib/training/reasoning";
import { cn } from "@/lib/utils";
import { api, GhostButton, PrimaryButton, ScaleRow, TextArea } from "../shared";
import { Dictate, joinSpoken } from "../Dictate";

/** The case. Tap lines when `onToggle` is given; otherwise it's plain text with some lines highlighted. */
export function CaseLines({
  v,
  marked,
  onToggle,
}: {
  v: Vignette;
  marked: number[];
  onToggle?: (i: number) => void;
}) {
  return (
    <div className="space-y-1">
      {v.sentences.map((s, i) => {
        const cls = cn(
          "block w-full text-left px-3 py-1.5 rounded-lg reading transition-colors",
          marked.includes(i) ? "bg-rose-500/15 ring-1 ring-rose-500/40" : onToggle && "hover:bg-accent"
        );
        return onToggle ? (
          <button key={i} type="button" aria-pressed={marked.includes(i)} onClick={() => onToggle(i)} className={cls}>
            {s}
          </button>
        ) : (
          <p key={i} className={cls}>
            {s}
          </p>
        );
      })}
    </div>
  );
}

function SaveTerm({ f, source }: { f: Finding; source: string }) {
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  async function save() {
    setState("saving");
    try {
      await api("/api/vocab", { action: "inbox", word: f.term, context: source, source: "Vignette Speed" });
      setState("saved");
    } catch {
      setState("failed");
    }
  }
  return (
    <button
      type="button"
      onClick={save}
      disabled={state === "saving" || state === "saved"}
      title={`Save "${f.term}" to your Word Bank`}
      className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent disabled:hover:bg-transparent"
    >
      {state === "saved" ? <Check className="w-3.5 h-3.5" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
      {state === "saved" ? "Saved" : state === "failed" ? "Try again" : "Word Bank"}
    </button>
  );
}

/**
 * The correct thought process, one clue at a time: what it says on its own, what it changes, and what's still possible.
 * `under` adds a note or a control to each step.
 */
export function ThoughtProcess({ v, under }: { v: Vignette; under?: (i: number) => React.ReactNode }) {
  return (
    <div className="space-y-3">
      <p className="font-medium">How to think it through</p>
      {v.asks && (
        <p className="reading-sm">
          <span className="font-medium">The question wants:</span> {v.asks}
        </p>
      )}
      <ol className="space-y-3">
        {v.findings.map((f, i) => {
          const dropped = lessLikely(v.findings, i);
          return (
            <li key={f.sentence} className="rounded-xl border border-border px-4 py-3 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <p className="font-medium reading-sm">
                  {i + 1}. {f.finding}
                </p>
                <SaveTerm f={f} source={v.sentences[f.sentence]} />
              </div>
              <p className="reading-sm">
                <span className="font-medium">On its own:</span> {f.meaning}
              </p>
              {f.link && (
                <p className="reading-sm">
                  <span className="font-medium">{i === 0 ? "So far:" : "With the clues before it:"}</span> {f.link}
                </p>
              )}
              {f.open.length > 0 && (
                <div className="reading-sm">
                  <span className="font-medium">Still possible:</span>{" "}
                  <ul className="inline-flex flex-wrap gap-1.5 align-middle">
                    {f.open.map((x) => (
                      <li key={x} className="rounded-md bg-accent px-2 py-0.5 text-sm">{x}</li>
                    ))}
                  </ul>
                </div>
              )}
              {dropped.length > 0 && <p className="text-sm text-muted-foreground">Now less likely: {dropped.join(", ")}</p>}
              {under?.(i)}
            </li>
          );
        })}
      </ol>
      <p className="reading-sm rounded-xl bg-accent px-4 py-3">
        <span className="font-medium">So the answer is {v.choices[v.answer]}.</span> {v.conclusion || v.explanation}
      </p>
    </div>
  );
}

/** Help before answering, only when you ask, one nudge at a time. Any hint makes the question unscored. */
export function Hints({ v, shown, onMore }: { v: Vignette; shown: number; onMore: () => void }) {
  const all = hintsFor(v);
  return (
    <div className="space-y-2">
      {all.slice(0, shown).map((h, i) => (
        <p key={i} className="reading-sm rounded-xl bg-accent px-4 py-2.5">{h}</p>
      ))}
      {shown < all.length && (
        <div className="flex flex-wrap items-center gap-3">
          <GhostButton className="px-3 py-1.5" onClick={onMore}>
            <Lightbulb className="w-3.5 h-3.5" /> {shown ? "Another hint" : "Hint"}
          </GhostButton>
          {!shown && <span className="text-sm text-muted-foreground">Using one means this question won&apos;t be scored.</span>}
        </div>
      )}
    </div>
  );
}
const hintsFor = (v: Vignette) => [v.asks, ...v.findings.filter((f) => f.hint).map((f) => `Look at "${f.finding}". ${f.hint}`)].filter(Boolean);

const PILL: Record<Verdict, string> = {
  "got it": "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  partly: "bg-yellow-500/15 text-yellow-800 dark:text-yellow-400",
  missed: "bg-red-500/15 text-red-700 dark:text-red-400",
};
const VERDICT_LABEL: Record<Verdict, string> = { "got it": "Got it", partly: "Partly", missed: "Missed" };

/** One line on one clue, after answering. Always skippable, and never part of the answer's score. */
export function ClueLine({
  f,
  correct,
  onDone,
  grade,
}: {
  f: Finding;
  correct: boolean;
  /** Grades the line; throws if grading fails. */
  grade: (text: string) => Promise<MeaningGrade>;
  onDone: (r: { verdict: Verdict | "skipped"; unknown?: boolean }) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ verdict: Verdict; note: string } | null>(null);

  async function check() {
    if (busy || listening || text.trim().length < 3) return;
    setBusy(true);
    setError(null);
    try {
      const g = await grade(text);
      const verdict = verdictOf(g.score);
      setResult({ verdict, note: g.note });
      onDone({ verdict });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't check that. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-border px-4 py-3 space-y-3">
      <p className="reading-sm">
        <span className="font-medium">{correct ? "Quick check." : "A clue worth another look."}</span> What does it tell you?
      </p>
      <p className="font-medium reading-sm">&ldquo;{f.finding}&rdquo;</p>
      {result ? (
        <div className="space-y-2 reading-sm">
          <p>You wrote: &ldquo;{text}&rdquo;</p>
          <p>
            <span className={cn("px-2 py-0.5 rounded-md text-sm font-semibold", PILL[result.verdict])}>{VERDICT_LABEL[result.verdict]}</span> {result.note}
          </p>
          <p>
            <span className="font-medium">On its own:</span> {f.meaning}
          </p>
        </div>
      ) : (
        <>
          <TextArea
            rows={1}
            aria-label={`What this tells you: ${f.finding}`}
            className="min-h-12"
            value={text}
            disabled={busy}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              void check();
            }}
            placeholder="One line. If it could be several things, say so."
          />
          {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <PrimaryButton className="py-2" loading={busy} disabled={listening || text.trim().length < 3} onClick={check}>
              Check
            </PrimaryButton>
            <GhostButton disabled={busy} onClick={() => onDone({ verdict: "skipped", unknown: true })}>
              I don&apos;t know this one
            </GhostButton>
            <GhostButton disabled={busy} onClick={() => onDone({ verdict: "skipped" })}>
              Skip
            </GhostButton>
          </div>
          {!busy && <Dictate onText={(t) => setText((a) => joinSpoken(a, t))} onListening={setListening} />}
          <p className="text-sm text-muted-foreground">This doesn&apos;t change your score for the question.</p>
        </>
      )}
    </div>
  );
}

/**
 * Choices, then lock in (which stops the clock), then confidence. Until then you can switch answers freely and
 * cross choices out: crossing out your pick clears it, and picking a crossed-out choice brings it back.
 */
export function AnswerStep({
  v,
  choice,
  crossed,
  locked,
  blocked,
  onChoose,
  onCross,
  onLock,
  onConfidence,
}: {
  v: Vignette;
  choice: number | null;
  crossed: number[];
  locked: boolean;
  /** Something to do before locking in, e.g. "Tap at least one line first". */
  blocked?: string | null;
  onChoose: (i: number) => void;
  onCross: (i: number) => void;
  onLock: () => void;
  onConfidence: (n: number) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        {v.choices.map((c, i) => {
          const mine = choice === i;
          const out = crossed.includes(i);
          const letter = String.fromCharCode(65 + i);
          return (
            <div key={i} className="flex items-stretch gap-1.5">
              <button
                type="button"
                aria-pressed={mine}
                disabled={locked}
                onClick={() => onChoose(i)}
                onKeyDown={(e) => {
                  // Enter on the choice you've already picked locks it in, as in the other quizzes.
                  if (e.key !== "Enter" || e.repeat || !mine || blocked) return;
                  e.preventDefault();
                  onLock();
                }}
                className={cn(
                  "flex flex-1 min-w-32 items-start gap-2.5 text-left px-3 py-2 rounded-lg border text-sm transition-colors",
                  mine ? "border-primary bg-primary/10 ring-1 ring-primary font-medium" : "border-border",
                  !locked && !mine && "hover:border-foreground/40",
                  out && "text-muted-foreground opacity-60"
                )}
              >
                <span
                  className={cn(
                    "shrink-0 w-5 h-5 rounded-full text-xs font-medium inline-flex items-center justify-center",
                    mine ? "bg-primary text-primary-foreground" : "border border-border"
                  )}
                >
                  {letter}
                </span>
                <span className={cn("min-w-0 break-words", out && "line-through")}>{c}</span>
              </button>
              {!locked && (
                <button
                  type="button"
                  aria-pressed={out}
                  aria-label={out ? `Bring back ${letter}` : `Cross out ${letter}`}
                  title={out ? "Bring back" : "Cross out"}
                  onClick={() => onCross(i)}
                  className="shrink-0 w-10 rounded-lg border border-border inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:border-foreground/40"
                >
                  {out ? <Undo2 className="w-4 h-4" /> : <X className="w-4 h-4" />}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {!locked ? (
        <PrimaryButton disabled={choice === null || !!blocked} onClick={onLock}>
          {choice === null ? "Pick an answer" : blocked || "Lock in answer"}
        </PrimaryButton>
      ) : (
        <ScaleRow label="How sure are you?" value={null} onChange={onConfidence} low="Guess" high="Sure" />
      )}
    </div>
  );
}
