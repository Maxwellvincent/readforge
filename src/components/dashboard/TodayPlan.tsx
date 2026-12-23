"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Circle, Clock } from "lucide-react";
import type { TodayData } from "@/lib/training/today";
import { cn } from "@/lib/utils";

/**
 * Today's training: a short ordered plan for 30 or 60 minutes. Each step ticks
 * itself off from what you actually did today (in your time zone).
 */

interface Step {
  key: string;
  label: string;
  why: string;
  minutes: number;
  href: string;
  done: boolean;
}

const LENGTH_KEY = "readforge:plan-minutes";

function localDay(d: Date) {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function TodayPlan({
  data,
  weakest,
  practicedToday,
  weakestSkill,
}: {
  data: TodayData;
  weakest: { label: string; score: number } | null;
  practicedToday: string[];
  weakestSkill: string | null;
}) {
  const [minutes, setMinutes] = useState<30 | 60>(30);
  // Dates come from the server; "today" is decided here, in your time zone, after load.
  const [today, setToday] = useState<string | null>(null);

  useEffect(() => {
    if (localStorage.getItem(LENGTH_KEY) === "60") setMinutes(60); // eslint-disable-line react-hooks/set-state-in-effect
    setToday(localDay(new Date()));
  }, []);

  const did = (times: string[]) => !!today && times.some((t) => localDay(new Date(t)) === today);
  const withinWeek = (times: string[]) => times.some((t) => Date.now() - new Date(t).getTime() < 7 * 86_400_000);

  const dueTotal = data.due.recall + data.due.words + data.due.roots;
  const dueParts = [
    data.due.recall && `${data.due.recall} recall`,
    data.due.words && `${data.due.words} words`,
    data.due.roots && `${data.due.roots} roots`,
  ].filter(Boolean);
  const levelDone = did(practicedToday);
  const vignetteDone = did(data.activity.vignette);
  // Alternate the 10-minute slot day by day in the 30-minute plan.
  const evenDay = new Date().getDate() % 2 === 0;

  const reviews: Step = {
    key: "reviews",
    label: "Due reviews",
    why: dueTotal ? `${dueParts.join(", ")} due. Spaced reviews only work if you do them on the day.` : "Nothing due right now.",
    minutes: 5,
    href: data.due.recall ? "/train/recall" : "/train/words",
    done: dueTotal === 0,
  };
  const lecture: Step = {
    key: "lecture",
    label: data.openLecture ? `Lecture Ladder: continue ${data.openLecture.title}` : "Lecture Ladder: one Quick pass",
    why: data.openLecture
      ? `${data.openLecture.done} of ${data.openLecture.total} sections done. Plain words, the why, then rebuild it closed-book.`
      : "Upload today's lecture. Plain words, the why, then rebuild it closed-book.",
    minutes: 15,
    href: data.openLecture ? `/train/lecture?continue=${data.openLecture.id}` : "/train/lecture",
    done: did(data.activity.lecture),
  };
  const level: Step = {
    key: "level",
    label: weakest ? `Level Up: ${weakest.label}` : "Level Up: take a placement",
    why: weakest ? `Your lowest area (${weakest.score}/100). Practice here moves your rank the most.` : "Sets your starting level in each area.",
    minutes: 10,
    // Straight into practice on your weakest skill, or into placement if you haven't placed yet.
    href: weakestSkill ? `/train/levels?practice=${weakestSkill}` : "/train/levels",
    done: levelDone,
  };
  const vignette: Step = {
    key: "vignette",
    label: "Vignette Speed",
    why: "Question first, then what each finding means. Guided at first; the help and then the clock change as you improve.",
    minutes: 10,
    href: "/train/vignette?start=1",
    done: vignetteDone,
  };
  const steps: Step[] =
    minutes === 30
      ? [reviews, lecture, evenDay ? level : vignette]
      : [
          reviews,
          lecture,
          level,
          vignette,
          {
            key: "reading",
            label: "Read for enjoyment",
            why: "A book from My Books or an article from your interests. Lots of real reading builds comprehension more than any speed drill. Select words you don't know to save them.",
            minutes: 20,
            href: "/books",
            done: did(data.activity.reading),
          },
        ];

  const next = steps.find((s) => !s.done);
  const doneCount = steps.filter((s) => s.done).length;
  const weekly = !withinWeek(data.activity.scouter);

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
                localStorage.setItem(LENGTH_KEY, String(m));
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
            <Link href={s.href} className={cn("group flex items-center gap-4 py-3", s.done && "opacity-60")}>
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
