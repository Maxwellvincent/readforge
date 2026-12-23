"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  Play, Pause, RotateCcw, ChevronLeft, ChevronRight,
  Zap, BookOpen, CheckCircle, TrendingUp, ArrowUp,
  Loader2, Maximize2, X, Target,
} from "lucide-react";
import { SteppedQuiz, fromCars, type StepQuestion } from "@/components/quiz/SteppedQuiz";
import { countsForLevel, MIN_LEVEL_WORDS, nextTarget } from "@/lib/speed/passage";
import type { SpeedText, TextKind } from "@/lib/speed/types";
import { TextPicker } from "./TextPicker";

interface Props {
  userId: string | null;
  currentWpm: number;
  baselineWpm: number;
}

type QuizQuestion = StepQuestion;

// Where a speed sits, not how good a reader you are. Most adults read
// non-fiction silently at 175–300 WPM, about 238 on average (Brysbaert 2019,
// 190 studies). In a 209-person test, RSVP comprehension held up to 350 WPM
// and fell at 400 and above (Di Nocera 2018).
const RSVP_SAFE_WPM = 350;

function wpmLabel(wpm: number): string {
  if (wpm < 175) return "Below the typical range";
  if (wpm <= 300) return "Typical adult range";
  if (wpm <= RSVP_SAFE_WPM) return "Faster than most";
  return "Skimming range";
}

const PIVOT_CHAR_RATIOS: Record<number, number> = {
  1: 0, 2: 0, 3: 0.3, 4: 0.3, 5: 0.3, 6: 0.35, 7: 0.35, 8: 0.4, 9: 0.4,
};

function getPivotIndex(word: string): number {
  const len = word.length;
  if (len <= 2) return 0;
  const ratio = PIVOT_CHAR_RATIOS[Math.min(len, 9)] ?? 0.4;
  return Math.round(len * ratio);
}

export function RSVPTrainer({ userId, currentWpm, baselineWpm }: Props) {

  // Track current WPM locally so levelUp persists within session
  const [localCurrentWpm, setLocalCurrentWpm] = useState(currentWpm);

  const [textSource, setTextSource] = useState<TextKind | "custom">("curated");
  const [picked, setPicked] = useState<SpeedText | null>(null);
  const [customText, setCustomText] = useState("");

  const startWpm = Math.round(localCurrentWpm / 25) * 25;
  const [wpm, setWpm] = useState(startWpm);
  const [playing, setPlaying] = useState(false);
  const [wordIndex, setWordIndex] = useState(0);
  const [finished, setFinished] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // Focus mode (fullscreen modal)
  const [focusMode, setFocusMode] = useState(false);

  // Comprehension quiz
  const [showQuiz, setShowQuiz] = useState(false);
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [comprehensionScore, setComprehensionScore] = useState<number | null>(null);
  // Live articles and custom text get a quiz made from the passage itself.
  const [genQuiz, setGenQuiz] = useState<QuizQuestion[] | null>(null);
  const [genLoading, setGenLoading] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  // Ids of this run's saved result, so the quiz score can be added after.
  const runIds = useRef<{ id: string | null; logId: string | null }>({ id: null, logId: null });
  const [levelError, setLevelError] = useState<string | null>(null);

  // Ramp: speed eases from the session speed up to the next target across the passage.
  const [ramp, setRamp] = useState(false);

  const activeText = textSource === "custom" ? customText : (picked?.text ?? "");
  const activeQuiz: QuizQuestion[] | null = (textSource !== "custom" && picked?.quiz) || genQuiz;
  const activeTitle = textSource === "custom" ? "Custom text" : (picked?.title ?? "");
  const activeArticleId = textSource === "custom" ? undefined : picked?.key;
  const words = activeText.trim().split(/\s+/).filter(Boolean);
  // Too short to measure speed or quiz fairly: practice, never a level-up.
  const counts = countsForLevel(words.length);
  const currentWord = words[wordIndex] ?? "";
  const pivotIndex = getPivotIndex(currentWord);
  const rampTarget = nextTarget(wpm);
  const liveWpm =
    ramp && words.length > 1 ? Math.round(wpm + ((rampTarget - wpm) * wordIndex) / (words.length - 1)) : wpm;
  const msPerWord = Math.round((60 / liveWpm) * 1000);

  const stop = useCallback(() => {
    setPlaying(false);
  }, []);

  const start = useCallback(() => {
    if (finished) { setWordIndex(0); setFinished(false); }
    setPlaying(true);
  }, [finished]);

  // One timer per word, so the speed can change word by word in ramp mode.
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => {
      if (wordIndex >= words.length - 1) {
        setPlaying(false);
        setFinished(true);
        saveSession();
      } else {
        setWordIndex(wordIndex + 1);
      }
    }, msPerWord);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, wordIndex, msPerWord, words.length]);

  async function saveSession() {
    if (!userId) return;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await fetch("/api/speed/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wpm,
          rampTo: ramp ? rampTarget : undefined,
          mode: "rsvp",
          comprehensionScore,
          title: activeTitle,
          words: words.length,
          articleId: activeArticleId,
        }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Save failed (${res.status})`);
      runIds.current = { id: data.id ?? null, logId: data.logId ?? null };
      setSaved(true);
    } catch (e) {
      setSaveError(e instanceof Error && e.name !== "TimeoutError" ? e.message : "Couldn't save. Check your connection.");
    } finally {
      setSaving(false);
    }
  }

  function reset() {
    stop();
    setWordIndex(0);
    setFinished(false);
    setShowQuiz(false);
    setQuizSubmitted(false);
    setComprehensionScore(null);
    setSaved(false);
    setGenQuiz(null);
    setGenError(null);
    setLevelError(null);
    runIds.current = { id: null, logId: null };
  }

  async function makeQuiz() {
    setGenLoading(true);
    setGenError(null);
    try {
      const res = await fetch("/api/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passage: activeText,
          mode: "comprehension",
          level: textSource === "custom" ? undefined : picked?.level,
          count: 5,
        }),
      });
      const data = await res.json().catch(() => ({}));
      const qs = fromCars(Array.isArray(data.questions) ? data.questions : []);
      if (!qs.length) throw new Error(data.error ?? "Couldn't make questions for this text.");
      setGenQuiz(qs);
      setShowQuiz(true);
    } catch (e) {
      setGenError(e instanceof Error ? e.message : "Couldn't make questions.");
    } finally {
      setGenLoading(false);
    }
  }

  // Score is saved onto this run's result; typed questions also move Level Up skills.
  function submitQuiz(chosen: number[], score: number) {
    if (!activeQuiz) return;
    setComprehensionScore(score);
    setQuizSubmitted(true);
    const correct = chosen.filter((a, i) => a === activeQuiz[i].correctIndex).length;
    const { id, logId } = runIds.current;
    const post = (url: string, body: unknown) =>
      fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {});
    if (id) post("/api/speed/save", { id, comprehensionScore: score });
    post("/api/reading/log", {
      ...(logId ? { id: logId } : { kind: "quiz", title: activeTitle, articleId: activeArticleId, words: words.length }),
      score,
      correct,
      total: activeQuiz.length,
      answers: counts ? activeQuiz.map((q, i) => ({ type: q.type, question: q.question, correct: chosen[i] === q.correctIndex })) : [],
    });
  }

  async function levelUp() {
    const next = nextTarget(wpm);
    setLevelError(null);
    if (userId) {
      try {
        const res = await fetch("/api/speed/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "levelUp", id: runIds.current.id, comprehensionScore }),
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error);
      } catch (e) {
        setLevelError((e instanceof Error && e.name !== "TimeoutError" && e.message) || "Couldn't save your new level. Try again.");
        return;
      }
    }
    setLocalCurrentWpm(next);
    setWpm(next);
    setRamp(false);
    reset();
  }

  const progress = words.length > 0 ? (wordIndex / words.length) * 100 : 0;
  const wpmGain = localCurrentWpm - baselineWpm;
  const target = nextTarget(wpm);

  // Comprehension gates level-up: need >= 70% to advance
  const passedComprehension = comprehensionScore !== null && comprehensionScore >= 70;
  const canLevelUp = counts && quizSubmitted && passedComprehension;

  // The RSVP display — reused in both normal and focus mode
  function RSVPDisplay({ fullscreen = false }: { fullscreen?: boolean }) {
    return (
      <div className={`${fullscreen ? "flex flex-col items-center justify-center h-full" : ""}`}>
        <div className="w-full bg-muted rounded-full h-1 mb-8">
          <div
            className="bg-primary h-1 rounded-full transition-all duration-100"
            style={{ width: `${progress}%` }}
          />
        </div>

        <div className="flex items-center justify-center mb-2 min-h-[80px]">
          {words.length > 0 ? (
            <div className={`rsvp-display flex items-baseline ${fullscreen ? "text-5xl" : ""}`}>
              <span className="text-muted-foreground">
                {currentWord.slice(0, pivotIndex)}
              </span>
              <span className="rsvp-pivot">
                {currentWord[pivotIndex] ?? ""}
              </span>
              <span className="text-muted-foreground">
                {currentWord.slice(pivotIndex + 1)}
              </span>
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">Select or paste a text to begin</p>
          )}
        </div>

        <p className={`text-xs text-muted-foreground mb-8 text-center ${fullscreen ? "text-sm" : ""}`}>
          {wordIndex + 1} / {words.length} · {liveWpm} WPM{ramp ? ` (ramping to ${rampTarget})` : ""}
        </p>

        <div className="flex items-center justify-center gap-4">
          <button
            onClick={() => setWordIndex((p) => Math.max(0, p - 10))}
            disabled={wordIndex === 0}
            className="p-2 rounded-lg border border-border text-muted-foreground hover:border-primary/40 disabled:opacity-30 transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            onClick={playing ? stop : start}
            disabled={words.length === 0}
            className="flex items-center gap-2 bg-primary text-primary-foreground px-8 py-3 rounded-xl font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50"
          >
            {playing ? <><Pause className="w-5 h-5" /> Pause</> : <><Play className="w-5 h-5" />{wordIndex > 0 && !finished ? "Resume" : "Start"}</>}
          </button>
          <button onClick={reset} className="p-2 rounded-lg border border-border text-muted-foreground hover:border-primary/40 transition-colors">
            <RotateCcw className="w-5 h-5" />
          </button>
          <button
            onClick={() => setWordIndex((p) => Math.min(words.length - 1, p + 10))}
            disabled={wordIndex >= words.length - 1}
            className="p-2 rounded-lg border border-border text-muted-foreground hover:border-primary/40 disabled:opacity-30 transition-colors"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* ─── FOCUS MODE MODAL ─────────────────────────────────────────── */}
      {focusMode && (
        <div className="fixed inset-0 bg-background z-50 flex flex-col">
          {/* Header */}
          <div className="flex items-center justify-between px-8 py-4 border-b border-border">
            <div className="flex items-center gap-3">
              <Zap className="w-4 h-4 text-[var(--sand-ink)]" />
              <span className="font-bold text-[var(--sand-ink)]">{liveWpm} WPM</span>
              <span className="text-xs text-muted-foreground">·</span>
              <span className="text-xs text-muted-foreground">
                {activeTitle}
              </span>
            </div>
            <button
              onClick={() => { setFocusMode(false); if (!finished) stop(); }}
              className="p-2 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* RSVP content */}
          <div className="flex-1 flex flex-col items-center justify-center px-8 max-w-2xl mx-auto w-full">
            <RSVPDisplay fullscreen />
          </div>

          {/* Auto-close on finish */}
          {finished && (
            <div className="px-8 pb-8 text-center">
              <p className="text-[var(--sage-ink)] font-semibold mb-3">✓ Session complete at {ramp ? `${wpm} → ${rampTarget}` : wpm} WPM</p>
              <button
                onClick={() => setFocusMode(false)}
                className="bg-primary text-primary-foreground px-6 py-2.5 rounded-xl font-medium text-sm hover:bg-primary/90 transition-colors"
              >
                View Results & Test Comprehension
              </button>
            </div>
          )}
        </div>
      )}

      {/* ─── MAIN PAGE ────────────────────────────────────────────────── */}
      <div className="p-8 max-w-4xl mx-auto">
        <div className="mb-6 flex items-start justify-between">
          <div>
            <h1 className="text-3xl font-bold mb-1">Speed Reading Trainer</h1>
            <p className="text-muted-foreground text-sm">
              RSVP — Rapid Serial Visual Presentation. Calibrated to your level.
            </p>
          </div>
          <button
            onClick={() => setFocusMode(true)}
            disabled={words.length === 0}
            className="flex items-center gap-2 border border-border rounded-xl px-4 py-2 text-sm text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors disabled:opacity-40"
          >
            <Maximize2 className="w-4 h-4" /> Focus Mode
          </button>
        </div>

        {/* Adaptive Level Banner */}
        <div className="bg-card border border-border rounded-[10px] p-4 mb-6 flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-4">
            <div className="text-center">
              <p className="text-xs text-muted-foreground uppercase tracking-wide mb-0.5">Baseline</p>
              <p className="text-lg font-bold">{baselineWpm} <span className="text-xs font-normal text-muted-foreground">WPM</span></p>
            </div>
            <TrendingUp className="w-4 h-4 text-primary" />
            <div className="text-center">
              <p className="text-xs text-muted-foreground uppercase tracking-wide mb-0.5">Current</p>
              <p className="text-lg font-bold text-primary">{localCurrentWpm} <span className="text-xs font-normal text-muted-foreground">WPM</span></p>
            </div>
            <div className="text-center">
              <p className="text-xs text-muted-foreground uppercase tracking-wide mb-0.5">Next Target</p>
              <p className="text-lg font-bold text-[var(--sand-ink)]">{target} <span className="text-xs font-normal text-muted-foreground">WPM</span></p>
            </div>
          </div>
          <div className="flex flex-col items-end">
            <span className="text-xs font-semibold text-primary uppercase tracking-wide">{wpmLabel(localCurrentWpm)}</span>
            {wpmGain > 0 && <span className="text-xs text-[var(--sage-ink)]">+{wpmGain} WPM from baseline</span>}
          </div>
        </div>

        {/* Text Selection */}
        <div className="bg-card border border-border rounded-[10px] p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold">Choose Your Text</h2>
            {/* Source tabs */}
            <div className="flex gap-1 text-sm">
              {(["curated", "live", "custom"] as const).map((src) => (
                <button
                  key={src}
                  onClick={() => { if (src !== textSource) { setTextSource(src); setPicked(null); reset(); } }}
                  aria-pressed={textSource === src}
                  className={`px-3 py-1.5 rounded-lg border transition-colors ${
                    textSource === src
                      ? "bg-[color-mix(in_oklab,var(--sage)_28%,transparent)] border-primary/50 text-foreground font-medium"
                      : "border-border text-foreground hover:border-primary/40"
                  }`}
                >
                  {src === "curated" ? "Curated" : src === "live" ? "Live Articles" : "Custom"}
                </button>
              ))}
            </div>
          </div>

          {textSource !== "custom" && (
            <TextPicker kind={textSource} selectedKey={picked?.key ?? null} onPick={(t) => { setPicked(t); reset(); }} />
          )}

          {/* CUSTOM */}
          {textSource === "custom" && (
            <textarea
              value={customText}
              onChange={(e) => { setCustomText(e.target.value); reset(); }}
              placeholder="Paste any text here to practice speed reading..."
              className="w-full bg-card border border-border rounded-xl px-4 py-3 text-sm outline-none focus:border-primary transition-colors h-32 resize-none"
            />
          )}

          {words.length > 0 && (
            <p className="text-sm text-muted-foreground mt-3">
              {words.length} words · ~{Math.round(Math.max(1, words.length / wpm))} min at {wpm} WPM
              {!counts && <> · Practice only: texts under {MIN_LEVEL_WORDS} words can&apos;t raise your level.</>}
            </p>
          )}
        </div>

        {/* WPM Control */}
        <div className="bg-card border border-border rounded-[10px] p-6 mb-6">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="font-semibold">Session Speed</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Pre-set to your current level — adjust to challenge yourself</p>
            </div>
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-[var(--sand-ink)]" />
              <span className="text-2xl font-bold text-[var(--sand-ink)]">{wpm}</span>
              <span className="text-sm text-muted-foreground">WPM</span>
            </div>
          </div>
          <input
            type="range"
            min={100}
            max={1000}
            step={25}
            value={wpm}
            onChange={(e) => { setWpm(Number(e.target.value)); reset(); }}
            className="w-full accent-primary"
          />
          <div className="flex justify-between text-xs text-muted-foreground mt-1">
            <span>100</span>
            <span>240 (avg)</span>
            <span>600</span>
            <span>1000</span>
          </div>
          {wpm > RSVP_SAFE_WPM && (
            <p className="mt-2 text-xs text-[var(--rose-ink)]">
              In testing, comprehension of word-by-word text fell above {RSVP_SAFE_WPM} WPM. Fine for skimming, not for learning.
            </p>
          )}
          <div className="flex gap-2 mt-3 flex-wrap">
            {[
              { label: "Comfort", value: Math.max(100, startWpm - 50) },
              { label: "Current", value: startWpm },
              { label: "Target", value: target },
              { label: "Push", value: Math.round((target * 1.1) / 25) * 25 },
            ].map((preset) => (
              <button
                key={preset.label}
                onClick={() => { setWpm(preset.value); reset(); }}
                className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                  wpm === preset.value
                    ? "bg-[color-mix(in_oklab,var(--sage)_28%,transparent)] border-primary/40 text-primary"
                    : "border-border text-muted-foreground hover:border-primary/30"
                }`}
              >
                {preset.label} · {preset.value}
              </button>
            ))}
          </div>
          <label className="mt-4 flex items-start gap-3 rounded-xl border border-border px-4 py-3 cursor-pointer hover:border-primary/30">
            <input
              type="checkbox"
              checked={ramp}
              onChange={(e) => { setRamp(e.target.checked); reset(); }}
              className="mt-1 accent-primary"
            />
            <span className="text-sm">
              <span className="font-medium">Ramp mode: {wpm} → {rampTarget} WPM</span>
              <span className="block text-xs text-muted-foreground">
                Starts at your session speed and speeds up gradually to the target by the last word. {rampTarget} only becomes your Current if you pass the quiz (70%+).
              </span>
            </span>
          </label>
        </div>

        {/* RSVP Display */}
        <div className="bg-card border border-border rounded-[10px] p-10 mb-6 text-center">
          <RSVPDisplay />
        </div>

        {/* ─── FINISHED STATE ─────────────────────────────────────────── */}
        {finished && (
          <div className="bg-card border border-primary/30 rounded-[10px] p-6 mb-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                {saving ? (
                  <Loader2 className="w-8 h-8 text-primary animate-spin" />
                ) : (
                  <CheckCircle className="w-8 h-8 text-primary" />
                )}
                <div>
                  <h3 className="text-xl font-bold">Session Complete — {ramp ? `${wpm} → ${rampTarget}` : wpm} WPM</h3>
                  <p className="text-xs text-muted-foreground">
                    {saved ? "Logged to your profile ✓" : saving ? "Saving..." : saveError ? (
                      <button onClick={saveSession} className="underline text-[var(--sand-ink)]">
                        {saveError} Retry
                      </button>
                    ) : ""}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-xs text-muted-foreground">Next target</p>
                <p className="text-lg font-bold text-[var(--sand-ink)]">{target} WPM</p>
              </div>
            </div>

            {/* Comprehension result (after quiz) */}
            {quizSubmitted && comprehensionScore !== null && (
              <div className={`rounded-xl p-4 mb-4 text-sm ${
                canLevelUp
                  ? "bg-card border border-border text-[var(--sage-ink)]"
                  : "bg-card border border-border text-[var(--sand-ink)]"
              }`}>
                {canLevelUp ? (
                  <>
                    <p className="font-semibold mb-1">✓ {comprehensionScore}% comprehension — ready to level up!</p>
                    <p className="text-xs opacity-80">
                      {ramp
                        ? <>You held on as speed climbed to {rampTarget} WPM. Level up to make <strong>{target} WPM</strong> your Current.</>
                        : <>You read {wpm} WPM with strong retention. Next target: <strong>{target} WPM</strong>.</>}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold mb-1">
                      {comprehensionScore}% comprehension — keep building at this speed
                    </p>
                    <p className="text-xs opacity-80">
                      {!counts ? `This text is under ${MIN_LEVEL_WORDS} words, so it's practice only. Pick a longer one to level up.` : <>
                      Need 70%+ comprehension to advance. Read {wpm} WPM again and focus on retention before leveling up.
                      </>}
                    </p>
                  </>
                )}
              </div>
            )}

            {!quizSubmitted && (
              <div className="bg-muted/40 rounded-xl p-4 mb-4 text-sm text-muted-foreground flex items-start gap-3">
                <Target className="w-4 h-4 mt-0.5 shrink-0 text-primary" />
                <p>
                  {counts
                    ? "Speed alone isn't enough. Test your comprehension below to unlock level-up. You need 70%+ to advance."
                    : `Practice only: this text is under ${MIN_LEVEL_WORDS} words, so it can't raise your level.`}
                </p>
              </div>
            )}

            <div className="flex gap-3 flex-wrap">
              <button
                onClick={reset}
                className="flex items-center gap-2 border border-border px-5 py-2.5 rounded-xl text-sm font-medium hover:bg-muted/50 transition-colors"
              >
                <RotateCcw className="w-4 h-4" /> Try Again
              </button>
              {canLevelUp && (
                <button
                  onClick={levelUp}
                  className="flex items-center gap-2 bg-card border border-border text-[var(--sage-ink)] px-5 py-2.5 rounded-xl text-sm font-medium hover:bg-card transition-colors"
                >
                  <ArrowUp className="w-4 h-4" /> Level Up to {target} WPM
                </button>
              )}
              {!showQuiz && activeQuiz && !quizSubmitted && (
                <button
                  onClick={() => setShowQuiz(true)}
                  className="flex items-center gap-2 bg-[color-mix(in_oklab,var(--sage)_28%,transparent)] border border-primary/30 text-primary px-5 py-2.5 rounded-xl text-sm font-medium transition-colors"
                >
                  <BookOpen className="w-4 h-4" /> Test Comprehension
                </button>
              )}
              {!activeQuiz && (
                <button
                  onClick={makeQuiz}
                  disabled={genLoading || words.length < 40}
                  className="flex items-center gap-2 bg-[color-mix(in_oklab,var(--sage)_28%,transparent)] border border-primary/30 text-primary px-5 py-2.5 rounded-xl text-sm font-medium transition-colors disabled:opacity-50"
                >
                  {genLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <BookOpen className="w-4 h-4" />}
                  {genLoading ? "Making questions…" : "Test Comprehension"}
                </button>
              )}
            </div>
            {genError && <p className="text-xs text-[var(--rose-ink)] mt-3">{genError}</p>}
            {levelError && <p className="text-xs text-[var(--rose-ink)] mt-3">{levelError}</p>}
          </div>
        )}

        {/* ─── COMPREHENSION QUIZ ─────────────────────────────────────── */}
        {showQuiz && activeQuiz && (
          <div className="bg-card border border-border rounded-[10px] p-6 mb-6">
            {!quizSubmitted && (
              <div className="flex items-center gap-3 mb-5">
                <BookOpen className="w-5 h-5 text-primary" />
                <h3 className="font-bold text-lg">Comprehension Quiz</h3>
                <span className="text-xs text-muted-foreground ml-auto">{counts ? "70% or above unlocks level-up" : "Practice only"}</span>
              </div>
            )}
            <SteppedQuiz key={activeQuiz[0]?.question} questions={activeQuiz} onSubmit={submitQuiz} />
          </div>
        )}

        {/* Tips */}
        <div className="mt-2 bg-muted/30 rounded-[10px] p-5">
          <h3 className="font-semibold text-sm mb-3">What this can and can&apos;t do</h3>
          <div className="grid md:grid-cols-2 gap-3">
            {[
              { tip: "Rest your eye on the red letter. This is a pacing and focus drill. It doesn't teach faster reading on a normal page, where looking back is part of understanding.", icon: "🎯" },
              { tip: "Level up only after 70%+ comprehension at current speed. Speed without retention is wasted.", icon: "📈" },
              { tip: "Use Focus Mode for distraction-free training — fullscreen with nothing but the word.", icon: "🧠" },
              { tip: "The MCAT sets no reading speed. Good college readers move at about 200 to 400 WPM. Lasting speed comes from reading more and knowing more words.", icon: "⏱️" },
            ].map((t, i) => (
              <div key={i} className="flex gap-3 text-sm text-muted-foreground">
                <span className="text-base shrink-0">{t.icon}</span>
                <span>{t.tip}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
