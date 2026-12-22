"use client";

import Link from "next/link";
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { Zap, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { computePowerStats, type AttemptRow } from "@/lib/training/stats";
import { ERROR_TAGS, SKILLS, SKILL_GROUPS, rankFor, type ErrorTag } from "@/lib/training/skills";
import { cn } from "@/lib/utils";
import { PageHeader, Panel } from "./shared";

const GROUP_COLORS: Record<string, string> = {
  understand: "#38bdf8",
  connect: "#f59e0b",
  infer: "#a78bfa",
  filter: "#fb7185",
  recall: "#34d399",
};

export function PowerDashboard({ attempts }: { attempts: AttemptRow[] }) {
  const s = computePowerStats(attempts);

  if (s.totalAttempts === 0) {
    return (
      <div className="p-8 max-w-4xl mx-auto">
        <PageHeader title="Power Level" icon={<Zap className="w-6 h-6 text-yellow-400" />} />
        <Panel>
          <p className="font-medium">No readings yet.</p>
          <p className="text-sm text-muted-foreground mt-1">
            Run the Scouter first. It sets your baseline, and every session after that moves these numbers.
          </p>
          <Link href="/train/diagnostic" className="inline-block mt-4 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-medium">
            Start the Scouter
          </Link>
        </Panel>
      </div>
    );
  }

  const radar = s.groups.map((g) => ({ group: g.label, score: g.score ?? 0 }));
  const change = s.powerLevel - s.startPowerLevel;
  const weakest = s.skills.filter((k) => k.attempts >= 2).slice(0, 3);

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <PageHeader
        title="Power Level"
        subtitle="Reading skills only, separate from medical knowledge. Every number comes from your scored attempts."
        icon={<Zap className="w-6 h-6 text-yellow-400" />}
      />

      {/* Headline */}
      <div className="grid md:grid-cols-3 gap-4 mb-6">
        <Panel className="md:col-span-1 flex flex-col justify-center">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Power level</p>
          <p className="text-5xl font-black text-yellow-400 tabular-nums">{s.powerLevel.toLocaleString()}</p>
          <p className="text-sm text-muted-foreground mt-1">
            Started at {s.startPowerLevel.toLocaleString()}{" "}
            <span className={cn(change > 0 ? "text-emerald-400" : change < 0 ? "text-red-400" : "")}>
              ({change >= 0 ? "+" : ""}
              {change.toLocaleString()})
            </span>
          </p>
          <p className="text-xs text-muted-foreground mt-3">{s.totalAttempts} scored attempts</p>
        </Panel>
        <Panel className="md:col-span-2">
          <ResponsiveContainer width="100%" height={240}>
            <RadarChart data={radar} outerRadius="75%">
              <PolarGrid stroke="hsl(var(--border))" />
              <PolarAngleAxis dataKey="group" tick={{ fontSize: 12, fill: "currentColor" }} />
              <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
              <Radar dataKey="score" stroke="#facc15" fill="#facc15" fillOpacity={0.25} />
            </RadarChart>
          </ResponsiveContainer>
        </Panel>
      </div>

      {/* Key metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <Metric label="Reading speed" value={s.readingWpm !== null ? `${s.readingWpm} wpm` : "–"} hint="Timed reads, last 5" />
        <Metric label="Solo accuracy" value={pct(s.independentAccuracy)} hint="No hints, no choices" />
        <Metric label="With cues" value={pct(s.cuedAccuracy)} hint="Hints or cue questions" />
        <Metric label="Next-day retention" value={pct(s.retention24h)} hint="First memory check, last 5" />
        <Metric label="Rereads" value={s.avgRereads !== null ? `${s.avgRereads}` : "–"} hint="Avg per read" />
        <Metric label="Hint use" value={pct(s.hintRate)} hint="Share of attempts" />
        <Metric
          label="Confidence gap"
          value={s.calibrationGap !== null ? `${s.calibrationGap > 0 ? "+" : ""}${s.calibrationGap}` : "–"}
          hint={s.calibrationGap === null ? "" : s.calibrationGap > 15 ? "Overconfident" : s.calibrationGap < -15 ? "Underconfident" : "Well calibrated"}
        />
        <Metric
          label="Medical vs control"
          value={`${s.domainSplit.medical ?? "–"} / ${s.domainSplit.nonmedical ?? "–"}`}
          hint="Big gap → background knowledge, not reading"
        />
      </div>

      <div className="grid lg:grid-cols-2 gap-4 mb-6">
        {/* Groups with rank */}
        <Panel>
          <p className="text-sm font-semibold mb-3">Skill groups</p>
          <div className="space-y-3">
            {s.groups.map((g) => {
              const r = g.score !== null ? rankFor(g.score) : null;
              return (
                <div key={g.id}>
                  <div className="flex justify-between text-sm mb-1">
                    <span>
                      {g.label} <span className="text-xs text-muted-foreground">· {g.blurb}</span>
                    </span>
                    <span className={cn("font-semibold", r?.color)}>{g.score !== null ? `${g.score} · ${r?.rank}` : "no data"}</span>
                  </div>
                  <div className="h-2 rounded-full bg-muted overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${g.score ?? 0}%`, background: GROUP_COLORS[g.id] }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>

        {/* Growth over time */}
        <Panel>
          <p className="text-sm font-semibold mb-3">Weekly growth</p>
          {s.weekly.length < 2 ? (
            <p className="text-sm text-muted-foreground">Shows up after your second week of training.</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={s.weekly}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="week" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {SKILL_GROUPS.map((g) => (
                  <Line key={g.id} dataKey={g.id} name={g.label} stroke={GROUP_COLORS[g.id]} strokeWidth={2} connectNulls dot={false} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          )}
        </Panel>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        {/* Every skill */}
        <Panel className="lg:col-span-2">
          <p className="text-sm font-semibold mb-3">Every skill: first 5 attempts → last 5</p>
          <div className="divide-y divide-border">
            {s.skills.map((k) => (
              <div key={k.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="flex-1">
                  {k.label} <span className="text-xs text-muted-foreground">· {SKILLS[k.id].question}</span>
                </span>
                <span className="text-xs text-muted-foreground w-10 text-right">{k.attempts}×</span>
                <span className="w-24 text-right tabular-nums">
                  {k.start} → <span className="font-semibold">{k.current}</span>
                </span>
                <Trend change={k.change} />
              </div>
            ))}
          </div>
        </Panel>

        <div className="space-y-4">
          <Panel>
            <p className="text-sm font-semibold mb-2">Focus next</p>
            {weakest.length === 0 ? (
              <p className="text-sm text-muted-foreground">Need a couple of attempts per skill first.</p>
            ) : (
              <ul className="text-sm space-y-1.5">
                {weakest.map((k) => (
                  <li key={k.id} className="flex justify-between">
                    <span>{k.label}</span>
                    <span className="text-muted-foreground">{k.current}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel>
            <p className="text-sm font-semibold mb-2">Error types (last 50)</p>
            {Object.keys(s.errorCounts).length === 0 ? (
              <p className="text-sm text-muted-foreground">No tagged errors yet.</p>
            ) : (
              <ul className="text-sm space-y-1.5">
                {(Object.entries(s.errorCounts) as [ErrorTag, number][])
                  .sort((a, b) => b[1] - a[1])
                  .map(([t, n]) => (
                    <li key={t} className="flex justify-between gap-2">
                      <span>
                        <span className="font-mono text-orange-400">{t}</span> {ERROR_TAGS[t]?.split(":")[0]}
                      </span>
                      <span className="text-muted-foreground">{n}</span>
                    </li>
                  ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function pct(v: number | null) {
  return v === null ? "–" : `${v}%`;
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="bg-card border border-border rounded-xl p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-bold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>}
    </div>
  );
}

function Trend({ change }: { change: number }) {
  if (change > 2) return <TrendingUp className="w-4 h-4 text-emerald-400" />;
  if (change < -2) return <TrendingDown className="w-4 h-4 text-red-400" />;
  return <Minus className="w-4 h-4 text-muted-foreground" />;
}
