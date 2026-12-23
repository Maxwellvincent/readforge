"use client";

import Link from "next/link";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import type { MeaningGrade, Vignette } from "@/lib/training/ai";
import { longestStep, paceSeconds, STEP1_SECONDS, unaided, type VignetteResult } from "@/lib/training/guided";
import { cn } from "@/lib/utils";
import { withToday } from "@/lib/training/plan";
import { NextOnToday, useFromToday } from "../NextOnToday";
import { fmt, GhostButton, Panel, ScorePill } from "../shared";
import { ThoughtProcess, YourMeaning, type MeaningDraft } from "./steps";

export function Review({
  v,
  r,
  choice,
  crossed,
  picked,
  task,
  oneLiner,
  drafts,
  grades,
  feedback,
  onUnknown,
}: {
  v: Vignette;
  r: VignetteResult;
  choice: number | null;
  crossed: number[];
  picked: number[];
  task: string;
  oneLiner: string;
  drafts: Record<number, MeaningDraft>;
  grades: MeaningGrade[];
  feedback: { task: string; compress: string };
  /** Say afterwards which findings you didn't know (when you weren't asked to explain them). */
  onUnknown: (finding: number) => void;
}) {
  return (
    <div className="space-y-5">
      <span className={cn("font-semibold", r.correct ? "text-emerald-500" : "text-red-500")}>
        {r.correct ? "Correct" : `Incorrect · answer ${String.fromCharCode(65 + v.answer)}`}
      </span>

      <div className="space-y-2">
        <p className="font-medium">{v.leadIn}</p>
        <div className="space-y-1.5">
          {v.choices.map((c, i) => {
            const right = i === v.answer;
            const mine = i === choice;
            return (
              <div
                key={i}
                className={cn(
                  "flex items-start gap-2 px-3 py-2 rounded-lg border text-sm",
                  right ? "border-emerald-500/50 bg-emerald-500/10" : mine ? "border-red-500/50 bg-red-500/10" : "border-border text-muted-foreground"
                )}
              >
                <span className="font-medium">{String.fromCharCode(65 + i)}.</span>
                <span className="flex-1">{c}</span>
                {mine && <span className="text-xs font-medium shrink-0">Your pick</span>}
                {right && !mine && <span className="text-xs font-medium text-emerald-600 shrink-0">{crossed.includes(i) ? "Answer · you crossed it out" : "Answer"}</span>}
              </div>
            );
          })}
        </div>
        {!r.correct && choice !== null && v.choiceNotes[choice] && (
          <p className="reading-sm">
            <span className="font-medium">Why not {String.fromCharCode(65 + choice)}:</span> {v.choiceNotes[choice]}
          </p>
        )}
      </div>

      <ThoughtProcess
        v={v}
        under={(i) => {
          const f = v.findings[i];
          const res = r.findings[i];
          const marked = res?.meaning === "unknown";
          return (
            <>
              <YourMeaning draft={drafts[f.sentence]} grade={grades.find((g) => g.sentence === f.sentence)} />
              {res?.spotted === false && <p className="text-sm text-muted-foreground">You didn&apos;t tap this line, so this one is a reading miss.</p>}
              {r.stage !== 3 && (
                <GhostButton
                  aria-pressed={marked}
                  className={cn("px-3 py-1.5", marked && "border-primary bg-primary/10")}
                  onClick={() => onUnknown(i)}
                >
                  {marked ? "Marked: didn't know" : "I didn't know this"}
                </GhostButton>
              )}
            </>
          );
        }}
      />

      {v.choiceNotes.length > 0 && (
        <details className="rounded-xl border border-border px-4 py-3">
          <summary className="cursor-pointer text-sm text-muted-foreground">Every choice explained</summary>
          <ul className="space-y-2 pt-3 reading-sm">
            {v.choiceNotes.map((n, i) => (
              <li key={i}>
                <span className="font-medium">{String.fromCharCode(65 + i)}. {v.choices[i]}:</span> {n}
              </li>
            ))}
          </ul>
        </details>
      )}

      {r.stage >= 3 && <TimeBreakdown r={r} />}

      {(r.attention !== null || r.task !== null || r.compression !== null) && (
        <div className="space-y-3 border-t border-border pt-4">
          {r.attention !== null && (
            <div>
              <p className="text-sm flex flex-wrap items-center gap-2">
                <span className="font-medium">Lines you tapped</span> <ScorePill score={r.attention} />
              </p>
              <div className="space-y-1 mt-2">
                {v.sentences.map((s, i) => {
                  const needed = v.relevant.includes(i);
                  const chose = picked.includes(i);
                  return (
                    <p
                      key={i}
                      className={cn(
                        "px-3 py-1 rounded-lg reading-sm",
                        needed && chose ? "bg-emerald-500/15"
                          : needed ? "bg-yellow-500/15"
                          : chose ? "bg-red-500/10 line-through decoration-red-400/50"
                          : "text-muted-foreground"
                      )}
                    >
                      {s}
                    </p>
                  );
                })}
                <p className="text-xs text-muted-foreground pt-1">Green = found · Yellow = missed · Struck = noise you picked</p>
              </div>
            </div>
          )}
          {r.task !== null && (
            <div>
              <p className="text-sm flex flex-wrap items-center gap-2">
                <span className="font-medium">Read the question right</span> <ScorePill score={r.task} />
              </p>
              <p className="text-sm mt-1">You wrote: &ldquo;{task}&rdquo;</p>
              {feedback.task && <p className="text-sm text-muted-foreground">{feedback.task}</p>}
            </div>
          )}
          {r.compression !== null && (
            <div>
              <p className="text-sm flex flex-wrap items-center gap-2">
                <span className="font-medium">One-line summary</span> <ScorePill score={r.compression} />
              </p>
              <p className="text-sm mt-1">You wrote: &ldquo;{oneLiner}&rdquo;</p>
              <p className="text-sm"><span className="font-medium">Model:</span> {v.oneLiner}</p>
              {feedback.compress && <p className="text-sm text-muted-foreground">{feedback.compress}</p>}
            </div>
          )}
        </div>
      )}
      {v.percentRight > 0 && (
        <p className="text-sm text-muted-foreground">Written to be about as hard as a Step 1 question {v.percentRight}% of examinees get right.</p>
      )}
      <p className="text-xs text-muted-foreground">Case and explanations are written by AI. If one disagrees with your lecture, trust the lecture.</p>
    </div>
  );
}

function TimeBreakdown({ r }: { r: VignetteResult }) {
  const t = r.times;
  const total = paceSeconds(t);
  const rows =
    r.stage === 4
      ? r.openedFirst === "case"
        ? [["Case, before you'd seen the question", t.case], ["Question and choices, and any rereading", t.question]] as const
        : [["Question and choices", t.question], ["Case, and choosing", t.case]] as const
      : [["Question", t.question], ["Case", t.case], ["Choosing", t.answer]] as const;
  const long = longestStep(t);
  return (
    <div className="rounded-xl border border-border px-4 py-3 space-y-2 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium">Where your time went</span>
        <span className="font-mono">
          {fmt(total)}
          {r.stage === 4 && <span className="text-muted-foreground"> of {fmt(STEP1_SECONDS)}</span>}
        </span>
      </div>
      {rows.map(([label, s]) => (
        <div key={label} className="space-y-1">
          <div className="flex justify-between text-muted-foreground">
            <span>{label}</span>
            <span className="font-mono">{fmt(Math.round(s))}</span>
          </div>
          <div className="h-1.5 rounded-full bg-accent overflow-hidden">
            <div className="h-full bg-rose-400" style={{ width: `${total ? Math.min(100, (s / total) * 100) : 0}%` }} />
          </div>
        </div>
      ))}
      {r.openedFirst === "case" ? (
        <p>
          You opened the case first and spent {fmt(Math.round(t.case))} in it before you knew what the question wanted. Next time, open the question first.
        </p>
      ) : r.stage === 4 ? (
        <p>You opened the question first.</p>
      ) : (
        <p className="text-muted-foreground">
          Most of it went {long.label === "in the case" ? long.label : `on ${long.label}`}. Writing time isn&apos;t counted.
        </p>
      )}
    </div>
  );
}

/** Reading misses and knowledge gaps side by side: they need different work. */
export function BlockSummary({ results }: { results: VignetteResult[] }) {
  const fromToday = useFromToday();
  const done = results.filter((r) => !r.skipped);
  const skipped = results.length - done.length;
  const scored = done.filter(unaided);
  const hinted = done.length - scored.length;
  // Only stages 3 and 4 keep reading time apart from everything else.
  const clocked = done.filter((r) => r.stage >= 3);
  const exam = done.filter((r) => r.stage === 4);
  const timed = clocked.length ? Math.round(clocked.reduce((s, r) => s + r.seconds, 0) / clocked.length) : null;
  const all = done.flatMap((r) => r.findings);
  const knew = all.filter((f) => f.meaning === "knew").length;
  const gaps = all.filter((f) => f.meaning === "unknown" || f.meaning === "partly");
  const missed = all.filter((f) => f.spotted === false).length;
  // A dash, not a zero, when this block never asked.
  const tapped = all.some((f) => f.spotted !== null);
  const asked = all.some((f) => f.meaning !== null);
  const caseFirst = exam.filter((r) => r.openedFirst === "case").length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Panel className="p-4">
          <p className="text-sm text-muted-foreground">Answered right</p>
          <p className="text-2xl font-bold">{done.filter((r) => r.correct).length} of {done.length}</p>
        </Panel>
        <Panel className="p-4">
          <p className="text-sm text-muted-foreground">Key lines missed</p>
          <p className="text-2xl font-bold">{tapped ? missed : "–"}</p>
          <p className="text-sm text-muted-foreground">{tapped ? "Reading" : "Not checked at this step"}</p>
        </Panel>
        <Panel className="p-4">
          <p className="text-sm text-muted-foreground">Meanings not solid yet</p>
          <p className="text-2xl font-bold">{asked ? gaps.length : "–"}</p>
          <p className="text-sm text-muted-foreground">{asked ? `Knowledge${knew ? ` · ${knew} you had` : ""}` : "None marked"}</p>
        </Panel>
      </div>

      {gaps.length > 0 && (
        <Panel className="space-y-2">
          <p className="text-sm font-medium">Findings to learn</p>
          <ul className="list-disc pl-5 space-y-1 reading-sm">
            {gaps.map((f, i) => <li key={i}>{f.finding}</li>)}
          </ul>
        </Panel>
      )}

      {(timed !== null || caseFirst > 0) && (
        <Panel className="space-y-3">
          {timed !== null && <p className="text-sm">Average time without writing: <span className="font-mono font-medium">{fmt(timed)}</span>. Step 1 allows about {fmt(STEP1_SECONDS)}.</p>}
          {exam.length > 0 && <p className="text-sm">You opened the question first on {exam.length - caseFirst} of {exam.length} exam-style cases.</p>}
          {clocked.length > 2 && (
            <ResponsiveContainer width="100%" height={180}>
              <LineChart data={clocked.map((r) => ({ q: r.index + 1, seconds: r.seconds }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="q" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Line type="monotone" dataKey="seconds" stroke="#fb7185" strokeWidth={2} dot />
              </LineChart>
            </ResponsiveContainer>
          )}
        </Panel>
      )}

      <p className="text-sm text-muted-foreground">
        {scored.length
          ? <>
              {scored.length} answered without help, and counted in your <Link href="/train/power" className="text-primary hover:underline">Power Level</Link>
              {scored.some((r) => r.stage >= 2) && <> and <Link href="/train/levels" className="text-primary hover:underline">Level Up · Step 1 vignettes</Link></>}.
            </>
          : "Nothing from this block was scored."}
        {hinted > 0 && ` ${hinted} answered with help, and not scored.`}
        {skipped > 0 && ` ${skipped} skipped as not learned yet, and not scored.`}
      </p>
      <NextOnToday current="vignette" />
      <div className="flex flex-wrap gap-3">
        <GhostButton onClick={() => window.location.assign(fromToday ? withToday("/train/vignette?start=1") : "/train/vignette?start=1")}>Another block</GhostButton>
        {!fromToday && <Link href="/train" className="px-5 py-2.5 rounded-xl border border-border text-sm">Back to training</Link>}
      </div>
    </div>
  );
}
