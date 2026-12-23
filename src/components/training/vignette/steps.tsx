"use client";

import { useState } from "react";
import { BookmarkPlus, Check, Lightbulb } from "lucide-react";
import type { Finding, MeaningGrade, Vignette } from "@/lib/training/ai";
import { cn } from "@/lib/utils";
import { api, GhostButton, PrimaryButton, ScaleRow, TextArea } from "../shared";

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

/** Finding → what it means → why it matters for this question. */
export function FindingCard({ f, source, children }: { f: Finding; source: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border px-4 py-3 space-y-1.5">
      <div className="flex items-start justify-between gap-3">
        <p className="font-medium reading-sm">{f.finding}</p>
        <SaveTerm f={f} source={source} />
      </div>
      <p className="reading-sm">
        <span className="font-medium">Means:</span> {f.meaning}
      </p>
      {f.link && (
        <p className="reading-sm">
          <span className="font-medium">Why it matters here:</span> {f.link}
        </p>
      )}
      {children}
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

/** Stage 1: the findings explained one at a time, then the case in one line. */
export function Walkthrough({ v, onDone, doneLabel }: { v: Vignette; onDone: () => void; doneLabel: string }) {
  const [shown, setShown] = useState(1);
  const all = shown >= v.findings.length;
  const cur = v.findings.slice(0, shown);
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        Only the highlighted lines matter for this question. Everything else is background.
      </p>
      <CaseLines v={v} marked={cur.map((f) => f.sentence)} />
      <p className="font-medium">{v.leadIn}</p>
      <div className="space-y-2">
        {cur.map((f) => (
          <FindingCard key={f.sentence} f={f} source={v.sentences[f.sentence]} />
        ))}
      </div>
      {all && v.oneLiner && (
        <p className="reading-sm rounded-xl bg-accent px-4 py-3">
          <span className="font-medium">Put together:</span> {v.oneLiner}
        </p>
      )}
      {all ? (
        <PrimaryButton onClick={onDone}>{doneLabel}</PrimaryButton>
      ) : (
        <PrimaryButton onClick={() => setShown((n) => n + 1)}>
          Next finding ({shown} of {v.findings.length})
        </PrimaryButton>
      )}
    </div>
  );
}

export interface MeaningDraft {
  text: string;
  unknown: boolean;
  hint: boolean;
}
export const EMPTY_DRAFT: MeaningDraft = { text: "", unknown: false, hint: false };
export const draftDone = (d: MeaningDraft | undefined) => !!d && (d.unknown || d.text.trim().length >= 3);

/** Say what each line tells you. "I don't know" is an answer: it marks a knowledge gap, not a reading miss. */
export function MeaningFields({
  v,
  lines,
  drafts,
  onChange,
  hints,
}: {
  v: Vignette;
  lines: number[];
  drafts: Record<number, MeaningDraft>;
  onChange: (line: number, d: MeaningDraft) => void;
  hints: boolean;
}) {
  return (
    <div className="space-y-4">
      {lines.map((i) => {
        const f = hints ? v.findings.find((x) => x.sentence === i) : undefined;
        const d = drafts[i] ?? EMPTY_DRAFT;
        const label = f?.finding ?? v.sentences[i];
        return (
          <div key={i} className="space-y-1.5">
            <p className="font-medium reading-sm">{label}</p>
            <TextArea
              rows={2}
              aria-label={`What this tells you: ${label}`}
              className="min-h-16"
              value={d.text}
              disabled={d.unknown}
              onChange={(e) => onChange(i, { ...d, text: e.target.value })}
              placeholder={d.unknown ? "Marked as not known yet" : "What does this tell you is going on?"}
            />
            <div className="flex flex-wrap gap-2">
              {f?.hint && !d.hint && (
                <GhostButton className="px-3 py-1.5" onClick={() => onChange(i, { ...d, hint: true })}>
                  <Lightbulb className="w-3.5 h-3.5" /> Hint
                </GhostButton>
              )}
              <GhostButton
                aria-pressed={d.unknown}
                className={cn("px-3 py-1.5", d.unknown && "border-primary bg-primary/10")}
                onClick={() => onChange(i, { ...d, unknown: !d.unknown })}
              >
                {d.unknown ? "Marked: don't know yet" : "I don't know what this means"}
              </GhostButton>
            </div>
            {d.hint && f?.hint && <p className="text-sm text-muted-foreground">Hint: {f.hint}</p>}
          </div>
        );
      })}
    </div>
  );
}

/** What you wrote next to what it means. */
export function MeaningFeedback({
  v,
  draft,
  grade,
  f,
}: {
  v: Vignette;
  draft: MeaningDraft | undefined;
  grade: MeaningGrade | undefined;
  f: Finding;
}) {
  return (
    <FindingCard f={f} source={v.sentences[f.sentence]}>
      {draft?.unknown ? (
        <p className="text-sm text-muted-foreground">You marked this as not known yet.</p>
      ) : draft?.text ? (
        <p className="text-sm text-muted-foreground">
          You wrote: &ldquo;{draft.text}&rdquo; {grade?.note}
        </p>
      ) : null}
    </FindingCard>
  );
}

/** Choices, then lock in (which stops the clock), then confidence. */
export function AnswerStep({
  v,
  choice,
  locked,
  loading,
  failed,
  onChoose,
  onLock,
  onConfidence,
  confidence,
}: {
  v: Vignette;
  choice: number | null;
  locked: boolean;
  loading: boolean;
  /** Grading failed: offer to send it again. */
  failed: boolean;
  onChoose: (i: number) => void;
  onLock: () => void;
  onConfidence: (n: number) => void;
  confidence: number | null;
}) {
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        {v.choices.map((c, i) => (
          <button
            key={i}
            type="button"
            aria-pressed={choice === i}
            disabled={locked}
            onClick={() => onChoose(i)}
            className={cn(
              "w-full text-left px-3 py-2 rounded-lg border text-sm",
              choice === i ? "border-primary bg-primary/10" : "border-border",
              !locked && choice !== i && "hover:bg-accent"
            )}
          >
            {String.fromCharCode(65 + i)}. {c}
          </button>
        ))}
      </div>
      {!locked ? (
        <PrimaryButton disabled={choice === null} onClick={onLock}>
          Lock in answer
        </PrimaryButton>
      ) : (
        <>
          <ScaleRow label="How sure are you?" value={confidence} onChange={(n) => !loading && onConfidence(n)} low="Guess" high="Sure" />
          {loading && <p className="text-sm text-muted-foreground">Checking your answer…</p>}
          {failed && confidence !== null && <PrimaryButton onClick={() => onConfidence(confidence)}>Check it again</PrimaryButton>}
        </>
      )}
    </div>
  );
}
