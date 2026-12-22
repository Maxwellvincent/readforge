"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Stethoscope, BookOpen } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import type { Vignette } from "@/lib/training/ai";
import { ERROR_TAGS, wordCount, type ErrorTag } from "@/lib/training/skills";
import { cn } from "@/lib/utils";
import {
  api,
  ChoiceRow,
  ErrorBox,
  fmt,
  PageHeader,
  Panel,
  PrimaryButton,
  ScaleRow,
  ScorePill,
  TextArea,
  useStopwatch,
  useTrainingProfile,
} from "./shared";

type Phase = "setup" | "primer" | "leadin" | "stem" | "feedback" | "summary";

interface VignetteResult {
  index: number;
  topic: string;
  correct: boolean;
  seconds: number;
  words: number;
  attention: number;
  compression: number;
  task: number;
  confidence: number;
  tags: ErrorTag[];
  level: number;
}

const LEVEL_KEY = "readforge:vignette-level";
const RECENT_KEY = "readforge:vignette-recent";

/** Topics and body systems you've had lately (this device), newest last, so new vignettes avoid them. */
function readRecent(): { topic: string; system?: string }[] {
  try {
    const xs = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(xs) ? xs.filter((x) => x && typeof x.topic === "string").slice(-40) : [];
  } catch {
    return [];
  }
}
function remember(v: Vignette) {
  const xs = [...readRecent(), { topic: v.topic, system: v.system }].slice(-40);
  localStorage.setItem(RECENT_KEY, JSON.stringify(xs));
}
const clampLevel = (n: number) => Math.max(1, Math.min(5, n));

/**
 * Ramp rule: two strong answers in a row (right, and at least 60% of the key lines tagged) move you up a level;
 * two misses in your last three move you down. Otherwise you stay put.
 */
function rampLevel(level: number, history: VignetteResult[]): number {
  const last2 = history.slice(-2);
  const last3 = history.slice(-3);
  const atThisLevel = (r: VignetteResult) => r.level === level;
  if (last2.length === 2 && last2.every((r) => atThisLevel(r) && r.correct && r.attention >= 60)) return clampLevel(level + 1);
  if (last3.filter((r) => atThisLevel(r) && !r.correct).length >= 2) return clampLevel(level - 1);
  return level;
}

function f1(picked: number[], truth: number[]): number {
  if (truth.length === 0) return picked.length === 0 ? 100 : 0;
  const tp = picked.filter((p) => truth.includes(p)).length;
  if (tp === 0) return 0;
  const precision = tp / picked.length;
  const recall = tp / truth.length;
  return Math.round(((2 * precision * recall) / (precision + recall)) * 100);
}

export function VignetteTrainer() {
  const profile = useTrainingProfile();
  const [phase, setPhase] = useState<Phase>("setup");
  const [chosenLevel, setLevel] = useState<number | null>(null);
  const [savedLevel, setSavedLevel] = useState<number | null>(null);
  const [liveLevel, setLiveLevel] = useState<number | null>(null);
  const [levelNote, setLevelNote] = useState<string | null>(null);
  const nextLevel = useRef<number | null>(null);
  const autoStarted = useRef(false);
  const [blockSize, setBlockSize] = useState(5);
  const [topic, setTopic] = useState("");
  const [showPrimer, setShowPrimer] = useState(true);
  const [index, setIndex] = useState(0);
  const [v, setV] = useState<Vignette | null>(null);
  const nextV = useRef<Promise<Vignette> | null>(null);
  const [task, setTask] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const [oneLiner, setOneLiner] = useState("");
  const [choice, setChoice] = useState<number | null>(null);
  const [confidence, setConfidence] = useState<number | null>(null);
  const [selfTag, setSelfTag] = useState<ErrorTag | null>(null);
  const [current, setCurrent] = useState<VignetteResult | null>(null);
  const [feedback, setFeedback] = useState<{ task: string; compress: string }>({ task: "", compress: "" });
  const [results, setResults] = useState<VignetteResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clock = useStopwatch(phase === "leadin" || phase === "stem");

  // Where you left off last block, else what your recent answers suggest. You never have to pick.
  useEffect(() => {
    const n = Number(localStorage.getItem(LEVEL_KEY));
    if (n >= 1 && n <= 5) setSavedLevel(n); // eslint-disable-line react-hooks/set-state-in-effect
  }, []);
  const startLevel = chosenLevel ?? savedLevel ?? profile?.vignetteLevel ?? null;
  const level = liveLevel ?? startLevel;

  function fetchVignette(lvl: number) {
    const recent = readRecent();
    return api<Vignette>("/api/training/ai", {
      action: "vignette",
      level: lvl,
      topic: topic || undefined,
      avoidTopics: recent.map((r) => r.topic),
      avoidSystems: recent.slice(-5).flatMap((r) => (r.system ? [r.system] : [])),
    });
  }

  // From the dashboard plan (/train/vignette?start=1): start the block straight away.
  useEffect(() => {
    if (autoStarted.current || startLevel === null || profile === null) return;
    if (new URLSearchParams(window.location.search).get("start") !== "1") return;
    autoStarted.current = true;
    window.history.replaceState(null, "", window.location.pathname);
    void begin(0, startLevel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startLevel, profile]);

  async function begin(i: number, lvl: number) {
    setLoading(true);
    setError(null);
    if (i === 0) {
      setResults([]);
      setLevelNote(null);
    }
    setLiveLevel(lvl);
    try {
      // Use the pre-fetched vignette only if it was made at this level.
      const pre = nextLevel.current === lvl ? nextV.current : null;
      const vig = await (pre ?? fetchVignette(lvl));
      nextV.current = null;
      nextLevel.current = null;
      remember(vig); // before the next one is fetched, so it steers clear of this one
      setV(vig);
      setIndex(i);
      setTask("");
      setPicked([]);
      setOneLiner("");
      setChoice(null);
      setConfidence(null);
      setSelfTag(null);
      setCurrent(null);
      clock.reset();
      setPhase(showPrimer ? "primer" : "leadin");
      // Pre-fetch the next one while this is being worked on.
      if (i + 1 < blockSize) {
        nextLevel.current = lvl;
        nextV.current = fetchVignette(lvl);
        nextV.current.catch(() => (nextV.current = null));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't make a vignette");
    } finally {
      setLoading(false);
    }
  }

  async function submit() {
    if (!v || choice === null || confidence === null) return;
    const seconds = clock.seconds;
    setLoading(true);
    setError(null);
    try {
      const g = await api<{ score: number; taskScore: number; feedback: string; taskFeedback?: string; compressFeedback?: string }>("/api/training/ai", {
        action: "gradeCompression",
        vignette: v,
        oneLiner,
        task,
      });
      const res: VignetteResult = {
        index,
        topic: v.topic,
        correct: choice === v.answer,
        seconds,
        words: wordCount(v.sentences.join(" ") + " " + v.leadIn),
        attention: f1(picked, v.relevant),
        compression: g.score,
        task: g.taskScore,
        confidence,
        tags: [],
        level: level ?? 1,
      };
      setCurrent(res);
      setFeedback({ task: g.taskFeedback ?? "", compress: g.compressFeedback ?? g.feedback });
      setPhase("feedback");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Grading failed");
    } finally {
      setLoading(false);
    }
  }

  async function advance() {
    if (!current) return;
    const done = { ...current, tags: !current.correct && selfTag ? [selfTag] : [] };
    const all = [...results, done];
    setResults(all);
    const cur = level ?? 1;
    const next = rampLevel(cur, all);
    if (next !== cur) setLevelNote(next > cur ? `Up to level ${next}: longer stems, more noise.` : `Back to level ${next} to steady up.`);
    else setLevelNote(null);
    localStorage.setItem(LEVEL_KEY, String(next));
    setSavedLevel(next);
    if (index + 1 < blockSize) {
      begin(index + 1, next);
      return;
    }
    setLoading(true);
    try {
      await api("/api/training/save", {
        mode: "vignette",
        domain: "medical",
        title: `Vignette block · level ${all[0].level}${all[all.length - 1].level !== all[0].level ? `→${all[all.length - 1].level}` : ""}`,
        data: { level: all[0].level, endLevel: next, results: all },
        attempts: all.flatMap((r) => [
          { skill: "vignette_accuracy", score: r.correct ? 100 : 0, seconds: r.seconds, words: r.words, confidence: r.confidence, error_tags: r.tags },
          { skill: "selective_attention", score: r.attention },
          { skill: "compression", score: r.compression },
          { skill: "question_interpretation", score: r.task },
        ]),
      });
      setPhase("summary");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setLoading(false);
    }
  }

  const togglePick = (i: number) => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]));

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <PageHeader
        title="Vignette Speed"
        subtitle="Question first, then hunt for only what it needs. Tag the lines that matter, squeeze it to one sentence, answer."
        icon={<Stethoscope className="w-6 h-6 text-rose-400" />}
      />

      {phase === "setup" && (
        <Panel className="space-y-5">
          <div>
            <p className="text-sm font-medium">
              {startLevel === null ? "Finding your level…" : `You start at level ${startLevel} of 5`}
            </p>
            <p className="text-sm text-muted-foreground mt-1">
              {chosenLevel !== null
                ? "You set this one yourself."
                : savedLevel !== null
                  ? "Where your last block ended."
                  : "From your recent vignette answers."}{" "}
              It moves as you go: two strong answers in a row take you up a level, two misses in three bring you down.
              Higher levels mean longer stems with more distractors.
            </p>
          </div>
          <ErrorBox message={error} />
          <PrimaryButton loading={loading} disabled={startLevel === null} onClick={() => begin(0, startLevel ?? 1)}>
            Start {blockSize}-question block
          </PrimaryButton>
          <details className="rounded-xl border border-border px-4 py-3">
            <summary className="cursor-pointer text-sm text-muted-foreground">Options: length, topic, knowledge first, level</summary>
            <div className="space-y-5 pt-4">
              <ChoiceRow
                label="Block length (endurance)"
                value={blockSize}
                onChange={setBlockSize}
                options={[3, 5, 10, 20].map((n) => ({ value: n, label: `${n} questions` }))}
              />
              <div>
                <p className="text-sm font-medium mb-2">Topic (optional)</p>
                <input
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="e.g. alcohol use disorder, renal, cardio"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
                />
              </div>
              <ChoiceRow
                label="Show the needed knowledge first?"
                value={showPrimer ? 1 : 0}
                onChange={(x) => setShowPrimer(x === 1)}
                options={[
                  { value: 1, label: "Yes, test reading only" },
                  { value: 0, label: "No, full exam mode" },
                ]}
              />
              <ChoiceRow
                label="Start at a different level (it still adjusts as you go)"
                value={chosenLevel}
                onChange={setLevel}
                options={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: `Level ${n}` }))}
              />
            </div>
          </details>
        </Panel>
      )}

      {phase !== "setup" && phase !== "summary" && v && (
        <div className="flex justify-between text-sm text-muted-foreground mb-3 font-mono">
          <span>
            Question {index + 1}/{blockSize} · level {level}
            {/* The topic would give the answer away, so it shows only once you've answered. */}
            {phase === "feedback" && ` · ${v.topic}`}
          </span>
          <span>{fmt(clock.seconds)}</span>
        </div>
      )}
      {levelNote && phase !== "setup" && phase !== "summary" && (
        <p className="text-sm text-primary mb-3">{levelNote}</p>
      )}

      {phase === "primer" && v && (
        <Panel className="space-y-4">
          <p className="flex items-center gap-2 font-semibold text-sm">
            <BookOpen className="w-4 h-4" /> Knowledge you&apos;ll need
          </p>
          <p className="text-sm leading-7">{v.primer}</p>
          <PrimaryButton onClick={() => { clock.reset(); setPhase("leadin"); }}>Got it, start the clock</PrimaryButton>
        </Panel>
      )}

      {phase === "leadin" && v && (
        <Panel className="space-y-4">
          <p className="text-xs uppercase tracking-wider text-rose-400">Step 1 · Read the question first</p>
          <p className="font-medium text-lg">{v.leadIn}</p>
          <div>
            <p className="text-sm font-medium mb-1.5">In a few words, what are you hunting for?</p>
            <input
              autoFocus
              value={task}
              onChange={(e) => setTask(e.target.value)}
              placeholder="e.g. the most likely diagnosis"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
            />
          </div>
          <PrimaryButton disabled={task.trim().length < 3} onClick={() => setPhase("stem")}>
            Show the stem
          </PrimaryButton>
        </Panel>
      )}

      {phase === "stem" && v && (
        <Panel className="space-y-5">
          <div>
            <p className="text-xs uppercase tracking-wider text-rose-400 mb-1">Step 2 · Tap the lines that matter for: {task}</p>
            <div className="space-y-1">
              {v.sentences.map((s, i) => (
                <button
                  key={i}
                  onClick={() => togglePick(i)}
                  className={cn(
                    "w-full text-left px-3 py-1.5 rounded-lg reading transition-colors",
                    picked.includes(i) ? "bg-rose-500/15 ring-1 ring-rose-500/40" : "hover:bg-accent"
                  )}
                >
                  {s}
                </button>
              ))}
            </div>
            <p className="mt-3 font-medium">{v.leadIn}</p>
          </div>
          <div>
            <p className="text-sm font-medium mb-1.5">Step 3 · Compress it to one sentence</p>
            <TextArea rows={2} className="min-h-16" value={oneLiner} onChange={(e) => setOneLiner(e.target.value)} placeholder="e.g. 60M smoker, painless jaundice, weight loss" />
          </div>
          <div>
            <p className="text-sm font-medium mb-1.5">Step 4 · Answer</p>
            <div className="space-y-1.5">
              {v.choices.map((c, i) => (
                <button
                  key={i}
                  onClick={() => setChoice(i)}
                  className={cn(
                    "w-full text-left px-3 py-2 rounded-lg border text-sm",
                    choice === i ? "border-primary bg-primary/10" : "border-border hover:bg-accent"
                  )}
                >
                  {String.fromCharCode(65 + i)}. {c}
                </button>
              ))}
            </div>
          </div>
          <ScaleRow label="Confidence" value={confidence} onChange={setConfidence} low="Guess" high="Sure" />
          <ErrorBox message={error} />
          <PrimaryButton loading={loading} disabled={choice === null || confidence === null || oneLiner.trim().length < 5} onClick={submit}>
            Submit
          </PrimaryButton>
        </Panel>
      )}

      {phase === "feedback" && v && current && (
        <Panel className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className={cn("font-semibold", current.correct ? "text-emerald-500" : "text-red-500")}>
              {current.correct ? "Correct" : `Incorrect · answer ${String.fromCharCode(65 + v.answer)}`}
            </span>
            <span className="text-sm text-muted-foreground font-mono">{fmt(current.seconds)}</span>
          </div>

          {/* The question and choices, with your pick and the right answer marked. */}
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
                    {right && !mine && <span className="text-xs font-medium text-emerald-600 shrink-0">Answer</span>}
                  </div>
                );
              })}
            </div>
            <p className="text-sm text-muted-foreground">{v.explanation}</p>
          </div>

          <div className="space-y-3 border-t border-border pt-4">
            <div>
              <p className="text-sm flex flex-wrap items-center gap-2">
                <span className="font-medium">Read the question right</span> <ScorePill score={current.task} />
                <span className="text-muted-foreground">what you said you were hunting for, before seeing the case</span>
              </p>
              <p className="text-sm mt-1">You wrote: &ldquo;{task}&rdquo;</p>
              {feedback.task && <p className="text-sm text-muted-foreground">{feedback.task}</p>}
            </div>
            <div>
              <p className="text-sm flex flex-wrap items-center gap-2">
                <span className="font-medium">Found the key lines</span> <ScorePill score={current.attention} />
                <span className="text-muted-foreground">the lines you tapped vs the ones the answer needs</span>
              </p>
              <div className="space-y-1 mt-2">
                {v.sentences.map((s, i) => {
                  const needed = v.relevant.includes(i);
                  const chose = picked.includes(i);
                  return (
                    <p
                      key={i}
                      className={cn(
                        "px-3 py-1 rounded-lg text-sm leading-6",
                        needed && chose && "bg-emerald-500/15",
                        needed && !chose && "bg-yellow-500/15",
                        !needed && chose && "bg-red-500/10 line-through decoration-red-400/50",
                        !needed && !chose && "text-muted-foreground"
                      )}
                    >
                      {s}
                    </p>
                  );
                })}
                <p className="text-xs text-muted-foreground pt-1">Green = found · Yellow = missed · Struck = noise you picked</p>
              </div>
            </div>
            <div>
              <p className="text-sm flex flex-wrap items-center gap-2">
                <span className="font-medium">One-line summary</span> <ScorePill score={current.compression} />
                <span className="text-muted-foreground">kept what decides the answer, dropped the noise</span>
              </p>
              <p className="text-sm mt-1">You wrote: &ldquo;{oneLiner}&rdquo;</p>
              <p className="text-sm"><span className="font-medium">Model:</span> {v.oneLiner}</p>
              {feedback.compress && <p className="text-sm text-muted-foreground">{feedback.compress}</p>}
            </div>
          </div>
          {!current.correct && (
            <ChoiceRow
              label="Why did you miss it?"
              value={selfTag ? ["K", "C", "M", "R"].indexOf(selfTag) : null}
              onChange={(i) => setSelfTag((["K", "C", "M", "R"] as ErrorTag[])[i])}
              options={(["K", "C", "M", "R"] as ErrorTag[]).map((t, i) => ({ value: i, label: ERROR_TAGS[t] }))}
            />
          )}
          <ErrorBox message={error} />
          <PrimaryButton loading={loading} disabled={!current.correct && !selfTag} onClick={advance}>
            {index + 1 < blockSize ? "Next question" : "Finish block"}
          </PrimaryButton>
        </Panel>
      )}

      {phase === "summary" && <BlockSummary results={results} />}
    </div>
  );
}

function BlockSummary({ results }: { results: VignetteResult[] }) {
  const n = results.length;
  const acc = Math.round((results.filter((r) => r.correct).length / n) * 100);
  const avgTime = Math.round(results.reduce((s, r) => s + r.seconds, 0) / n);
  const half = Math.ceil(n / 2);
  const firstHalf = results.slice(0, half);
  const secondHalf = results.slice(half);
  const avg = (xs: VignetteResult[]) => (xs.length ? xs.reduce((s, r) => s + r.seconds, 0) / xs.length : 0);
  const fade = secondHalf.length ? Math.round(avg(secondHalf) - avg(firstHalf)) : 0;
  const data = results.map((r) => ({ q: r.index + 1, seconds: r.seconds, filter: r.attention }));

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        This block moved your{" "}
        <Link href="/train/levels" className="text-primary hover:underline">
          Level Up · Step 1 vignettes
        </Link>{" "}
        scores: question first, clue-finding, one-line summary and pace (right in 90 seconds or less).
      </p>
      <div className="grid grid-cols-3 gap-3">
        <Panel className="p-4"><p className="text-xs text-muted-foreground">Accuracy</p><p className="text-2xl font-bold">{acc}%</p></Panel>
        <Panel className="p-4"><p className="text-xs text-muted-foreground">Avg time</p><p className="text-2xl font-bold">{fmt(avgTime)}</p></Panel>
        <Panel className="p-4">
          <p className="text-xs text-muted-foreground">Endurance</p>
          <p className={cn("text-2xl font-bold", fade > 10 ? "text-red-400" : "text-emerald-400")}>
            {fade > 0 ? `+${fade}s` : `${fade}s`}
          </p>
          <p className="text-xs text-muted-foreground">2nd half vs 1st half</p>
        </Panel>
      </div>
      {n > 2 && (
        <Panel>
          <p className="text-sm font-medium mb-3">Time per question (watch for the late-block fade)</p>
          <ResponsiveContainer width="100%" height={180}>
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="q" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Line type="monotone" dataKey="seconds" stroke="#fb7185" strokeWidth={2} dot />
            </LineChart>
          </ResponsiveContainer>
        </Panel>
      )}
      <div className="flex gap-3">
        <Link href="/train/power" className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-medium">View power level</Link>
        <Link href="/train" className="px-5 py-2.5 rounded-xl border border-border text-sm">Back to training</Link>
      </div>
    </div>
  );
}
