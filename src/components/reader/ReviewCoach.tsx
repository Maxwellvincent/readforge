"use client";

import { useState } from "react";
import { Compass, Loader2 } from "lucide-react";
import { STAGES, stageWhy, type Stage } from "@/lib/reviewFocus";
import type { GuidePoint } from "@/lib/statpearlsProgress";

/** What to read first at your stage, and what to look for while reading. */
export function ReviewCoach({ id, stage, onStage, focus, read, onOpen }: {
  id: string;
  stage: Stage;
  onStage: (s: Stage) => void;
  focus: string[];
  read: string[];
  onOpen: (section: string) => void;
}) {
  const [points, setPoints] = useState<Partial<Record<Stage, GuidePoint[]>>>({});
  const [loading, setLoading] = useState<Stage | null>(null);
  const [error, setError] = useState<{ stage: Stage; text: string } | null>(null);
  const done = focus.filter((t) => read.includes(t)).length;
  const list = points[stage];

  async function load() {
    const forStage = stage;
    setLoading(forStage);
    setError(null);
    try {
      const res = await fetch("/api/statpearls/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action: "guide", stage: forStage }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? "Couldn't pick key topics. Try again.");
      setPoints((p) => ({ ...p, [forStage]: d.points }));
    } catch (err) {
      setError({ stage: forStage, text: err instanceof Error ? err.message : "Couldn't pick key topics. Try again." });
    } finally {
      setLoading(null);
    }
  }

  return (
    <section aria-label="What to focus on" className="mb-6 bg-card border border-border rounded-[10px] p-5">
      <div className="flex flex-wrap items-center gap-3 mb-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Compass className="w-4 h-4 text-primary" /> What to focus on
        </h2>
        <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          I&apos;m in
          <select
            value={stage}
            onChange={(e) => onStage(e.target.value as Stage)}
            className="bg-background border border-border rounded-lg px-2 py-1 text-xs text-foreground"
          >
            {STAGES.map((s) => <option key={s} value={s}>{s === "Resident" ? "Residency" : s}</option>)}
          </select>
        </label>
      </div>
      <p className="text-sm text-muted-foreground mb-2">{stageWhy(stage)}</p>
      <p className="text-xs text-muted-foreground">
        {`${done} of ${focus.length} focus sections read. They're marked ★ below.`}
      </p>

      {list ? (
        <div className="mt-4 border-t border-border pt-4">
          <h3 className="text-xs font-semibold mb-2">Look for these as you read</h3>
          <ul className="space-y-2">
            {list.map((p) => (
              <li key={p.topic + p.section} className="text-sm">
                <span className="font-medium">{p.topic}.</span> {p.lookFor}{" "}
                <button onClick={() => onOpen(p.section)} className="text-xs text-primary hover:underline">{p.section}</button>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">Picked by AI from this article&apos;s own text.</p>
        </div>
      ) : (
        <button
          onClick={load}
          disabled={loading !== null}
          className="mt-3 inline-flex items-center gap-2 text-xs font-medium border border-primary/30 text-primary rounded-lg px-3 py-1.5 hover:border-primary/60 disabled:opacity-50"
        >
          {loading === stage && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          {loading === stage ? "Picking key topics..." : "Show me the key topics"}
        </button>
      )}
      {error?.stage === stage && !list && <p role="alert" className="mt-2 text-xs text-destructive">{error.text}</p>}
    </section>
  );
}
