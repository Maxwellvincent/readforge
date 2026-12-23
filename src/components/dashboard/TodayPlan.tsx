"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, Circle, Clock } from "lucide-react";
import { planSteps, readPlanMinutes, savePlanMinutes, withToday, type PlanInput, type PlanMinutes } from "@/lib/training/plan";
import { cn } from "@/lib/utils";

/**
 * Today's training: a short ordered plan for 30 or 60 minutes. Each step ticks
 * itself off from what you actually did today (in your time zone).
 */

/** Set when you open a task, so coming back always re-reads the list (the browser's Back shows a saved copy). */
const OPENED_KEY = "readforge:plan-opened";

export function TodayPlan({ plan }: { plan: PlanInput }) {
  const router = useRouter();
  const [minutes, setMinutes] = useState<PlanMinutes>(30);
  // Dates come from the server; "today" is decided here, in your time zone, after load.
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setMinutes(readPlanMinutes()); // eslint-disable-line react-hooks/set-state-in-effect
    setNow(new Date());
    if (sessionStorage.getItem(OPENED_KEY)) {
      sessionStorage.removeItem(OPENED_KEY);
      router.refresh();
    }
  }, [router]);

  const withinWeek = (times: string[]) => times.some((t) => Date.now() - new Date(t).getTime() < 7 * 86_400_000);
  const steps = planSteps(plan, minutes, now);
  const next = steps.find((s) => !s.done);
  const doneCount = steps.filter((s) => s.done).length;
  const weekly = !withinWeek(plan.data.activity.scouter);

  return (
    <div className="bg-card border border-border rounded-[10px] p-6 mb-8">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-1">
        <h2 className="font-semibold text-lg flex items-center gap-2">
          <Clock className="w-4 h-4" /> Today&apos;s training
        </h2>
        <div className="flex rounded-xl border border-border p-1 text-sm">
          {([30, 60] as const).map((m) => (
            <button
              key={m}
              onClick={() => {
                setMinutes(m);
                savePlanMinutes(m);
              }}
              className={cn("px-3 py-1 rounded-lg", minutes === m ? "bg-[color-mix(in_oklab,var(--sage)_30%,transparent)] text-foreground" : "text-muted-foreground")}
            >
              {m} min
            </button>
          ))}
        </div>
      </div>
      <p className="text-sm text-muted-foreground mb-4">
        {doneCount === steps.length ? "All done for today. That's how the growth compounds." : `Do these in order. ${doneCount} of ${steps.length} done.`}
      </p>
      <ol className="divide-y divide-border">
        {steps.map((s, i) => (
          <li key={s.key}>
            <Link href={withToday(s.href)} onClick={() => sessionStorage.setItem(OPENED_KEY, "1")} className={cn("group flex items-center gap-4 py-3", s.done && "opacity-60")}>
              {s.done ? <CheckCircle2 className="w-5 h-5 shrink-0 text-[var(--sage-ink)]" /> : <Circle className="w-5 h-5 shrink-0 text-muted-foreground" />}
              <div className="flex-1 min-w-0">
                <p className={cn("font-medium", s === next && "text-foreground")}>
                  {i + 1}. {s.label} <span className="text-muted-foreground font-normal">· {s.minutes} min</span>
                </p>
                <p className="text-sm text-muted-foreground">{s.why}</p>
              </div>
              {s === next ? (
                <span className="shrink-0 rounded-lg bg-primary text-primary-foreground px-3 py-1.5 text-sm font-medium flex items-center gap-1">
                  Start <ArrowRight className="w-4 h-4" />
                </span>
              ) : (
                <ArrowRight className="w-4 h-4 shrink-0 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
              )}
            </Link>
          </li>
        ))}
      </ol>
      {weekly && (
        <p className="mt-4 pt-4 border-t border-border text-sm text-muted-foreground">
          Weekly check-in: run the{" "}
          <Link href="/train/diagnostic" className="text-foreground underline">
            Scouter
          </Link>{" "}
          on a fresh passage and read your{" "}
          <Link href="/train/levels" className="text-foreground underline">
            weekly report
          </Link>
          . It shows whether the daily work is actually moving your reading.
        </p>
      )}
    </div>
  );
}
