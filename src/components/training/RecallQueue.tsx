"use client";

import { useCallback, useEffect, useState } from "react";
import { Brain } from "lucide-react";
import type { RecapGrade } from "@/lib/training/ai";
import { Dictate, joinSpoken } from "./Dictate";
import { RecapResult } from "./RecapResult";
import { RECALL_STAGE_LABEL, type RecallStage } from "@/lib/training/recallSchedule";
import {
  api,
  ErrorBox,
  ErrorTagList,
  fmt,
  PageHeader,
  Panel,
  PrimaryButton,
  ScorePill,
  TextArea,
  useStopwatch,
} from "./shared";
import { NextOnToday } from "./NextOnToday";

interface Item {
  id: string;
  title: string;
  prompt: string;
  domain: string;
  due_at: string;
  created_at: string;
  stage: RecallStage;
}

interface Result {
  grade: RecapGrade;
  sourceText: string;
  next: { stage: RecallStage; due_at: string } | null;
}

export function RecallQueue() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [active, setActive] = useState<Item | null>(null);
  const [answer, setAnswer] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [listening, setListening] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clock = useStopwatch(!!active && !result);

  const load = useCallback(
    () =>
      api<{ items: Item[] }>("/api/training/recall")
        .then((d) => setItems(d.items))
        .catch((e) => setError(e.message)),
    []
  );
  useEffect(() => {
    void load();
  }, [load]);

  async function submit() {
    if (!active) return;
    setLoading(true);
    setError(null);
    try {
      const r = await api<Result>("/api/training/recall", {
        id: active.id,
        answer,
        seconds: clock.seconds,
      });
      setResult(r);
      setItems((xs) => xs?.filter((x) => x.id !== active.id) ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Grading failed");
    } finally {
      setLoading(false);
    }
  }

  function close() {
    setActive(null);
    setAnswer("");
    setResult(null);
    // The list comes 20 at a time, so check for more before calling it empty.
    if (!items?.length) {
      setItems(null);
      void load();
    }
  }

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <PageHeader
        title="Memory Checks"
        subtitle="Short checks on things you already finished. Explain each one from memory, no peeking. To carry on with an unfinished lecture, open Lecture Ladder instead."
        icon={<Brain className="w-6 h-6 text-violet-400" />}
      />
      <ErrorBox message={error} />

      {!active && (
        <div className="space-y-3">
          {items === null && <p className="text-sm text-muted-foreground">Loading…</p>}
          {items?.length === 0 && (
            <Panel>
              <p className="text-sm text-muted-foreground">
                Nothing due. Lecture sections you finish come back here after about a day, a week and a month. Scouter runs come back once, the next day.
              </p>
            </Panel>
          )}
          {items?.length === 0 && <NextOnToday />}
          {items?.map((it) => (
            <button
              key={it.id}
              onClick={() => {
                setActive(it);
                clock.reset();
              }}
              className="w-full text-left bg-card border border-border rounded-2xl p-4 hover:border-violet-500/40 transition-colors"
            >
              <p className="font-medium">{it.title}</p>
              <p className="text-xs text-muted-foreground">
                {RECALL_STAGE_LABEL[it.stage]} · {it.domain === "medical" ? "Medical" : "Non-medical"} · learned {new Date(it.created_at).toLocaleDateString()}
              </p>
            </button>
          ))}
        </div>
      )}

      {active && !result && (
        <Panel className="space-y-4">
          <div className="flex justify-between">
            <p className="font-semibold">{active.title}</p>
            <span className="font-mono text-sm text-muted-foreground">{fmt(clock.seconds)}</span>
          </div>
          <p className="text-sm text-muted-foreground">{active.prompt} Go for the big ideas; small facts are optional and don&apos;t change your score.</p>
          <TextArea autoFocus rows={8} value={answer} onChange={(e) => setAnswer(e.target.value)} />
          {!loading && <Dictate onText={(t) => setAnswer((a) => joinSpoken(a, t))} onListening={setListening} />}
          <PrimaryButton loading={loading} disabled={listening || answer.trim().length < 5} onClick={submit}>
            {listening ? "Stop the mic to check" : "Check my recall"}
          </PrimaryButton>
        </Panel>
      )}

      {active && result && (
        <div className="space-y-4">
          <Panel className="space-y-3">
            <div className="flex items-center gap-3">
              <p className="font-semibold">{active.title}</p>
              <ScorePill score={result.grade.score} />
            </div>
            <ErrorTagList tags={result.grade.errorTags} />
            <p className="text-sm">{result.grade.feedback}</p>
            <RecapResult grade={result.grade} />
            {result.next && (
              <p className="text-xs text-muted-foreground">
                {RECALL_STAGE_LABEL[result.next.stage]} on {new Date(result.next.due_at).toLocaleDateString()}. No need to upload it again.
              </p>
            )}
            {!result.next && active.stage === 3 && (
              <p className="text-xs text-muted-foreground">That was the last check for this section.</p>
            )}
          </Panel>
          <Panel>
            <p className="text-sm font-medium mb-2">Original text</p>
            <p className="text-sm leading-7 text-muted-foreground whitespace-pre-line">{result.sourceText}</p>
          </Panel>
          <PrimaryButton onClick={close}>{items?.length ? "Next item" : "Done"}</PrimaryButton>
        </div>
      )}
    </div>
  );
}
