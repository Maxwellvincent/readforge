"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Radar, Newspaper, Sparkles, CheckCircle2, XCircle, MinusCircle, AlertTriangle } from "lucide-react";
import { DIAGNOSTIC_PASSAGES, type DiagnosticPassage } from "@/lib/training/passages";
import type { RecallGrade } from "@/lib/training/ai";
import { wordCount, wpm, confidenceToPercent } from "@/lib/training/skills";
import { cn } from "@/lib/utils";
import {
  api,
  ChoiceRow,
  ErrorBox,
  ErrorTagList,
  fmt,
  PageHeader,
  Panel,
  PrimaryButton,
  REREAD_OPTIONS,
  ScaleRow,
  TextArea,
  useStopwatch,
} from "./shared";

type Phase = "pick" | "read" | "report" | "free" | "cued" | "recognition" | "grading" | "results";

export function ScouterDiagnostic() {
  const [passage, setPassage] = useState<DiagnosticPassage | null>(null);
  const [phase, setPhase] = useState<Phase>("pick");
  const [readSeconds, setReadSeconds] = useState(0);
  const [rereads, setRereads] = useState<number | null>(null);
  const [difficulty, setDifficulty] = useState<number | null>(null);
  const [freeAnswer, setFreeAnswer] = useState("");
  const [cuedAnswers, setCuedAnswers] = useState<Record<string, string>>({});
  const [cuedConfidence, setCuedConfidence] = useState<number | null>(null);
  const [mcq, setMcq] = useState<Record<number, number>>({});
  const [mcqConfidence, setMcqConfidence] = useState<number | null>(null);
  const [freeGrade, setFreeGrade] = useState<RecallGrade | null>(null);
  const [cuedGrade, setCuedGrade] = useState<RecallGrade | null>(null);
  const [error, setError] = useState<string | null>(null);
  const freeGradePromise = useRef<Promise<RecallGrade> | null>(null);
  const reading = useStopwatch(phase === "read");
  const [fetching, setFetching] = useState(false);

  async function startFresh(body: { mode?: "fresh" | "interests"; item?: unknown }) {
    setFetching(true);
    setError(null);
    try {
      const seen: string[] = JSON.parse(localStorage.getItem("scouter-seen") ?? "[]");
      const p = await api<DiagnosticPassage>("/api/training/passage", { ...body, exclude: seen });
      localStorage.setItem("scouter-seen", JSON.stringify([...seen, p.id].slice(-300)));
      start(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't get a fresh passage");
    } finally {
      setFetching(false);
    }
  }

  // "Train on this" from the interest feed hands over one item.
  useEffect(() => {
    const raw = sessionStorage.getItem("scouter-item");
    if (!raw) return;
    sessionStorage.removeItem("scouter-item");
    // Reads a one-shot hand-off from sessionStorage (external), then loads it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    startFresh({ item: JSON.parse(raw) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function start(p: DiagnosticPassage) {
    setPassage(p);
    setPhase("read");
    reading.reset();
  }

  function submitFree() {
    if (!passage) return;
    // Grade in the background. Nothing is shown until the end so later
    // stages aren't contaminated by feedback.
    freeGradePromise.current = api<RecallGrade>("/api/training/ai", {
      action: "gradeRecall",
      kind: "free",
      sourceText: passage.text,
      ideaUnits: passage.ideaUnits,
      chains: passage.chains,
      answer: freeAnswer,
    });
    freeGradePromise.current.catch(() => {});
    setPhase("cued");
  }

  const recognitionScore = useMemo(() => {
    if (!passage) return 0;
    const right = passage.recognition.filter((q, i) => mcq[i] === q.answer).length;
    return Math.round((right / passage.recognition.length) * 100);
  }, [mcq, passage]);

  async function finish() {
    if (!passage) return;
    setPhase("grading");
    setError(null);
    try {
      const cuedText = passage.cued
        .map((q) => `Q: ${q.question}\nA: ${cuedAnswers[q.unitId]?.trim() || "(no answer)"}`)
        .join("\n\n");
      const [free, cued] = await Promise.all([
        freeGradePromise.current!,
        api<RecallGrade>("/api/training/ai", {
          action: "gradeRecall",
          kind: "cued",
          sourceText: passage.text,
          ideaUnits: passage.ideaUnits,
          chains: passage.chains,
          answer: cuedText,
        }),
      ]);
      setFreeGrade(free);
      setCuedGrade(cued);

      const words = wordCount(passage.text);
      await api("/api/training/save", {
        mode: "diagnostic",
        domain: passage.domain ?? "nonmedical",
        title: `Scouter: ${passage.title}`,
        data: { passageId: passage.id, source: passage.source ?? null, passageText: passage.text, freeAnswer, cuedAnswers, mcq, difficulty, free, cued },
        attempts: [
          { skill: "free_recall", score: free.score, rereads, seconds: readSeconds, words, error_tags: free.errorTags },
          { skill: "main_idea", score: free.mainIdea },
          { skill: "causal_sequencing", score: Math.round((free.causalSequencing + cued.causalSequencing) / 2), error_tags: cued.errorTags },
          { skill: "synthesis", score: free.synthesis },
          { skill: "cued_recall", score: cued.score, hints_used: 1, confidence: cuedConfidence, error_tags: cued.errorTags },
          { skill: "recognition", score: recognitionScore, hints_used: 2, confidence: mcqConfidence },
        ],
        recallItems: [
          {
            title: passage.title,
            prompt: `Explain the passage "${passage.title}" from memory: the main point and every cause → effect chain.`,
            source_text: passage.text,
            idea_units: passage.ideaUnits,
            due_in_hours: 24,
          },
        ],
      });
      setPhase("results");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Grading failed");
      setPhase("recognition");
    }
  }

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <PageHeader
        title="Scouter Diagnostic"
        subtitle="Read once. Then recall it three ways: no hints, with hint questions, then multiple choice. The gaps show where the leak is."
        icon={<Radar className="w-6 h-6 text-emerald-400" />}
      />

      {phase === "pick" && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            These are non-medical on purpose, so the score measures reading, not what you already know. No notes. Read at your natural pace.
          </p>
          <button
            onClick={() => startFresh({ mode: "fresh" })}
            disabled={fetching}
            className="w-full text-left bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-5 hover:border-emerald-500/60 transition-colors disabled:opacity-60"
          >
            <p className="font-semibold flex items-center gap-2">
              <Newspaper className="w-4 h-4 text-emerald-400" />
              Fresh article passage
            </p>
            <p className="text-sm text-muted-foreground">
              A new ~220-word excerpt every time from your Library feeds (The Atlantic, Aeon, Nautilus, Scientific American…). Never the same passage twice.
            </p>
          </button>
          <button
            onClick={() => startFresh({ mode: "interests" })}
            disabled={fetching}
            className="w-full text-left bg-sky-500/10 border border-sky-500/30 rounded-2xl p-5 hover:border-sky-500/60 transition-colors disabled:opacity-60"
          >
            <p className="font-semibold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-sky-400" /> From my interests
            </p>
            <p className="text-sm text-muted-foreground">
              A recent research abstract or article on your topics. Counted as medical, so it doesn&apos;t mix with the control score.
            </p>
          </button>
          <Link href="/train/interests" className="inline-block text-sm text-sky-400 hover:underline">
            Edit interests and see what&apos;s new →
          </Link>
          {fetching && <p className="text-sm text-muted-foreground">Building your passage and questions (10–30 seconds)…</p>}
          <ErrorBox message={error} />
          <p className="text-xs uppercase tracking-wider text-muted-foreground pt-2">Built-in passages</p>
          {DIAGNOSTIC_PASSAGES.map((p) => (
            <button
              key={p.id}
              onClick={() => start(p)}
              className="w-full text-left bg-card border border-border rounded-2xl p-5 hover:border-emerald-500/40 transition-colors"
            >
              <p className="font-semibold">{p.title}</p>
              <p className="text-sm text-muted-foreground">{wordCount(p.text)} words · {p.ideaUnits.length} idea units</p>
            </button>
          ))}
        </div>
      )}

      {phase === "read" && passage && (
        <Panel>
          <div className="flex items-center justify-between mb-4">
            <p className="text-sm text-muted-foreground">Read once at your natural pace.</p>
            <span className="font-mono text-sm">{fmt(reading.seconds)}</span>
          </div>
          <p className="leading-8 text-[17px]">{passage.text}</p>
          <PrimaryButton
            className="mt-6"
            onClick={() => {
              setReadSeconds(reading.seconds);
              setPhase("report");
            }}
          >
            Done reading (hide passage)
          </PrimaryButton>
        </Panel>
      )}

      {phase === "report" && (
        <Panel className="space-y-6">
          <ChoiceRow label="How many times did you reread sentences?" options={REREAD_OPTIONS} value={rereads} onChange={setRereads} />
          <ScaleRow label="How hard did it feel?" value={difficulty} onChange={setDifficulty} low="Easy" high="Hard" />
          <PrimaryButton disabled={rereads === null || difficulty === null} onClick={() => setPhase("free")}>
            Next: free recall
          </PrimaryButton>
        </Panel>
      )}

      {phase === "free" && (
        <Panel className="space-y-4">
          <div>
            <p className="font-semibold">Stage 1 · Free recall</p>
            <p className="text-sm text-muted-foreground">
              What was the passage about? Explain everything you remember, including how the ideas connect. Grammar doesn&apos;t matter.
            </p>
          </div>
          <TextArea autoFocus rows={8} value={freeAnswer} onChange={(e) => setFreeAnswer(e.target.value)} />
          <PrimaryButton disabled={freeAnswer.trim().length < 5} onClick={submitFree}>
            Next: hint questions
          </PrimaryButton>
        </Panel>
      )}

      {phase === "cued" && passage && (
        <Panel className="space-y-5">
          <div>
            <p className="font-semibold">Stage 2 · Cued recall</p>
            <p className="text-sm text-muted-foreground">Answer from memory. Leave blank if it&apos;s gone; that&apos;s useful data too.</p>
          </div>
          {passage.cued.map((q, i) => (
            <div key={q.unitId}>
              <p className="text-sm font-medium mb-1.5">
                {i + 1}. {q.question}
              </p>
              <TextArea
                rows={2}
                className="min-h-16"
                value={cuedAnswers[q.unitId] ?? ""}
                onChange={(e) => setCuedAnswers((s) => ({ ...s, [q.unitId]: e.target.value }))}
              />
            </div>
          ))}
          <ScaleRow label="How confident are you in these answers?" value={cuedConfidence} onChange={setCuedConfidence} low="Low" high="High" />
          <PrimaryButton disabled={cuedConfidence === null} onClick={() => setPhase("recognition")}>
            Next: multiple choice
          </PrimaryButton>
        </Panel>
      )}

      {(phase === "recognition" || phase === "grading") && passage && (
        <Panel className="space-y-5">
          <div>
            <p className="font-semibold">Stage 3 · Recognition</p>
            <p className="text-sm text-muted-foreground">Pick the best answer.</p>
          </div>
          {passage.recognition.map((q, qi) => (
            <div key={qi}>
              <p className="text-sm font-medium mb-2">
                {qi + 1}. {q.question}
              </p>
              <div className="space-y-1.5">
                {q.choices.map((c, ci) => (
                  <button
                    key={ci}
                    onClick={() => setMcq((s) => ({ ...s, [qi]: ci }))}
                    className={cn(
                      "w-full text-left px-3 py-2 rounded-lg border text-sm transition-colors",
                      mcq[qi] === ci ? "border-primary bg-primary/10" : "border-border hover:bg-accent"
                    )}
                  >
                    {String.fromCharCode(65 + ci)}. {c}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <ScaleRow label="How confident are you?" value={mcqConfidence} onChange={setMcqConfidence} low="Low" high="High" />
          <ErrorBox message={error} />
          <PrimaryButton
            loading={phase === "grading"}
            disabled={mcqConfidence === null || Object.keys(mcq).length < passage.recognition.length}
            onClick={finish}
          >
            {phase === "grading" ? "Scouting…" : "See my results"}
          </PrimaryButton>
        </Panel>
      )}

      {phase === "results" && passage && freeGrade && cuedGrade && (
        <Results
          passage={passage}
          readSeconds={readSeconds}
          rereads={rereads ?? 0}
          difficulty={difficulty ?? 3}
          free={freeGrade}
          cued={cuedGrade}
          recognition={recognitionScore}
          cuedConfidence={cuedConfidence ?? 3}
          mcqConfidence={mcqConfidence ?? 3}
        />
      )}
    </div>
  );
}

function Results(props: {
  passage: DiagnosticPassage;
  readSeconds: number;
  rereads: number;
  difficulty: number;
  free: RecallGrade;
  cued: RecallGrade;
  recognition: number;
  cuedConfidence: number;
  mcqConfidence: number;
}) {
  const { passage, free, cued, recognition } = props;
  const speed = wpm(wordCount(passage.text), props.readSeconds);
  const perceived = confidenceToPercent(6 - props.difficulty); // easy felt = high expected

  const diagnosis = (() => {
    if (free.score >= 70) return "Strong independent recall. Next: push synthesis and speed.";
    if (cued.score - free.score >= 25)
      return "Retrieval leak: the info is stored, but you need cues to pull it out. Train free recall and self-explaining.";
    if (recognition - cued.score >= 25)
      return "Organisation leak: you recognise the right answer but can't build it yourself. Train causal chains and summaries.";
    if (recognition < 60)
      return "Comprehension/encoding leak: the meaning didn't fully form while reading. Train slower, sentence-level paraphrase.";
    return "Mixed profile. Keep collecting sessions; patterns get clearer after 3–5 scouter runs.";
  })();

  const bars = [
    { label: "Free recall", score: free.score, color: "bg-red-400" },
    { label: "Cued recall", score: cued.score, color: "bg-yellow-400" },
    { label: "Recognition", score: recognition, color: "bg-emerald-400" },
  ];

  return (
    <div className="space-y-5">
      <Panel>
        <p className="text-xs uppercase tracking-wider text-muted-foreground mb-3">Scouter reading</p>
        <div className="space-y-3">
          {bars.map((b) => (
            <div key={b.label}>
              <div className="flex justify-between text-sm mb-1">
                <span>{b.label}</span>
                <span className="font-semibold">{b.score}%</span>
              </div>
              <div className="h-2.5 rounded-full bg-muted overflow-hidden">
                <div className={cn("h-full rounded-full", b.color)} style={{ width: `${b.score}%` }} />
              </div>
            </div>
          ))}
        </div>
        <p className="mt-4 text-sm bg-primary/5 border border-primary/20 rounded-xl px-4 py-3">{diagnosis}</p>
      </Panel>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Reading speed" value={`${speed} wpm`} />
        <Stat label="Rereads" value={REREAD_OPTIONS.find((o) => o.value === props.rereads)?.label ?? "–"} />
        <Stat label="Main idea" value={`${free.mainIdea}%`} />
        <Stat label="Causal order" value={`${Math.round((free.causalSequencing + cued.causalSequencing) / 2)}%`} />
      </div>

      {perceived - free.score >= 30 && (
        <Panel className="border-yellow-500/30">
          <p className="flex items-center gap-2 font-semibold text-yellow-400 text-sm">
            <AlertTriangle className="w-4 h-4" /> Felt easier than it was
          </p>
          <p className="text-sm text-muted-foreground mt-1">
            You rated it {props.difficulty}/5 for difficulty but recalled {free.score}% on your own. This gap (the feeling of understanding without being able to rebuild it) is one of the things we&apos;re training.
          </p>
        </Panel>
      )}

      {cued.chainErrors.length + free.chainErrors.length > 0 && (
        <Panel>
          <p className="font-semibold text-sm mb-2">Chain errors (right pieces, wrong pathway)</p>
          <ul className="list-disc pl-5 text-sm space-y-1 text-muted-foreground">
            {[...free.chainErrors, ...cued.chainErrors].map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
          <div className="mt-3">
            <ErrorTagList tags={[...new Set([...free.errorTags, ...cued.errorTags])]} />
          </div>
        </Panel>
      )}

      <Panel>
        <p className="font-semibold text-sm mb-3">Idea units: free → cued</p>
        <div className="space-y-2">
          {passage.ideaUnits.map((u) => {
            const f = free.units.find((x) => x.id === u.id)?.status ?? "miss";
            const c = cued.units.find((x) => x.id === u.id)?.status ?? "miss";
            return (
              <div key={u.id} className="flex items-start gap-3 text-sm">
                <StatusIcon status={f} />
                <StatusIcon status={c} />
                <span className={cn(u.kind === "main" && "font-medium")}>{u.text}</span>
              </div>
            );
          })}
        </div>
      </Panel>

      <Panel>
        {passage.chains.length > 0 && <p className="font-semibold text-sm mb-2">The correct pathways</p>}
        <ul className="space-y-1 text-sm font-mono text-muted-foreground">
          {passage.chains.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <p className="text-sm mt-4 text-muted-foreground">{cued.feedback}</p>
        {passage.source && (
          <p className="text-xs mt-3 text-muted-foreground">
            Excerpt from{" "}
            <a href={passage.source.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
              {passage.title}
            </a>{" "}
            · {passage.source.name}
          </p>
        )}
      </Panel>

      <div className="flex gap-3">
        <Link href="/train/power" className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-medium">
          View power level
        </Link>
        <Link href="/train" className="px-5 py-2.5 rounded-xl border border-border text-sm">
          Back to training
        </Link>
      </div>
      <p className="text-xs text-muted-foreground">This passage is queued for a 24-hour recall check.</p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-card border border-border rounded-xl p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-semibold">{value}</p>
    </div>
  );
}

function StatusIcon({ status }: { status: string }) {
  if (status === "hit") return <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />;
  if (status === "partial") return <MinusCircle className="w-4 h-4 text-yellow-400 shrink-0 mt-0.5" />;
  if (status === "wrong") return <XCircle className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />;
  return <XCircle className="w-4 h-4 text-muted-foreground/50 shrink-0 mt-0.5" />;
}

