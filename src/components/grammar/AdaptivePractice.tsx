"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, BookOpen, ChevronRight, Flame, Lightbulb, Loader2, Square } from "lucide-react";
import type { GrammarLesson } from "@/types";
import { useAnswerPick } from "@/components/quiz/useAnswerPick";
import { difficultyFor, rankFor, SKILL_BY_ID, type LevelSkillId } from "@/lib/levels/skills";

interface Q {
  id: string;
  sentence: string;
  question: string;
  choices: string[];
  answer: number;
  explanation: string;
  hint: string;
  source: string | null;
  difficulty: number; // 0 = warm-up from the lesson itself
}

const post = <T,>(url: string, body: unknown): Promise<T | null> =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then((r) => (r.ok ? (r.json() as Promise<T>) : null))
    .catch(() => null);

const LEVEL_FLOOR = [0, 0, 30, 50, 70, 90];
const LEVEL_CEIL = [0, 30, 50, 70, 90, 100];

/** The lesson's own drills, shown first so practice starts instantly. */
function warmups(lesson: GrammarLesson): Q[] {
  return lesson.drill
    .filter((d) => d.choices?.length)
    .map((d) => ({
      id: d.id,
      sentence: d.sentence,
      question: d.question,
      choices: d.choices!,
      answer: d.choices!.indexOf(d.correctAnswer),
      explanation: d.explanation,
      hint: "",
      source: null,
      difficulty: 0,
    }));
}

export function AdaptivePractice({
  moduleId,
  lesson,
  skill,
  onSessionEnd,
}: {
  moduleId: string;
  lesson: GrammarLesson;
  skill: LevelSkillId;
  onSessionEnd: (correct: number, total: number) => void;
}) {
  const [queue, setQueue] = useState<Q[]>(() => warmups(lesson));
  const [pos, setPos] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [showRule, setShowRule] = useState(false);
  const [score, setScore] = useState<number | null>(null);
  const [startScore, setStartScore] = useState<number | null>(null);
  const [streak, setStreak] = useState(0);
  const [tally, setTally] = useState({ correct: 0, total: 0 });
  const [shift, setShift] = useState<"up" | "down" | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ended, setEnded] = useState(false);
  const busy = useRef(false);
  const asked = useRef<string[]>([]);

  const level = score === null ? null : difficultyFor(score);
  const q = queue[pos];
  const { chosen, choose, check } = useAnswerPick(q, picked !== null, submit);

  const fetchMore = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setError(null);
    const d = await post<{ score: number; difficulty: number; questions: Q[] }>("/api/grammar/practice", {
      moduleId,
      lessonId: lesson.id,
      count: 5,
      avoid: asked.current.slice(-12),
    });
    busy.current = false;
    setLoading(false);
    if (!d?.questions?.length) {
      setError("Couldn't build new questions just now.");
      return;
    }
    setScore((s) => s ?? d.score);
    setStartScore((s) => s ?? d.score);
    setQueue((prev) => [...prev, ...d.questions]);
  }, [moduleId, lesson.id]);

  useEffect(() => {
    void fetchMore(); // start the first batch while warm-ups play
  }, [fetchMore]);

  function submit(i: number) {
    if (picked !== null || !q) return;
    setPicked(i);
    const correct = i === q.answer;
    asked.current.push(q.question);
    setTally((t) => ({ correct: t.correct + (correct ? 1 : 0), total: t.total + 1 }));
    setStreak((s) => (correct ? s + 1 : 0));
    if (!correct) setShowRule(true);
    post<{ score: number }>("/api/levels", { action: "answer", skill, correct, stem: `${q.question} ${q.sentence}`.slice(0, 200) }).then((st) => {
      if (typeof st?.score !== "number") return;
      const before = score === null ? null : difficultyFor(score);
      const after = difficultyFor(st.score);
      if (before !== null && after !== before) setShift(after > before ? "up" : "down");
      setScore(st.score);
    });
  }

  function next() {
    const nextPos = pos + 1;
    // After a level change, drop questions written for the old level and fetch fresh ones.
    let upcoming = queue;
    if (shift && level !== null) {
      upcoming = [...queue.slice(0, nextPos), ...queue.slice(nextPos).filter((x) => x.difficulty === 0 || x.difficulty === level)];
      setQueue(upcoming);
      setShift(null);
    }
    if (upcoming.length - nextPos <= 2) void fetchMore();
    setPos(nextPos);
    setPicked(null);
    setShowHint(false);
    setShowRule(false);
  }

  function end() {
    setEnded(true);
    if (tally.total) onSessionEnd(tally.correct, tally.total);
  }

  if (ended) {
    const delta = score !== null && startScore !== null ? score - startScore : 0;
    return (
      <div className="bg-card border border-border rounded-[10px] p-6 text-center">
        <h3 className="text-lg font-semibold mb-1">Session done</h3>
        <p className="text-sm text-muted-foreground mb-4">
          {tally.correct}/{tally.total} right
          {score !== null && (
            <>
              {" "}· {SKILL_BY_ID[skill].label} {score}/100 ({delta >= 0 ? "+" : ""}
              {delta})
            </>
          )}
        </p>
        <div className="flex justify-center gap-2">
          <button
            onClick={() => {
              setEnded(false);
              setTally({ correct: 0, total: 0 });
              setStartScore(score);
              if (!queue[pos]) void fetchMore();
            }}
            className="text-sm px-4 py-2 rounded-lg bg-primary text-primary-foreground"
          >
            Keep going
          </button>
          <Link href="/train/levels" className="text-sm px-4 py-2 rounded-lg border border-border">
            See Level Up
          </Link>
        </div>
      </div>
    );
  }

  const isRight = picked !== null && q && picked === q.answer;
  const hintsOn = level === null || level <= 3;
  const pct =
    score === null || level === null
      ? 0
      : Math.min(100, Math.round(((score - LEVEL_FLOOR[level]) / (LEVEL_CEIL[level] - LEVEL_FLOOR[level])) * 100));

  return (
    <div className="space-y-4">
      {/* Where you stand: it moves with every answer. */}
      <div className="bg-card border border-border rounded-[10px] px-5 py-3 flex items-center gap-4 text-xs">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1.5">
            <span className="font-semibold text-sm">{level ? `Level ${level}` : "Warm-up"}</span>
            {score !== null && (
              <span className="text-muted-foreground">
                {SKILL_BY_ID[skill].label} {score}/100 · {rankFor(score).name}
              </span>
            )}
          </div>
          <div className="h-1.5 rounded-full bg-muted overflow-hidden">
            <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>
        {streak >= 2 && (
          <span className="flex items-center gap-1 text-[var(--sand-ink)] font-medium">
            <Flame className="w-3.5 h-3.5" /> {streak}
          </span>
        )}
        <span className="text-muted-foreground">
          {tally.correct}/{tally.total}
        </span>
        <button onClick={end} className="flex items-center gap-1 text-muted-foreground hover:text-foreground">
          <Square className="w-3 h-3" /> End
        </button>
      </div>

      {shift && (
        <div className="text-xs rounded-lg border border-border bg-card px-4 py-2 flex items-center gap-2">
          {shift === "up" ? <ArrowUp className="w-3.5 h-3.5 text-[var(--sage-ink)]" /> : <ArrowDown className="w-3.5 h-3.5 text-[var(--rose-ink)]" />}
          {shift === "up"
            ? `Level ${level}: sentences get longer and the traps get subtler.`
            : `Back to Level ${level} to lock the basics in.`}
        </div>
      )}

      {!q ? (
        <div className="bg-card border border-border rounded-[10px] p-10 text-center text-sm text-muted-foreground">
          {loading ? (
            <span className="inline-flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Building questions from your reading…
            </span>
          ) : (
            <>
              <p className="mb-3">{error ?? "No questions ready."}</p>
              <button onClick={() => void fetchMore()} className="text-sm px-4 py-2 rounded-lg border border-border">
                Try again
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="bg-card border border-border rounded-[10px] p-6">
          <div className="flex items-center justify-between mb-4 text-xs text-muted-foreground">
            <span className="uppercase tracking-wide font-medium">
              {q.difficulty === 0 ? "Warm-up" : `Level ${q.difficulty}`}
            </span>
            {q.source && (
              <span className="flex items-center gap-1 truncate max-w-[60%]" title={q.source}>
                <BookOpen className="w-3 h-3 shrink-0" /> From your reading: {q.source}
              </span>
            )}
          </div>

          <div className="mb-4 bg-muted/40 rounded-xl p-4">
            <p className="reading italic">&ldquo;{q.sentence}&rdquo;</p>
          </div>
          <p className="reading-sm font-semibold mb-4">{q.question}</p>

          <div className="space-y-2 mb-4">
            {q.choices.map((c, i) => {
              let style = "border-border bg-background hover:border-primary/40";
              if (picked !== null && i === q.answer) style = "border-[var(--sage-ink)] bg-card text-[var(--sage-ink)]";
              else if (chosen === i) style = "border-primary bg-[color-mix(in_oklab,var(--sage)_28%,transparent)] text-primary";
              else if (picked === i) style = "border-[var(--rose-ink)] bg-card text-[var(--rose-ink)]";
              return (
                <button
                  key={i}
                  aria-pressed={chosen === i}
                  onClick={() => choose(i)}
                  disabled={picked !== null}
                  className={`w-full text-left px-4 py-3 rounded-xl border reading-sm transition-colors ${style}`}
                >
                  {c}
                </button>
              );
            })}
          </div>

          {picked === null && (
            <button
              onClick={check}
              disabled={chosen === null}
              className="mb-4 w-full bg-primary text-primary-foreground py-2.5 rounded-xl font-medium text-sm hover:bg-primary/90 disabled:opacity-50"
            >
              Check
            </button>
          )}

          {picked === null && q.hint && hintsOn && (
            <div className="text-xs">
              {showHint ? (
                <p className="flex gap-2 text-muted-foreground">
                  <Lightbulb className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {q.hint}
                </p>
              ) : (
                <button onClick={() => setShowHint(true)} className="text-muted-foreground hover:text-foreground flex items-center gap-1">
                  <Lightbulb className="w-3.5 h-3.5" /> Hint
                </button>
              )}
            </div>
          )}

          {picked !== null && (
            <>
              <div className="rounded-xl border border-border p-4 mb-3 text-sm">
                <p className={`font-semibold mb-1 ${isRight ? "text-[var(--sage-ink)]" : "text-[var(--rose-ink)]"}`}>
                  {isRight ? "✓ Right" : `✗ It's: ${q.choices[q.answer]}`}
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed">{q.explanation}</p>
              </div>
              {showRule && (
                <div className="rounded-xl bg-muted/40 p-4 mb-3 text-xs leading-relaxed">
                  <p className="font-semibold mb-1">Rule refresher: {lesson.title}</p>
                  <p>{lesson.concept}</p>
                </div>
              )}
              <button
                onClick={next}
                className="w-full flex items-center justify-center gap-2 bg-primary text-primary-foreground py-2.5 rounded-xl font-medium text-sm hover:bg-primary/90"
              >
                Next <ChevronRight className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      )}

      {!hintsOn && <p className="text-xs text-muted-foreground text-center">Hints are off from Level 4. You&apos;ve outgrown them.</p>}
    </div>
  );
}
