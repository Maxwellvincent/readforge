"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, ChevronDown, ChevronUp } from "lucide-react";

export interface StepQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
  type?: string;
}

/** The answer recorded for "Haven't learned this yet". */
export const SKIPPED = -1;

const LETTERS = ["A", "B", "C", "D", "E", "F"];

/**
 * One question at a time. Back and Next move freely; Submit appears on the
 * last question once every question has an answer. After submit, every
 * question is shown with the right answer.
 */
export function SteppedQuiz({
  questions,
  onSubmit,
  passMark = 70,
  allowSkip = false,
}: {
  questions: StepQuestion[];
  onSubmit: (answers: number[], score: number) => void;
  passMark?: number;
  /** Offer "Haven't learned this yet": the answer comes back as SKIPPED and isn't scored. */
  allowSkip?: boolean;
}) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() => questions.map(() => null));
  const [submitted, setSubmitted] = useState(false);
  const [open, setOpen] = useState<number | null>(null);

  if (!questions.length) return null;
  const q = questions[step];
  const last = step === questions.length - 1;
  const answeredCount = answers.filter((a) => a !== null).length;
  const allAnswered = answeredCount === questions.length;
  const correct = answers.filter((a, i) => a === questions[i].correctIndex).length;
  const scored = questions.length - answers.filter((a) => a === SKIPPED).length;
  const score = scored ? Math.round((correct / scored) * 100) : 0;

  function choose(oi: number) {
    setAnswers((prev) => prev.map((a, i) => (i === step ? oi : a)));
  }

  function submit() {
    if (!allAnswered) return;
    setSubmitted(true);
    onSubmit(answers as number[], score);
  }

  if (submitted) {
    return (
      <div>
        <div className="flex items-center justify-between mb-5">
          <h3 className="font-bold text-lg">Quiz Results</h3>
          <span className={`text-2xl font-bold ${score >= passMark ? "text-[var(--sage-ink)]" : "text-[var(--sand-ink)]"}`}>
            {scored ? `${correct}/${scored} · ${score}%` : "Nothing scored"}
          </span>
        </div>
        <div className="space-y-3">
          {questions.map((qq, qi) => {
            const mine = answers[qi];
            const ok = mine === qq.correctIndex;
            const skipped = mine === SKIPPED;
            return (
              <div key={qi} className="rounded-xl p-4 border border-border bg-card text-sm">
                <p className="font-medium mb-2">
                  <span className={ok ? "text-[var(--sage-ink)]" : skipped ? "text-muted-foreground" : "text-[var(--rose-ink)]"}>{ok ? "✓" : skipped ? "–" : "✗"}</span> {qq.question}
                </p>
                {skipped && <p className="text-xs text-muted-foreground mb-1">Not learned yet, so not scored.</p>}
                {!ok && !skipped && mine !== null && (
                  <p className="text-xs text-[var(--rose-ink)] mb-1">You chose: {qq.options[mine]}</p>
                )}
                <p className="text-xs text-[var(--sage-ink)]">Correct: {qq.options[qq.correctIndex]}</p>
                {qq.explanation && (
                  <>
                    <button
                      onClick={() => setOpen(open === qi ? null : qi)}
                      className="mt-2 flex items-center gap-1 text-xs text-primary hover:underline"
                    >
                      {open === qi ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      {open === qi ? "Hide" : "Show"} explanation
                    </button>
                    {open === qi && (
                      <p className="mt-2 bg-muted/50 rounded-lg p-3 text-xs text-muted-foreground leading-relaxed">{qq.explanation}</p>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-2 text-xs text-muted-foreground">
        <span>
          Question {step + 1} of {questions.length}
          {q.type ? <span className="ml-2 uppercase tracking-wide">· {q.type.replace(/-/g, " ")}</span> : null}
        </span>
        <span>{answeredCount} answered</span>
      </div>
      <div className="flex gap-1 mb-5">
        {questions.map((_, i) => (
          <button
            key={i}
            onClick={() => setStep(i)}
            aria-label={`Go to question ${i + 1}`}
            className={`h-1.5 flex-1 rounded-full ${
              i === step ? "bg-primary" : answers[i] !== null ? "bg-primary/40" : "bg-muted"
            }`}
          />
        ))}
      </div>

      <p className="reading-sm font-medium mb-4">{q.question}</p>
      <div className="space-y-2">
        {q.options.map((opt, oi) => (
          <button
            key={oi}
            onClick={() => choose(oi)}
            className={`w-full text-left flex items-start gap-3 reading-sm px-4 py-3 rounded-xl border transition-colors ${
              answers[step] === oi
                ? "bg-[color-mix(in_oklab,var(--sage)_28%,transparent)] border-primary/40 text-primary"
                : "border-border text-foreground hover:border-primary/30"
            }`}
          >
            <span className="font-bold shrink-0">{LETTERS[oi]}.</span>
            <span>{opt}</span>
          </button>
        ))}
      </div>

      {allowSkip && (
        <button
          onClick={() => choose(SKIPPED)}
          aria-pressed={answers[step] === SKIPPED}
          className={`mt-3 text-xs px-3 py-1.5 rounded-lg border transition-colors ${
            answers[step] === SKIPPED ? "border-primary/40 text-primary font-medium" : "border-border text-muted-foreground hover:border-primary/30"
          }`}
        >
          Haven&apos;t learned this yet (won&apos;t count)
        </button>
      )}

      <div className="flex items-center justify-between mt-6">
        <button
          onClick={() => setStep((s) => Math.max(0, s - 1))}
          disabled={step === 0}
          className="flex items-center gap-1 border border-border px-4 py-2 rounded-xl text-sm hover:bg-muted/50 disabled:opacity-30"
        >
          <ChevronLeft className="w-4 h-4" /> Back
        </button>
        {last ? (
          <button
            onClick={submit}
            disabled={!allAnswered}
            className="bg-primary text-primary-foreground px-6 py-2 rounded-xl text-sm font-semibold hover:bg-primary/90 disabled:opacity-40"
          >
            {allAnswered ? "Submit for scoring" : `Answer all ${questions.length} to submit`}
          </button>
        ) : (
          <button
            onClick={() => setStep((s) => Math.min(questions.length - 1, s + 1))}
            className="flex items-center gap-1 bg-primary text-primary-foreground px-5 py-2 rounded-xl text-sm font-semibold hover:bg-primary/90"
          >
            Next <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}

/** Convert the app's CARS-style questions (labelled choices) to StepQuestion. */
export function fromCars(qs: { question: string; choices: { label: string; text: string }[]; correctAnswer: string; explanation?: string; type?: string }[]): StepQuestion[] {
  return qs
    .map((q) => ({
      question: q.question,
      options: q.choices.map((c) => c.text),
      correctIndex: q.choices.findIndex((c) => c.label === q.correctAnswer),
      explanation: q.explanation,
      type: q.type,
    }))
    .filter((q) => q.correctIndex >= 0 && q.options.length >= 2);
}
