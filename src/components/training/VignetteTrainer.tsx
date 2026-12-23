"use client";

import { useEffect, useRef, useState } from "react";
import { Stethoscope, BookOpen } from "lucide-react";
import type { MeaningGrade, Vignette } from "@/lib/training/ai";
import {
  caseLevel,
  clampLevel,
  lineScore,
  newerSpot,
  nextStep,
  NO_TIME,
  paceSeconds,
  readSpot,
  STAGES,
  STEP1_SECONDS,
  type FindingResult,
  type Stage,
  type StepTimes,
  type VignetteResult,
  type VignetteSpot,
} from "@/lib/training/guided";
import { LEVEL_LABEL } from "@/lib/training/step1";
import { ERROR_TAGS, wordCount, type ErrorTag } from "@/lib/training/skills";
import { cn } from "@/lib/utils";
import { api, ChoiceRow, ErrorBox, fmt, GhostButton, PageHeader, Panel, PrimaryButton, TextArea, useTrainingProfile } from "./shared";
import { BlockSummary, Review } from "./vignette/Review";
import { AnswerStep, CaseLines, draftDone, MeaningFeedback, MeaningFields, Walkthrough, type MeaningDraft } from "./vignette/steps";

type Phase =
  | "setup"
  | "primer"
  | "leadin"
  | "walkthrough" // stage 1, or after "Haven't learned this yet"
  | "stem" // tap the lines that matter
  | "meaning" // say what they mean
  | "checked" // stage 2: the meanings, before you answer
  | "summarise" // stage 3: one sentence
  | "answer"
  | "exam" // stage 4: everything on one page
  | "feedback"
  | "summary";

const SPOT_KEY = "readforge:vignette-spot";
/** Level from before guided stages. */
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

function localSpot(): VignetteSpot | null {
  try {
    return readSpot(JSON.parse(localStorage.getItem(SPOT_KEY) ?? "null"));
  } catch {
    return null;
  }
}

/** Adds time to whichever step is active; null pauses it. */
function useStepClock(active: keyof StepTimes | null) {
  const [times, setTimes] = useState<StepTimes>(NO_TIME);
  useEffect(() => {
    if (!active) return;
    let last = Date.now();
    const tick = () => {
      const now = Date.now();
      const add = (now - last) / 1000;
      last = now;
      setTimes((t) => ({ ...t, [active]: t[active] + add }));
    };
    const id = setInterval(tick, 250);
    return () => {
      clearInterval(id);
      tick();
    };
  }, [active]);
  return { times, reset: () => setTimes(NO_TIME) };
}

/** Grades for the two things you write on your own: what the question wants, and the case in one line. */
interface OwnWords {
  score: number;
  taskScore: number;
  feedback: string;
  taskFeedback?: string;
  compressFeedback?: string;
}

const TAGS: ErrorTag[] = ["K", "C", "M", "R"];
/** At most this many tapped lines to explain on your own, so tapping everything doesn't mean endless typing. */
const MAX_EXPLAIN = 4;

export function VignetteTrainer() {
  const profile = useTrainingProfile();
  const [phase, setPhase] = useState<Phase>("setup");
  const [device, setDevice] = useState<VignetteSpot | null>(null);
  const [oldLevel, setOldLevel] = useState<number | null>(null);
  const [chosenLevel, setChosenLevel] = useState<number | null>(null);
  const [chosenStage, setChosenStage] = useState<Stage | null>(null);
  const [live, setLive] = useState<{ stage: Stage; level: number } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const autoStarted = useRef(false);
  const [chosenSize, setBlockSize] = useState<number | null>(null);
  const [topic, setTopic] = useState("");
  const [showPrimer, setShowPrimer] = useState(false);
  const [index, setIndex] = useState(0);
  const [v, setV] = useState<Vignette | null>(null);
  const prefetched = useRef<{ level: number; v: Promise<Vignette> } | null>(null);
  const [task, setTask] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const [drafts, setDrafts] = useState<Record<number, MeaningDraft>>({});
  const [grades, setGrades] = useState<MeaningGrade[]>([]);
  const [oneLiner, setOneLiner] = useState("");
  const [choice, setChoice] = useState<number | null>(null);
  const [locked, setLocked] = useState(false);
  const [confidence, setConfidence] = useState<number | null>(null);
  const [skipped, setSkipped] = useState(false);
  const [openedFirst, setOpenedFirst] = useState<"question" | "case" | null>(null);
  const [bothOpen, setBothOpen] = useState(false);
  const [selfTag, setSelfTag] = useState<ErrorTag | null>(null);
  const [current, setCurrent] = useState<VignetteResult | null>(null);
  const [feedback, setFeedback] = useState<{ task: string; compress: string }>({ task: "", compress: "" });
  const [results, setResults] = useState<VignetteResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const active: keyof StepTimes | null =
    locked || loading
      ? null
      : phase === "leadin"
        ? task ? "writing" : "question"
        : phase === "stem"
          ? "case"
          : phase === "meaning" || phase === "summarise"
            ? "writing"
            : phase === "answer"
              ? "answer"
              : phase === "exam" && openedFirst
                ? bothOpen === (openedFirst === "question") ? "case" : "question"
                : null;
  const clock = useStepClock(active);

  // Where you left off, on this device or another. You never have to pick.
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    setDevice(localSpot());
    const n = Number(localStorage.getItem(LEVEL_KEY));
    if (n >= 1 && n <= 5) setOldLevel(n);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);
  const saved = newerSpot(device, profile?.vignetteSpot ?? null);
  const start = {
    stage: chosenStage ?? saved?.stage ?? (1 as Stage),
    level: chosenLevel ?? saved?.level ?? oldLevel ?? profile?.vignetteLevel ?? 1,
  };
  const { stage, level } = live ?? start;
  const blockSize = chosenSize ?? (start.stage <= 2 ? 3 : 5);

  function fetchVignette(lvl: number) {
    const recent = readRecent();
    return api<Vignette>("/api/training/ai", {
      action: "vignette",
      level: lvl,
      topic: topic || undefined,
      avoidTopics: recent.map((r) => r.topic),
      avoidSystems: recent.slice(-3).flatMap((r) => (r.system ? [r.system] : [])),
    });
  }

  // From the dashboard plan (/train/vignette?start=1): start the block straight away.
  useEffect(() => {
    if (autoStarted.current || profile === null) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("start") !== "1") return;
    autoStarted.current = true;
    params.delete("start");
    window.history.replaceState(null, "", `${window.location.pathname}${params.size ? `?${params}` : ""}`);
    void begin(0, start.stage, start.level);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  async function begin(i: number, st: Stage, lvl: number) {
    setLoading(true);
    setError(null);
    if (i === 0) {
      setResults([]);
      setNote(null);
      setBlockSize(blockSize); // moving up a stage mid-block shouldn't change its length
    }
    const wanted = caseLevel(st, lvl);
    try {
      // Use the pre-fetched vignette only if it was made at this level.
      const pre = prefetched.current?.level === wanted ? prefetched.current.v : null;
      prefetched.current = null;
      const vig = await (pre ?? fetchVignette(wanted));
      remember(vig); // before the next one is fetched, so it steers clear of this one
      setLive({ stage: st, level: lvl });
      setV(vig);
      setIndex(i);
      setTask("");
      setPicked([]);
      setDrafts({});
      setGrades([]);
      setOneLiner("");
      setChoice(null);
      setLocked(false);
      setConfidence(null);
      setSkipped(false);
      setOpenedFirst(null);
      setBothOpen(false);
      setSelfTag(null);
      setCurrent(null);
      setFeedback({ task: "", compress: "" });
      clock.reset();
      setPhase(showPrimer && st >= 3 ? "primer" : st === 4 ? "exam" : "leadin");
      // Pre-fetch the next one while this is being worked on.
      if (i + 1 < blockSize) {
        const next = { level: wanted, v: fetchVignette(wanted) };
        prefetched.current = next;
        next.v.catch(() => {
          if (prefetched.current === next) prefetched.current = null;
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't make a vignette");
    } finally {
      setLoading(false);
    }
  }

  const typedAnswers = (lines: number[]) =>
    lines.flatMap((i) => (drafts[i] && !drafts[i].unknown && drafts[i].text.trim() ? [{ sentence: i, text: drafts[i].text }] : []));

  /** Which lines you explain: the key ones together, or the ones you tapped on your own. */
  const explainLines = v ? (stage === 2 ? v.relevant : picked.slice(0, MAX_EXPLAIN)) : [];

  function finding(i: number, gs: MeaningGrade[]): FindingResult {
    const f = v!.findings[i];
    const d = drafts[f.sentence];
    const g = gs.find((x) => x.sentence === f.sentence);
    return {
      finding: f.finding,
      spotted: stage === 2 || stage === 3 ? picked.includes(f.sentence) : null,
      meaning: d?.unknown ? "unknown" : g ? (g.score >= 60 ? "knew" : g.score >= 40 ? "partly" : "unknown") : null,
      hint: !!d?.hint,
    };
  }

  async function checkMeanings() {
    if (!v) return;
    setLoading(true);
    setError(null);
    try {
      const answers = typedAnswers(explainLines);
      if (answers.length) {
        const { grades: gs } = await api<{ grades: MeaningGrade[] }>("/api/training/ai", { action: "gradeMeanings", vignette: v, answers });
        setGrades(gs);
      }
      setPhase("checked");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't check that");
    } finally {
      setLoading(false);
    }
  }

  async function submit(sure: number) {
    if (!v || choice === null || loading) return;
    setConfidence(sure);
    setLoading(true);
    setError(null);
    try {
      let gs = grades;
      let own: OwnWords | null = null;
      if (stage === 3) {
        const answers = typedAnswers(explainLines);
        const [m, c] = await Promise.all([
          answers.length
            ? api<{ grades: MeaningGrade[] }>("/api/training/ai", { action: "gradeMeanings", vignette: v, answers })
            : Promise.resolve({ grades: [] }),
          api<OwnWords>("/api/training/ai", { action: "gradeCompression", vignette: v, oneLiner, task }),
        ]);
        gs = m.grades;
        own = c;
        setGrades(gs);
        setFeedback({ task: c.taskFeedback ?? "", compress: c.compressFeedback ?? c.feedback });
      }
      const findings = v.findings.map((_, i) => finding(i, gs));
      const correct = choice === v.answer;
      setCurrent(result({ correct, confidence: sure, findings, task: own?.taskScore ?? null, compression: own?.score ?? null }));
      // A first guess at why, from what you did; you can change it.
      if (!correct && stage > 1) {
        if (findings.some((f) => f.meaning === "unknown")) setSelfTag("K");
        else if (findings.some((f) => f.spotted === false)) setSelfTag("R");
      }
      setPhase("feedback");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Grading failed");
    } finally {
      setLoading(false);
    }
  }

  function result(x: Partial<VignetteResult>): VignetteResult {
    return {
      index,
      topic: v!.topic,
      stage,
      level,
      correct: false,
      seconds: paceSeconds(clock.times),
      times: clock.times,
      words: wordCount(v!.sentences.join(" ") + " " + v!.leadIn),
      percentRight: v!.percentRight,
      attention: stage === 2 || stage === 3 ? lineScore(picked, v!.relevant) : null,
      compression: null,
      task: null,
      confidence: null,
      tags: [],
      findings: [],
      openedFirst,
      skipped: false,
      ...x,
    };
  }

  /** Not taught yet: keep the topic for later, show how it works, score nothing. */
  function notLearned() {
    if (!v) return;
    setSkipped(true);
    setError(null);
    setCurrent(result({ skipped: true, attention: null }));
    setPhase("walkthrough");
    api("/api/levels", {
      action: "to-learn",
      skill: "vignette_clues",
      question: v.leadIn,
      passage: v.sentences.join(" "),
      answer: v.choices[v.answer],
    }).catch(() => setError("This question is skipped, but the topic couldn't be saved to your to-learn list."));
  }

  async function advance() {
    if (!current || loading) return;
    const done: VignetteResult = { ...current, tags: !current.correct && !current.skipped && selfTag ? [selfTag] : [] };
    // Replace, so trying again after a failed load or save doesn't count it twice.
    const all = [...results.filter((r) => r.index !== done.index), done];
    setResults(all);
    const next = nextStep(stage, level, all);
    setNote(next.note);
    const spot: VignetteSpot = { stage: next.stage, level: next.level, at: new Date().toISOString() };
    localStorage.setItem(SPOT_KEY, JSON.stringify(spot));
    setDevice(spot);
    if (index + 1 < blockSize) {
      void begin(index + 1, next.stage, next.level);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await api("/api/training/save", {
        mode: "vignette",
        domain: "medical",
        title: `Vignette block · ${STAGES[all[0].stage].name}`,
        data: { spot, results: all },
        // Help came before the answer in the first two stages, so they aren't scores.
        attempts: all
          .filter((r) => r.stage >= 3 && !r.skipped)
          .flatMap((r) => [
            { skill: "vignette_accuracy", score: r.correct ? 100 : 0, seconds: r.seconds, words: r.words, confidence: r.confidence, error_tags: r.tags },
            ...(r.attention !== null ? [{ skill: "selective_attention", score: r.attention }] : []),
            ...(r.compression !== null ? [{ skill: "compression", score: r.compression }] : []),
            ...(r.task !== null ? [{ skill: "question_interpretation", score: r.task }] : []),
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
  const setDraft = (line: number, d: MeaningDraft) => setDrafts((all) => ({ ...all, [line]: d }));
  function open(part: "question" | "case") {
    if (!openedFirst) setOpenedFirst(part);
    else if (part !== openedFirst) setBothOpen(true);
  }
  const isOpen = (part: "question" | "case") => bothOpen || openedFirst === part;

  const working = phase !== "setup" && phase !== "summary";
  const canSkip = !skipped && !locked && ["leadin", "stem", "meaning", "summarise", "answer", "exam"].includes(phase) && !(phase === "exam" && !bothOpen);
  const answerStep = v && (
    <AnswerStep
      v={v}
      choice={choice}
      locked={locked}
      loading={loading}
      failed={!!error}
      confidence={confidence}
      onChoose={setChoice}
      onLock={() => setLocked(true)}
      onConfidence={submit}
    />
  );
  const pace = paceSeconds(clock.times);

  return (
    <div className="p-4 sm:p-8 max-w-3xl mx-auto">
      <PageHeader
        title="Vignette Speed"
        subtitle="Learn to read a case with help first. The help comes off as you improve, then the clock comes on."
        icon={<Stethoscope className="w-6 h-6 text-rose-400" />}
      />

      {phase === "setup" && (
        <Panel className="space-y-5">
          <ol className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            {([1, 2, 3, 4] as Stage[]).map((n) => (
              <li
                key={n}
                aria-current={n === start.stage ? "step" : undefined}
                className={cn("rounded-xl border px-3 py-2", n === start.stage ? "border-primary bg-primary/10" : "border-border")}
              >
                <p className="text-sm font-medium">{n}. {STAGES[n].name}</p>
                {n === start.stage && profile && <p className="text-xs text-muted-foreground">You&apos;re here</p>}
              </li>
            ))}
          </ol>
          <div>
            <p className="reading-sm">{STAGES[start.stage].blurb}</p>
            <p className="text-sm text-muted-foreground mt-1">
              Two strong answers in a row move you on. Two misses in three bring some help back.
              {start.stage === 4 && start.level < 5 && " In Exam, the cases get harder too, up to the real Step 1 mix."}
              {start.stage < 3 && " Nothing here counts toward your scores yet."}
            </p>
            <p className="text-sm mt-3">
              <span className="font-medium">Difficulty {caseLevel(start.stage, start.level)} of 5:</span> {LEVEL_LABEL[caseLevel(start.stage, start.level) - 1]}
            </p>
          </div>
          <ErrorBox message={error} />
          <PrimaryButton loading={loading} disabled={profile === null} onClick={() => begin(0, start.stage, start.level)}>
            Start {blockSize}-question block
          </PrimaryButton>
          <details className="rounded-xl border border-border px-4 py-3">
            <summary className="cursor-pointer text-sm text-muted-foreground">Options</summary>
            <div className="space-y-5 pt-4">
              <ChoiceRow
                label="Block length"
                value={blockSize}
                onChange={setBlockSize}
                options={[3, 5, 10, 20].map((n) => ({ value: n, label: `${n} questions` }))}
              />
              <div>
                <label htmlFor="vignette-topic" className="block text-sm font-medium mb-2">Topic (optional)</label>
                <input
                  id="vignette-topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="e.g. alcohol use disorder, renal, cardio"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
                />
              </div>
              <ChoiceRow
                label="Start at a different step (it still adjusts as you go)"
                value={start.stage}
                onChange={(n) => setChosenStage(n as Stage)}
                options={([1, 2, 3, 4] as Stage[]).map((n) => ({ value: n, label: STAGES[n].name }))}
              />
              {start.stage >= 3 && (
                <>
                  <ChoiceRow
                    label="Show the needed knowledge first?"
                    value={showPrimer ? 1 : 0}
                    onChange={(x) => setShowPrimer(x === 1)}
                    options={[
                      { value: 0, label: "No" },
                      { value: 1, label: "Yes, practice reading only" },
                    ]}
                  />
                  <ChoiceRow
                    label="Difficulty (it still adjusts in Exam)"
                    value={start.level}
                    onChange={(n) => setChosenLevel(clampLevel(n))}
                    options={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: `Level ${n}` }))}
                  />
                </>
              )}
            </div>
          </details>
          <WhyThisWay />
        </Panel>
      )}

      {working && v && (
        <div className="flex justify-between text-sm text-muted-foreground mb-3 font-mono">
          <span>
            Question {index + 1}/{blockSize} · {STAGES[stage].name}
            {/* The topic would give the answer away, so it shows only once you've answered. */}
            {phase === "feedback" && ` · ${v.topic}`}
          </span>
          {phase === "exam" && <span className={cn(pace > STEP1_SECONDS && "text-amber-600")}>{fmt(pace)}</span>}
        </div>
      )}
      {note && phase !== "setup" && phase !== "feedback" && <p className="text-sm text-primary mb-3">{note}</p>}

      {phase === "primer" && v && (
        <Panel className="space-y-4">
          <p className="flex items-center gap-2 font-semibold text-sm">
            <BookOpen className="w-4 h-4" /> Knowledge you&apos;ll need
          </p>
          <p className="reading-sm">{v.primer}</p>
          <PrimaryButton onClick={() => setPhase(stage === 4 ? "exam" : "leadin")}>Got it</PrimaryButton>
        </Panel>
      )}

      {phase === "leadin" && v && (
        <Panel className="space-y-4">
          <StepLabel>Read the question first</StepLabel>
          <p className="font-medium text-lg">{v.leadIn}</p>
          {stage === 1 ? (
            <>
              {v.asks && (
                <p className="reading-sm rounded-xl bg-accent px-4 py-3">
                  <span className="font-medium">What it wants:</span> {v.asks}
                </p>
              )}
              <PrimaryButton onClick={() => setPhase("walkthrough")}>Show me the case</PrimaryButton>
            </>
          ) : (
            <>
              <div>
                <label htmlFor="vignette-task" className="block text-sm font-medium mb-1.5">In a few words, what are you hunting for?</label>
                <input
                  id="vignette-task"
                  autoFocus
                  value={task}
                  onChange={(e) => setTask(e.target.value)}
                  placeholder="e.g. the most likely diagnosis"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
                />
              </div>
              <PrimaryButton disabled={task.trim().length < 3} onClick={() => setPhase("stem")}>
                Show the case
              </PrimaryButton>
            </>
          )}
        </Panel>
      )}

      {phase === "walkthrough" && v && (
        <Panel className="space-y-4">
          <StepLabel>{skipped ? "Not scored. Here's how it works" : "What each finding means"}</StepLabel>
          <ErrorBox message={error} />
          {skipped && (
            <p className="text-sm">
              <span className="font-medium">Answer:</span> {v.choices[v.answer]}
            </p>
          )}
          <Walkthrough v={v} doneLabel={skipped ? nextLabel(index, blockSize) : "Now answer it"} onDone={() => (skipped ? void advance() : setPhase("answer"))} />
          {loading && <p className="text-sm text-muted-foreground">Loading…</p>}
        </Panel>
      )}

      {phase === "stem" && v && (
        <Panel className="space-y-4">
          <StepLabel>Tap the lines that help you find: {task}</StepLabel>
          <CaseLines v={v} marked={picked} onToggle={togglePick} />
          <p className="font-medium">{v.leadIn}</p>
          <PrimaryButton disabled={!picked.length} onClick={() => setPhase("meaning")}>
            {picked.length ? `Those are the ones (${picked.length})` : "Tap at least one line"}
          </PrimaryButton>
        </Panel>
      )}

      {phase === "meaning" && v && (
        <Panel className="space-y-5">
          <StepLabel>What do they tell you?</StepLabel>
          {stage === 2 && (
            <p className="text-sm">
              You found {v.relevant.filter((i) => picked.includes(i)).length} of the {v.relevant.length} lines this question needs. Here are all of them.
            </p>
          )}
          {stage === 3 && picked.length > MAX_EXPLAIN && (
            <p className="text-sm text-muted-foreground">Explain the first {MAX_EXPLAIN} you tapped.</p>
          )}
          <p className="font-medium">{v.leadIn}</p>
          <MeaningFields v={v} lines={explainLines} drafts={drafts} onChange={setDraft} hints={stage === 2} />
          <ErrorBox message={error} />
          <PrimaryButton
            loading={loading}
            disabled={!explainLines.every((i) => draftDone(drafts[i]))}
            onClick={() => (stage === 2 ? void checkMeanings() : setPhase("summarise"))}
          >
            {stage === 2 ? "Check my meanings" : "Next"}
          </PrimaryButton>
        </Panel>
      )}

      {phase === "checked" && v && (
        <Panel className="space-y-4">
          <StepLabel>What they mean</StepLabel>
          {v.findings.map((f) => (
            <MeaningFeedback key={f.sentence} v={v} f={f} draft={drafts[f.sentence]} grade={grades.find((g) => g.sentence === f.sentence)} />
          ))}
          <PrimaryButton onClick={() => setPhase("answer")}>Now answer it</PrimaryButton>
        </Panel>
      )}

      {phase === "summarise" && v && (
        <Panel className="space-y-4">
          <StepLabel>Say the case in one sentence</StepLabel>
          <CaseLines v={v} marked={picked} />
          <TextArea
            rows={2}
            aria-label="The case in one sentence"
            className="min-h-16"
            value={oneLiner}
            onChange={(e) => setOneLiner(e.target.value)}
            placeholder="e.g. 60M smoker, painless jaundice, weight loss"
          />
          <PrimaryButton disabled={oneLiner.trim().length < 5} onClick={() => setPhase("answer")}>
            Show the choices
          </PrimaryButton>
        </Panel>
      )}

      {phase === "answer" && v && (
        <Panel className="space-y-4">
          <StepLabel>Answer</StepLabel>
          <CaseLines v={v} marked={stage === 3 ? picked : v.relevant} />
          <p className="font-medium">{v.leadIn}</p>
          <ErrorBox message={error} />
          {answerStep}
        </Panel>
      )}

      {phase === "exam" && v && (
        <Panel className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Same order as the real exam. Both parts start covered so the app can see which one you go to first. The clock starts when you open one.
          </p>
          {isOpen("case") ? (
            <CaseLines v={v} marked={[]} />
          ) : (
            <Cover onOpen={() => open("case")} tall>Open the case</Cover>
          )}
          {isOpen("question") ? (
            <>
              <p className="font-medium">{v.leadIn}</p>
              <ErrorBox message={error} />
              {bothOpen ? (
                answerStep
              ) : (
                <div className="space-y-1.5">
                  {v.choices.map((c, i) => (
                    <p key={i} className="px-3 py-2 rounded-lg border border-border text-sm">
                      {String.fromCharCode(65 + i)}. {c}
                    </p>
                  ))}
                </div>
              )}
            </>
          ) : (
            <Cover onOpen={() => open("question")}>Open the question and choices</Cover>
          )}
        </Panel>
      )}

      {canSkip && (
        <button type="button" onClick={notLearned} disabled={loading} className="mt-3 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
          Haven&apos;t learned this yet: skip scoring and show me
        </button>
      )}

      {phase === "feedback" && v && current && (
        <Panel className="space-y-5">
          <Review
            v={v}
            r={current}
            choice={choice}
            picked={picked}
            task={task}
            oneLiner={oneLiner}
            drafts={drafts}
            grades={grades}
            feedback={feedback}
            onUnknown={(i) =>
              setCurrent({
                ...current,
                findings: current.findings.map((f, j) => (j === i ? { ...f, meaning: f.meaning === "unknown" ? null : "unknown" } : f)),
              })
            }
          />
          {!current.correct && (
            <ChoiceRow
              label="Why did you miss it?"
              value={selfTag ? TAGS.indexOf(selfTag) : null}
              onChange={(i) => setSelfTag(TAGS[i])}
              options={TAGS.map((t, i) => ({ value: i, label: ERROR_TAGS[t] }))}
            />
          )}
          <ErrorBox message={error} />
          <PrimaryButton loading={loading} disabled={!current.correct && !selfTag} onClick={advance}>
            {nextLabel(index, blockSize)}
          </PrimaryButton>
        </Panel>
      )}

      {phase === "summary" && <BlockSummary results={results} />}
    </div>
  );
}

const nextLabel = (index: number, size: number) => (index + 1 < size ? "Next question" : "Finish block");

function StepLabel({ children }: { children: React.ReactNode }) {
  return <p className="text-sm font-medium text-rose-600 dark:text-rose-400">{children}</p>;
}

function Cover({ children, onOpen, tall }: { children: React.ReactNode; onOpen: () => void; tall?: boolean }) {
  return (
    <GhostButton type="button" onClick={onOpen} className={cn("w-full border-dashed bg-accent/50", tall ? "h-48" : "h-24")}>
      {children}
    </GhostButton>
  );
}

function WhyThisWay() {
  const link = (href: string, text: string) => (
    <a href={href} target="_blank" rel="noreferrer" className="text-primary hover:underline">{text}</a>
  );
  return (
    <details className="rounded-xl border border-border px-4 py-3">
      <summary className="cursor-pointer text-sm text-muted-foreground">Why it works this way</summary>
      <ul className="list-disc pl-5 pt-3 space-y-2 text-sm">
        <li>
          Worked examples whose steps drop away led to fewer errors and better results on similar problems than switching between full examples and
          problems. Very different problems showed no clear gain. {link("https://escholarship.org/content/qt81b9j9hs/qt81b9j9hs.pdf", "Renkl, Atkinson & Maier, 2000")}
        </li>
        <li>
          Medical students who explained cases themselves, then studied prompted examples from residents, diagnosed new cases better a week later.{" "}
          {link("https://doi.org/10.1111/medu.12623", "Chamberland et al., 2015")}
        </li>
        <li>
          Extra prompts can overload beginners, so the first step asks you nothing until the answer.{" "}
          {link("https://doi.org/10.1007/s10459-018-09870-5", "Klein et al., 2019")}
        </li>
        <li>
          Difficulty 5 copies Step 1&apos;s published make-up: the{" "}
          {link("https://www.usmle.org/exam-resources/step-1-materials/step-1-content-outline-and-specifications", "official topic shares")}, and how many
          examinees are projected to get each question right on{" "}
          {link("https://www.nbme.org/sites/default/files/2022-04/CBSE_Item_Analysis_Report_2022.pdf", "NBME's 195-question basic science exam")} (72% on
          average, from 37% to 95%). The AI writes to those targets, but nobody has measured how hard its questions turn out. For a true check, use the{" "}
          {link("https://www.usmle.org/exam-resources/step-1-materials/step-1-sample-test-questions", "free official samples")}.
        </li>
        <li>Reading the question first is common exam advice. We didn&apos;t find a controlled study of it, so treat it as a habit to test for yourself.</li>
      </ul>
    </details>
  );
}
