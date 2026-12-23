"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { planSteps, readPlanMinutes, withToday, type PlanInput, type Step, type StepKey } from "@/lib/training/plan";
import { cn } from "@/lib/utils";

/** True when this page was opened from the dashboard's "Today's training" list. */
export function useFromToday() {
  return useSearchParams().get("from") === "today";
}

/**
 * Shown when a task ends: the next unfinished task on today's list, and the way back to it.
 * Renders nothing if you came here some other way. Mount it only once your work is saved.
 */
export function NextOnToday({ current, onLeave, className }: { current?: StepKey; onLeave?: () => void; className?: string }) {
  const fromToday = useFromToday();
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!fromToday) return;
    let cancelled = false;
    fetch("/api/training/today")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((plan: PlanInput) => !cancelled && setSteps(planSteps(plan, readPlanMinutes(), new Date())))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [fromToday]);

  if (!fromToday) return null;
  const next = steps?.find((s) => !s.done && s.key !== current);

  return (
    <div className={cn("bg-card border border-border rounded-2xl p-5 text-left flex flex-wrap items-center justify-between gap-4", className)}>
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-sm text-muted-foreground">{next ? "Next on today's list" : "Today's list"}</p>
        {next ? (
          <p className="font-medium">
            {next.label} <span className="text-muted-foreground font-normal">· {next.minutes} min</span>
          </p>
        ) : steps ? (
          <p className="font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[var(--sage-ink)]" /> Nothing else left for today
          </p>
        ) : (
          <p className="text-muted-foreground">{failed ? "Couldn't check what's next." : "Checking what's next…"}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/dashboard" onClick={onLeave} className="px-4 py-2 rounded-xl border border-border text-sm hover:bg-accent">
          Today&apos;s list
        </Link>
        {next && (
          // Replaces this page, so the browser's own Back still leads to the list.
          <Link
            href={withToday(next.href)}
            replace
            onClick={onLeave}
            className="inline-flex items-center gap-1 rounded-xl bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:opacity-90"
          >
            Start <ArrowRight className="w-4 h-4" />
          </Link>
        )}
      </div>
    </div>
  );
}
