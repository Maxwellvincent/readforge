"use client";

import Link from "next/link";
import { Brain, GraduationCap, Radar, Stethoscope, Flame, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTrainingProfile } from "./shared";

const PILOT = [
  { week: 1, focus: "Baseline: run the Scouter on all 3 passages and find the leak" },
  { week: 2, focus: "Word meaning + main idea: slow down on Ladder levels 1–2" },
  { week: 3, focus: "Connecting + inference: Ladder levels 3–5, watch causal order" },
  { week: 4, focus: "Fluency + transfer: longer vignette blocks, Ladder levels 6–7" },
];

const BLOCKS = [
  {
    href: "/train/lecture",
    minutes: 15,
    title: "Lecture Ladder",
    skill: "Comprehension",
    detail: "Cold-read an unfamiliar lecture section and climb the 7 levels.",
    icon: GraduationCap,
    color: "text-sky-400",
    bg: "bg-sky-500/10",
  },
  {
    href: "/train/lecture",
    minutes: 10,
    title: "Rebuild out loud",
    skill: "Independent verbal recall",
    detail: "At Ladder level 7, say the explanation out loud first, then type it.",
    icon: GraduationCap,
    color: "text-sky-400",
    bg: "bg-sky-500/10",
  },
  {
    href: "/train/diagnostic",
    minutes: 10,
    title: "Scouter",
    skill: "Synthesis",
    detail: "Non-medical control passage: free → cued → recognition recall.",
    icon: Radar,
    color: "text-emerald-400",
    bg: "bg-emerald-500/10",
  },
  {
    href: "/train/recall",
    minutes: 10,
    title: "Memory Checks",
    skill: "Delayed retrieval",
    detail: "Finished lecture sections come back after a day, a week and a month. Explain them without looking.",
    icon: Brain,
    color: "text-violet-400",
    bg: "bg-violet-500/10",
  },
  {
    href: "/train/vignette",
    minutes: 15,
    title: "Vignette Speed",
    skill: "Clinical question speed",
    detail: "Learn what each finding means, with help that fades, then exam pace.",
    icon: Stethoscope,
    color: "text-rose-400",
    bg: "bg-rose-500/10",
  },
];

export function TrainHub() {
  const profile = useTrainingProfile();
  const week = profile?.pilotWeek ?? 1;
  const pilot = PILOT[week - 1];

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <div className="mb-6">
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <Flame className="w-7 h-7 text-orange-400" /> Training Grounds
        </h1>
        <p className="text-muted-foreground mt-1">
          60 minutes a day. Skill training, not medicine: the goal is opening any lecture and understanding it without someone explaining it first.
        </p>
      </div>

      <div className="grid md:grid-cols-2 gap-3 mb-6">
        <div className="bg-orange-500/10 border border-orange-500/20 rounded-2xl p-5">
          <p className="text-xs uppercase tracking-wider text-orange-400 font-semibold">4-week pilot · Week {week}</p>
          <p className="mt-1 text-sm">{pilot.focus}</p>
        </div>
        <Link
          href="/train/recall"
          className="bg-violet-500/10 border border-violet-500/20 rounded-2xl p-5 hover:opacity-90 flex items-center justify-between"
        >
          <div>
            <p className="text-xs uppercase tracking-wider text-violet-400 font-semibold">Due for recall</p>
            <p className="mt-1 text-2xl font-bold">{profile ? profile.dueRecall : "–"}</p>
          </div>
          <ArrowRight className="w-5 h-5 text-violet-400" />
        </Link>
      </div>

      <p className="text-sm font-semibold mb-3">Today&apos;s session</p>
      <div className="space-y-2.5 mb-8">
        {BLOCKS.map((b, i) => (
          <Link
            key={i}
            href={b.href}
            className="flex items-center gap-4 bg-card border border-border rounded-2xl p-4 hover:border-primary/40 transition-colors group"
          >
            <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center shrink-0", b.bg)}>
              <b.icon className={cn("w-5 h-5", b.color)} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-medium">
                {b.title} <span className="text-xs text-muted-foreground font-normal">· {b.skill}</span>
              </p>
              <p className="text-sm text-muted-foreground truncate">{b.detail}</p>
            </div>
            <span className="text-sm font-mono text-muted-foreground">{b.minutes}m</span>
            <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
          </Link>
        ))}
      </div>

      <Link
        href="/train/levels"
        className="flex items-center justify-between bg-emerald-500/10 border border-emerald-500/20 rounded-2xl px-6 py-4 hover:opacity-90 mb-3"
      >
        <div>
          <p className="font-semibold">Level Up</p>
          <p className="text-sm text-muted-foreground">0 to 100 per skill. Questions get harder as you climb; misses cost points. Test out with a placement.</p>
        </div>
        <ArrowRight className="w-5 h-5 text-emerald-500" />
      </Link>

      <Link
        href="/train/words"
        className="flex items-center justify-between bg-violet-500/10 border border-violet-500/20 rounded-2xl px-6 py-4 hover:opacity-90 mb-3"
      >
        <div>
          <p className="font-semibold">Word Bank</p>
          <p className="text-sm text-muted-foreground">Your words, their Greek and Latin roots, and FSRS reviews until you own them.</p>
        </div>
        <ArrowRight className="w-5 h-5 text-violet-500" />
      </Link>

      <Link
        href="/train/interests"
        className="flex items-center justify-between bg-sky-500/10 border border-sky-500/20 rounded-2xl px-6 py-4 hover:opacity-90 mb-3"
      >
        <div>
          <p className="font-semibold">My Interests</p>
          <p className="text-sm text-muted-foreground">New research and articles on your topics. Train on any of them.</p>
        </div>
        <ArrowRight className="w-5 h-5 text-sky-500" />
      </Link>

      <Link
        href="/train/power"
        className="flex items-center justify-between bg-primary/10 border border-primary/20 rounded-2xl px-6 py-4 hover:opacity-90"
      >
        <div>
          <p className="font-semibold">Power Level</p>
          <p className="text-sm text-muted-foreground">Every skill, measured separately, tracked over time.</p>
        </div>
        <ArrowRight className="w-5 h-5 text-primary" />
      </Link>

      <p className="text-xs text-muted-foreground mt-6">
        Comprehension comes before speed. Don&apos;t try to stop subvocalising; speed follows once understanding is reliable.
      </p>
    </div>
  );
}
