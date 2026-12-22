"use client";

import Link from "next/link";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  Radar,
  PolarRadiusAxis,
} from "recharts";
import {
  Zap,
  BookOpen,
  Target,
  Layers,
  TrendingUp,
  Award,
  ArrowRight,
  BookA,
} from "lucide-react";
import { gradeFor, rankFor } from "@/lib/levels/skills";
import { format } from "date-fns";

import type { GrammarProgress, Profile, WpmTest } from "@/lib/db/types";

interface Props {
  profile: Profile | null;
  wpmHistory: WpmTest[];
  grammarProgress: GrammarProgress[];
  userName: string;
  /** Level Up areas; score is null until you've started that area. */
  areas: { id: string; label: string; score: number | null }[];
}

const GRAMMAR_MODULES = [
  "Parts of Speech",
  "Sentence Parts",
  "Clauses",
  "Phrases",
  "Rhetoric & Reading",
  "Tone & POV",
  "Arcane Passages",
  "Q&A Strategy",
  "Speed Reading",
  "Morning Ritual",
];

const QUICK_ACTIONS = [
  {
    href: "/library",
    label: "Read an Article",
    sublabel: "Cambridge-method overlay",
    icon: BookOpen,
    color: "text-[var(--sky-ink)]",
    bg: "bg-card hover:bg-card",
  },
  {
    href: "/speed",
    label: "Speed Drill",
    sublabel: "RSVP trainer",
    icon: Zap,
    color: "text-[var(--sand-ink)]",
    bg: "bg-card hover:bg-card",
  },
  {
    href: "/train/levels",
    label: "Level Up practice",
    sublabel: "Adaptive questions on real passages",
    icon: Target,
    color: "text-[var(--rose-ink)]",
    bg: "bg-card hover:bg-card",
  },
  {
    href: "/train/words",
    label: "Word Bank",
    sublabel: "Due reviews and saved words",
    icon: BookA,
    color: "text-[var(--sage-ink)]",
    bg: "bg-card hover:bg-card",
  },
  {
    href: "/grammar",
    label: "Grammar Drill",
    sublabel: "Cambridge modules",
    icon: Layers,
    color: "text-[var(--lilac-ink)]",
    bg: "bg-card hover:bg-card",
  },
];

export function DashboardClient({
  profile,
  wpmHistory,
  grammarProgress,
  userName,
  areas,
}: Props) {
  // No made-up numbers: blanks until there's real data.
  const currentWpm = profile?.currentWpm ?? null;
  const baselineWpm = profile?.baselineWpm ?? null;
  const wpmGain = currentWpm !== null && baselineWpm !== null ? currentWpm - baselineWpm : 0;
  const articlesRead = profile?.articlesRead ?? 0;
  const streakDays = profile?.streakDays ?? 0;
  const started = areas.filter((a) => a.score !== null) as { id: string; label: string; score: number }[];
  const overall = started.length ? Math.round(started.reduce((t, a) => t + a.score, 0) / started.length) : null;
  const reading = areas.find((a) => a.id === "reading")?.score ?? null;
  const weakest = [...started].sort((a, b) => a.score - b.score)[0];
  const modulesCompleted = grammarProgress.filter((g) => g.completed).length;

  const wpmChartData = wpmHistory.map((w) => ({
    date: format(new Date(w.testedAt), "MMM d"),
    wpm: w.wpm,
    comprehension: w.comprehensionScore,
  }));

  const radarData = areas.map((a) => ({ subject: a.label.replace(" & sentences", "").replace("Reading comprehension", "Reading"), score: a.score ?? 0 }));

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstName = (userName.split(" ")[0] || userName).split("@")[0];

  // Personalized recommendation based on baseline
  const lastComprehension = wpmHistory.length > 0 ? wpmHistory[0].comprehensionScore : null;
  const focusRec = (() => {
    if (!started.length) return {
      label: "Start here: find your level",
      detail: "Take a short placement in Level Up. It sets a starting score for each area, so practice meets you where you are.",
      href: "/train/levels",
      cta: "Open Level Up",
      icon: Target,
      color: "text-[var(--rose-ink)]",
      bg: "bg-card border-border",
    };
    if (weakest && weakest.score < 60) return {
      label: `Focus: ${weakest.label}`,
      detail: `It's your lowest area at ${weakest.score}/100 (${rankFor(weakest.score).name}). A few practice rounds there will move your overall rank the most.`,
      href: "/train/levels",
      cta: "Practice it",
      icon: Target,
      color: "text-[var(--rose-ink)]",
      bg: "bg-card border-border",
    };
    if (lastComprehension !== null && lastComprehension < 75) return {
      label: "Focus: comprehension at speed",
      detail: "Your last speed test's comprehension was under 75%. Slow down a little and rebuild accuracy before pushing WPM.",
      href: "/speed",
      cta: "Open Speed Trainer",
      icon: Zap,
      color: "text-[var(--sand-ink)]",
      bg: "bg-card border-border",
    };
    return {
      label: "Keep the momentum",
      detail: "Read something you actually care about from your interests, then quiz yourself on it.",
      href: "/train/interests",
      cta: "Open My Interests",
      icon: BookOpen,
      color: "text-[var(--sky-ink)]",
      bg: "bg-card border-border",
    };
  })();

  return (
    <div className="p-8 max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-3xl font-bold mb-1">
          {greeting}, {firstName}
        </h1>
        <p className="text-muted-foreground">
          {streakDays > 0
            ? `${streakDays}-day streak — keep it going!`
            : "Start your reading session to begin your streak."}
        </p>
      </div>

      {/* Start Here Banner */}
      <Link
        href={focusRec.href}
        className={`flex items-center justify-between gap-4 ${focusRec.bg} border rounded-[10px] px-6 py-4 mb-8 group hover:opacity-90 transition-opacity`}
      >
        <div className="flex items-center gap-4">
          <focusRec.icon className={`w-6 h-6 ${focusRec.color} shrink-0`} />
          <div>
            <p className={`text-xs font-semibold uppercase tracking-wider ${focusRec.color} mb-0.5`}>
              {focusRec.label}
            </p>
            <p className="text-sm text-muted-foreground">{focusRec.detail}</p>
          </div>
        </div>
        <div className={`flex items-center gap-1.5 text-sm font-medium ${focusRec.color} shrink-0`}>
          {focusRec.cta} <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
        </div>
      </Link>

      {/* Stats row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        {[
          {
            label: "Current WPM",
            value: currentWpm !== null ? currentWpm.toString() : "—",
            sub: currentWpm === null ? "Take a speed test" : wpmGain > 0 ? `+${wpmGain} from baseline` : wpmGain < 0 ? `${wpmGain} from baseline` : "At baseline",
            icon: Zap,
            color: "text-[var(--sand-ink)]",
          },
          {
            label: "Level Up rank",
            value: overall !== null ? rankFor(overall).name : "—",
            sub: overall !== null ? `${overall}/100 overall${reading !== null ? ` · reads at ${gradeFor(reading).label} level` : ""}` : "Take a placement to start",
            icon: Target,
            color: "text-[var(--rose-ink)]",
          },
          {
            label: "Articles Read",
            value: articlesRead.toString(),
            sub: "Total sessions",
            icon: BookOpen,
            color: "text-[var(--sky-ink)]",
          },
          {
            label: "Grammar Modules",
            value: `${modulesCompleted}/${GRAMMAR_MODULES.length}`,
            sub: "Cambridge method",
            icon: Layers,
            color: "text-[var(--lilac-ink)]",
          },
        ].map((s) => (
          <div
            key={s.label}
            className="bg-card border border-border rounded-[10px] p-5"
          >
            <div className="flex items-start justify-between mb-3">
              <p className="label-caps">
                {s.label}
              </p>
              <s.icon className={`w-4 h-4 ${s.color}`} />
            </div>
            <p className="text-3xl font-bold mb-1">{s.value}</p>
            <p className="text-xs text-muted-foreground">{s.sub}</p>
          </div>
        ))}
      </div>

      {/* Charts + Quick Actions */}
      <div className="grid lg:grid-cols-3 gap-6 mb-8">
        {/* WPM Chart */}
        <div className="lg:col-span-2 bg-card border border-border rounded-[10px] p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="font-semibold">Reading Speed Progress</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                WPM over time
              </p>
            </div>
            <TrendingUp className="w-4 h-4 text-primary" />
          </div>
          {wpmChartData.length > 0 ? (
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={wpmChartData}>
                <CartesianGrid
                  vertical={false}
                  stroke="var(--border)"
                />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    background: "var(--card)",
                    border: "1px solid var(--border)",
                    borderRadius: "10px",
                    fontSize: 12,
                    color: "var(--foreground)",
                    boxShadow: "none",
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="wpm"
                  stroke="var(--sky-ink)"
                  strokeWidth={2}
                  dot={false}
                  name="WPM"
                />
                <Line
                  type="monotone"
                  dataKey="comprehension"
                  stroke="var(--sage-ink)"
                  strokeWidth={2}
                  dot={false}
                  name="Comprehension %"
                />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[200px] flex items-center justify-center text-muted-foreground text-sm">
              Complete a speed drill or read an article to see your progress
            </div>
          )}
        </div>

        {/* Skill Radar */}
        <div className="bg-card border border-border rounded-[10px] p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="font-semibold">Your areas</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Level Up scores, 0 to 100
              </p>
            </div>
            <Award className="w-4 h-4 text-primary" />
          </div>
          {started.length === 0 ? (
            <div className="h-[200px] flex flex-col items-center justify-center text-center text-muted-foreground text-sm gap-2">
              No scores yet.
              <Link href="/train/levels" className="text-primary hover:underline">
                Take a placement in Level Up
              </Link>
            </div>
          ) : (
          <ResponsiveContainer width="100%" height={220}>
            <RadarChart data={radarData} outerRadius="70%">
              <PolarGrid stroke="var(--border)" />
              <PolarAngleAxis
                dataKey="subject"
                tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
              />
              <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
              <Radar
                name="Score"
                dataKey="score"
                stroke="var(--sky-ink)"
                fill="var(--sky)"
                fillOpacity={0.2}
              />
            </RadarChart>
          </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Quick Actions — list rows (label left, chevron right, hairline
          dividers) rather than a fourth identical card grid on one screen. */}
      <div className="mb-8">
        <h2 className="font-semibold mb-4">Start Training</h2>
        <div className="bg-card border border-border rounded-[10px] overflow-hidden">
          {QUICK_ACTIONS.map((a, i) => (
            <Link
              key={a.href}
              href={a.href}
              className={`group flex items-center gap-4 px-5 py-4 transition-colors duration-150 hover:bg-[color-mix(in_oklab,var(--sage)_14%,transparent)] ${
                i > 0 ? "border-t border-border" : ""
              }`}
            >
              <a.icon className={`w-4 h-4 shrink-0 ${a.color}`} />
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm text-foreground">{a.label}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{a.sublabel}</p>
              </div>
              <ArrowRight className="w-3.5 h-3.5 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5" />
            </Link>
          ))}
        </div>
      </div>

      {/* Grammar Progress */}
      <div className="bg-card border border-border rounded-[10px] p-6">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="font-semibold">Grammar Foundation</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Cambridge Learning modules
            </p>
          </div>
          <Link
            href="/grammar"
            className="text-xs text-primary hover:underline"
          >
            Continue →
          </Link>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
          {GRAMMAR_MODULES.map((mod, i) => {
            const prog = grammarProgress.filter(
              (g) => g.moduleId === `module-${i + 1}`
            );
            const done = prog.some((g) => g.completed);
            return (
              <Link
                key={mod}
                href={`/grammar?module=${i + 1}`}
                className={`text-center p-3 rounded-[10px] border text-xs font-medium transition-colors duration-150 ${
                  done
                    ? "bg-[color-mix(in_oklab,var(--sage)_30%,transparent)] border-[var(--sage-ink)]/40 text-foreground"
                    : "bg-card border-border text-muted-foreground hover:border-[var(--sage-ink)]/40"
                }`}
              >
                <div className="text-lg mb-1">{done ? "✓" : i + 1}</div>
                {mod}
              </Link>
            );
          })}
        </div>
      </div>

    </div>
  );
}
