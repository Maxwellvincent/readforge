"use client";

import { useMemo, useState } from "react";
import { Telescope } from "lucide-react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { HistoryDay, SkillState } from "@/lib/levels/store";
import { AREAS, GRADE_BANDS, gradeFor, rankFor, RANKS, SKILL_BY_ID, type AreaId, type LevelSkillId } from "@/lib/levels/skills";
import {
  MIN_PACE_DAYS,
  MIN_PRACTICE_DAYS,
  MIN_TOTAL_ANSWERS,
  projectOverall,
  projectSkills,
  recentPractice,
  startedSkills,
  VISIBLE_GAIN,
  type Goal,
  type OverallProjection,
  type Range,
  type SkillProjection,
} from "@/lib/levels/projection";
import { cn } from "@/lib/utils";
import { Panel } from "./shared";

const DAY = 86_400_000;
const PACES = [5, 10, 20, 40];
const SOONEST = 5;

type Tab = "soonest" | AreaId;

/** Where your scores are heading: next rank or grade, overall and per skill, as ranges. */
export function GrowthProjection({
  history,
  states,
  onPractice,
}: {
  history: HistoryDay[];
  states: Record<string, SkillState>;
  onPractice: (skill: LevelSkillId) => void;
}) {
  const [today] = useState(() => new Date());
  const [goal, setGoal] = useState<Goal>("rank");
  const [picked, setPicked] = useState<number | "mine" | null>(null);
  const [tab, setTab] = useState<Tab>("soonest");

  const practice = useMemo(() => recentPractice(history, states, today.toISOString().slice(0, 10)), [history, states, today]);
  const choice = picked ?? (practice.pace !== null ? "mine" : 10);
  const own = choice === "mine" && practice.pace !== null;
  const perDay = choice === "mine" ? (practice.pace ?? 10) : choice;
  const overall = useMemo(() => projectOverall(states, practice, goal, perDay, own), [states, practice, goal, perDay, own]);
  const skills = useMemo(() => projectSkills(states, practice, goal, perDay, own), [states, practice, goal, perDay, own]);

  if (!startedSkills(states).length) return null;

  const dateIn = (days: number) => {
    const d = new Date(today.getTime() + days * DAY);
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", ...(d.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}) });
  };
  const when = (r: Range) =>
    r.first === null ? "over a year away" : r.last === null ? `${dateIn(r.first)} at the earliest` : r.first === r.last ? dateIn(r.first) : `${dateIn(r.first)} to ${dateIn(r.last)}`;

  const answersShort = Math.max(0, MIN_TOTAL_ANSWERS - practice.answered);

  return (
    <Panel className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <h2 className="font-semibold flex items-center gap-2">
          <Telescope className="w-4 h-4" /> What&apos;s ahead
        </h2>
        <Segmented
          label="Project toward"
          value={goal}
          onChange={setGoal}
          options={[
            { value: "rank", label: "Next rank" },
            { value: "grade", label: "Next grade level" },
          ]}
        />
      </div>

      {!overall ? (
        <>
          <p className="text-sm text-muted-foreground mb-3">
            Not enough answers to project yet. {answersShort} more practice {answersShort === 1 ? "question" : "questions"}{" "}
            in any skill and your forecast
            appears here. Placement tests set your starting line, so they don&apos;t count as growth.
          </p>
          {history.length > 1 && <GrowthChart history={history} overall={null} goal={goal} today={today} />}
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 mb-4 text-sm">
            <span className="text-muted-foreground">Questions a day</span>
            <Segmented
              label="Questions a day"
              value={choice}
              onChange={setPicked}
              options={[
                ...(practice.pace !== null ? [{ value: "mine" as const, label: `My pace (${practice.pace < 1 ? "under 1" : `about ${Math.round(practice.pace)}`})` }] : []),
                ...PACES.map((n) => ({ value: n, label: String(n) })),
              ]}
            />
            {practice.pace === null && (
              <span className="text-xs text-muted-foreground">
                Your own pace appears after {MIN_PACE_DAYS} days with practice on at least {MIN_PRACTICE_DAYS} of them.
              </span>
            )}
          </div>

          <div className="grid sm:grid-cols-3 gap-3 mb-4">
            <Tile
              label={overall.target ? `Overall: ${overall.target.name}` : "Overall"}
              value={overall.target ? when(overall.days) : goal === "rank" ? "Top rank" : "Top grade level"}
              note={overall.target ? `From ${overall.now} to ${overall.target.min} points` : `${overall.now}/100`}
            />
            <Tile
              label="Score visibly up by"
              value={overall.gainDays !== null ? dateIn(overall.gainDays) : "Not on this path"}
              note={
                overall.gainDays !== null
                  ? `At least ${Math.min(VISIBLE_GAIN, 100 - overall.now)} points up in 8 of 10 simulated runs`
                  : "Scores hold about steady at this accuracy. Lifting accuracy matters more than doing more questions."
              }
            />
            <Tile
              label="Levels off near"
              value={`${overall.settle.score} (${goal === "rank" ? rankFor(overall.settle.score).name : gradeFor(overall.settle.score).label})`}
              note={
                overall.settle.score < overall.now - 2
                  ? "Your score is a little ahead of your recent accuracy, so expect a dip first."
                  : overall.settle.days === null
                    ? "Still moving a year from now at this many questions a day."
                    : overall.settle.days === 0
                      ? "Your score already matches how well you read now. Staying above it for a few weeks is the sign of real growth."
                      : `Around ${dateIn(overall.settle.days)}. Until then your score is catching up to how well you already read. Staying above it for a few weeks means you're reading better.`
              }
            />
          </div>

          <GrowthChart history={history} overall={overall} goal={goal} today={today} />

          <SkillTable rows={skills} tab={tab} onTab={setTab} when={when} onPractice={onPractice} />

          <p className="text-xs text-muted-foreground mt-4">
            Based on your last {practice.answered} answers ({Math.round((practice.correct / practice.answered) * 100)}% right)
            {own ? " and the skills you usually practice" : `, with ${perDay} questions a day split evenly across the skills you've started`}. It assumes your
            accuracy holds, with a small dip as questions get harder, so getting better gets you there sooner. The early date is where 2 in 10 simulated runs
            arrive; the late date is where 8 in 10 do. These are Level Up scores, not a standardized reading test{goal === "grade" ? ", and the grade levels are rough labels" : ""}.
          </p>
        </>
      )}
    </Panel>
  );
}

function Segmented<T extends string | number>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1 border border-border rounded-xl p-1 text-sm">
      {options.map((o) => (
        <button
          key={o.value}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn("px-3 py-1 rounded-lg", o.value === value ? "bg-accent text-foreground font-medium" : "text-muted-foreground hover:text-foreground")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-xl border border-border p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-bold text-foreground">{value}</p>
      <p className="text-xs text-muted-foreground mt-0.5">{note}</p>
    </div>
  );
}

interface Point {
  t: number;
  actual?: number;
  mid?: number;
  band?: [number, number];
}

/** Real history as a solid line; the projection as a dashed line inside its likely range. */
function GrowthChart({ history, overall, goal, today }: { history: HistoryDay[]; overall: OverallProjection | null; goal: Goal; today: Date }) {
  const now = Date.parse(`${today.toISOString().slice(0, 10)}T00:00:00Z`);
  const points: Point[] = history.map((h) => ({ t: Date.parse(`${h.day}T00:00:00Z`), actual: h.overall }));
  if (overall) {
    // Both lines meet today, even on a day without practice.
    if (points.at(-1)?.t === now) points.pop();
    points.push({ t: now, actual: overall.now, mid: overall.now, band: [overall.now, overall.now] });
    for (const p of overall.path.slice(1)) points.push({ t: now + p.day * DAY, mid: p.mid, band: [p.low, p.high] });
  }
  const top = Math.max(...points.map((p) => p.band?.[1] ?? p.actual ?? 0));
  const bottom = Math.min(...points.map((p) => p.band?.[0] ?? p.actual ?? 0));
  const steps = goal === "rank" ? RANKS : GRADE_BANDS.map((g) => ({ min: g.min, name: g.label }));
  const lines = steps.filter((s) => s.min > bottom && s.min <= Math.min(100, top + 8));
  const fmt = (t: number) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });

  return (
    <figure className="mb-4">
      <ResponsiveContainer width="100%" height={240}>
        <ComposedChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={["dataMin", "dataMax"]}
            tickFormatter={fmt}
            minTickGap={40}
            tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis domain={[0, 100]} width={36} tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} />
          <Tooltip
            content={({ active, payload }) => {
              const p = active ? (payload?.[0]?.payload as Point | undefined) : undefined;
              if (!p) return null;
              return (
                <div className="rounded-[10px] border border-border bg-card px-3 py-2 text-xs text-foreground">
                  <p className="font-medium">{fmt(p.t)}</p>
                  {p.actual !== undefined ? (
                    <p>Your score: {p.actual}</p>
                  ) : (
                    <p>
                      Projected: {Math.round(p.mid!)} (likely {Math.round(p.band![0])} to {Math.round(p.band![1])})
                    </p>
                  )}
                </div>
              );
            }}
          />
          <Area dataKey="band" stroke="none" fill="var(--sky)" fillOpacity={0.2} isAnimationActive={false} activeDot={false} />
          {lines.map((l) => (
            <ReferenceLine
              key={l.name}
              y={l.min}
              stroke="var(--muted-foreground)"
              strokeWidth={1.5}
              strokeDasharray="6 4"
              label={{ value: `${l.name} ${l.min}`, position: "insideBottomRight", fontSize: 12, fill: "var(--muted-foreground)" }}
            />
          ))}
          <Line dataKey="mid" stroke="var(--sky-ink)" strokeWidth={2} strokeDasharray="3 4" dot={false} isAnimationActive={false} />
          <Line dataKey="actual" stroke="var(--sky-ink)" strokeWidth={2} dot={history.length < 3 ? { r: 4, fill: "var(--sky-ink)" } : false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground mt-1">
        <span className="flex items-center gap-1.5">
          <span className="w-5 border-t-2 border-[var(--sky-ink)]" /> Your overall score
        </span>
        {overall && (
          <>
            <span className="flex items-center gap-1.5">
              <span className="w-5 border-t-2 border-dotted border-[var(--sky-ink)]" /> Projected middle
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-5 h-3 rounded-sm bg-[var(--sky)]/20" /> Likely range
            </span>
          </>
        )}
      </figcaption>
    </figure>
  );
}

function SkillTable({
  rows,
  tab,
  onTab,
  when,
  onPractice,
}: {
  rows: SkillProjection[];
  tab: Tab;
  onTab: (t: Tab) => void;
  when: (r: Range) => string;
  onPractice: (skill: LevelSkillId) => void;
}) {
  const soonest = rows
    .flatMap((r) => (r.status === "ok" && r.days?.first != null ? [r] : []))
    .sort((a, b) => (a.days?.last ?? Infinity) - (b.days?.last ?? Infinity) || (a.days?.first ?? 0) - (b.days?.first ?? 0))
    .slice(0, SOONEST);
  const shown = tab === "soonest" ? soonest : rows.filter((r) => SKILL_BY_ID[r.skill].area === tab);
  const areas = AREAS.filter((a) => rows.some((r) => SKILL_BY_ID[r.skill].area === a.id));

  return (
    <div>
      <Segmented<Tab>
        label="Skills to show"
        value={tab}
        onChange={onTab}
        options={[{ value: "soonest", label: "Leveling up soonest" }, ...areas.map((a) => ({ value: a.id, label: a.label }))]}
      />
      {!shown.length ? (
        <p className="text-sm text-muted-foreground mt-3">No single skill has enough answers for a date yet. Pick an area to see what each one needs.</p>
      ) : (
        <ul className="divide-y divide-border mt-2">
          {shown.map((r) => (
            <li key={r.skill}>
              <button onClick={() => onPractice(r.skill)} className="w-full text-left py-2.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 text-sm group">
                <span>
                  <span className="font-medium text-foreground group-hover:underline">{SKILL_BY_ID[r.skill].label}</span>{" "}
                  <span className="text-muted-foreground">
                    {r.score}
                    {r.status !== "top" && ` → ${r.target.min} (${r.target.name})`}
                  </span>
                </span>
                <SkillOutlook row={r} when={when} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SkillOutlook({ row: r, when }: { row: SkillProjection; when: (r: Range) => string }) {
  const muted = "text-xs text-muted-foreground";
  if (r.status === "top") return <span className={muted}>Already at the top</span>;
  if (r.status === "need-data") return <span className={muted}>{r.more} more answers to project</span>;
  if (r.status === "stalled") {
    const right = Math.round((r.accuracy ?? 0) * 100);
    const need = Math.ceil(r.needAccuracy * 100);
    return (
      <span className={muted}>
        {right < need ? `Stalls at ${right}% right; needs above ${need}%` : `Too close to call at ${right}% right as questions get harder`}
      </span>
    );
  }
  const { first, last } = r.questions;
  return (
    <span className="sm:text-right">
      <span className="font-medium text-foreground">{r.days ? when(r.days) : "Not in your recent practice"}</span>{" "}
      <span className={muted}>{last === null ? `${first}+ questions` : first === last ? `about ${first} questions` : `${first} to ${last} questions`}</span>
    </span>
  );
}
