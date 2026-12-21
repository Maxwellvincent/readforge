"use client";

import { useEffect, useState } from "react";
import { Brain, CheckCircle2, MinusCircle, XCircle } from "lucide-react";
import type { RecallGrade } from "@/lib/training/ai";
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

interface Item {
  id: string;
  title: string;
  prompt: string;
  domain: string;
  due_at: string;
  created_at: string;
}

export function RecallQueue() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [active, setActive] = useState<Item | null>(null);
  const [answer, setAnswer] = useState("");
  const [result, setResult] = useState<{ grade: RecallGrade; sourceText: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clock = useStopwatch(!!active && !result);

  useEffect(() => {
    api<{ items: Item[] }>("/api/training/recall")
      .then((d) => setItems(d.items))
      .catch((e) => setError(e.message));
  }, []);

  async function submit() {
    if (!active) return;
    setLoading(true);
    setError(null);
    try {
      const r = await api<{ grade: RecallGrade; sourceText: string }>("/api/training/recall", {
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
  }

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <PageHeader
        title="24h Recall"
        subtitle="Yesterday's material, from memory, no peeking. This is the test of whether it actually stuck."
        icon={<Brain className="w-6 h-6 text-violet-400" />}
      />
      <ErrorBox message={error} />

      {!active && (
        <div className="space-y-3">
          {items === null && <p className="text-sm text-muted-foreground">Loading…</p>}
          {items?.length === 0 && (
            <Panel>
              <p className="text-sm text-muted-foreground">
                Nothing due. Every scouter run and lecture section you finish comes back here about 24 hours later.
              </p>
            </Panel>
          )}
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
                {it.domain === "medical" ? "Medical" : "Non-medical"} · learned {new Date(it.created_at).toLocaleDateString()}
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
          <p className="text-sm text-muted-foreground">{active.prompt}</p>
          <TextArea autoFocus rows={8} value={answer} onChange={(e) => setAnswer(e.target.value)} />
          <PrimaryButton loading={loading} disabled={answer.trim().length < 5} onClick={submit}>
            Check my recall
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
            <div className="space-y-1.5">
              {result.grade.units.map((u) => (
                <p key={u.id} className="flex items-start gap-2 text-sm">
                  {u.status === "hit" ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                  ) : u.status === "partial" ? (
                    <MinusCircle className="w-4 h-4 text-yellow-400 mt-0.5 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
                  )}
                  <span>{u.note}</span>
                </p>
              ))}
            </div>
            <ErrorTagList tags={result.grade.errorTags} />
            <p className="text-sm">{result.grade.feedback}</p>
          </Panel>
          <Panel>
            <p className="text-sm font-medium mb-2">Original text</p>
            <p className="text-sm leading-7 text-muted-foreground whitespace-pre-line">{result.sourceText}</p>
          </Panel>
          <PrimaryButton onClick={close}>Next item</PrimaryButton>
        </div>
      )}
    </div>
  );
}
