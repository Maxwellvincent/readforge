"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Award, CheckCircle2, ChevronRight, Compass, Flame, GraduationCap, TrendingUp, XCircle } from "lucide-react";
import type { LevelQuestion } from "@/lib/levels/ai";
import type { HistoryDay, SkillState } from "@/lib/levels/store";
import type { TestSummary } from "@/lib/levels/realTest";
import type { LinkSummary } from "@/lib/levels/hiddenLink";
import type { ReasoningLog } from "@/lib/levels/reasoningLog";
import { targetSeconds, type TimedAnswer } from "@/lib/levels/pace";
import { wordCount } from "@/lib/training/skills";
import type { ToLearn } from "@/lib/levels/toLearn";
import {
  AREAS,
  CHALLENGE_ZONE,
  difficultyFor,
  isReasoning,
  LEVEL_SKILLS,
  MASTERED,
  nextScore,
  rankFor,
  SCORE_RULE,
  SKILL_BY_ID,
  type AreaId,
  type LevelSkillId,
} from "@/lib/levels/skills";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SKILL_MODULES } from "@/lib/levels/cambridge";
import { GrowthProjection } from "./GrowthProjection";
import { useAnswerPick } from "@/components/quiz/useAnswerPick";
import { NextOnToday, useFromToday } from "./NextOnToday";
import { ArgumentParts, ReasoningPanel } from "./Reasoning";
import { api, ErrorBox, fmt, GhostButton, PageHeader, Panel, PrimaryButton } from "./shared";

type History = HistoryDay[];
type View = { kind: "home" } | { kind: "practice"; skill: LevelSkillId; direct?: boolean } | { kind: "placement"; area: AreaId };

export function LevelUp() {
  const router = useRouter();
  const fromToday = useFromToday();
  const [justPlaced, setJustPlaced] = useState(false);
  const [states, setStates] = useState<Record<string, SkillState> | null>(null);
  const [history, setHistory] = useState<History>([]);
  const [toLearn, setToLearn] = useState<ToLearn[]>([]);
  const [realTest, setRealTest] = useState<TestSummary | null>(null);
  const [linkCheck, setLinkCheck] = useState<LinkSummary | null>(null);
  const [reasoning, setReasoning] = useState<ReasoningLog | null>(null);
  const [view, setView] = useState<View>({ kind: "home" });
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/levels");
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? `Request failed (${res.status})`);
      setStates(d.states);
      setHistory(d.history);
      setToLearn(d.toLearn ?? []);
      setRealTest(d.realTest ?? null);
      setLinkCheck(d.linkCheck ?? null);
      setReasoning(d.reasoning ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your levels");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  // Deep links from the dashboard plan: ?practice=<skill> or ?place=<area> open it straight away.
  const deepLinked = useRef(false);
  useEffect(() => {
    if (!states || deepLinked.current) return;
    deepLinked.current = true;
    const params = new URLSearchParams(window.location.search);
    const skill = params.get("practice") as LevelSkillId | null;
    const area = params.get("place") as AreaId | null;
    if (skill && SKILL_BY_ID[skill]) setView({ kind: "practice", skill, direct: true }); // eslint-disable-line react-hooks/set-state-in-effect
    else if (area && AREAS.some((a) => a.id === area)) setView({ kind: "placement", area });
    if (skill || area) {
      params.delete("practice");
      params.delete("place");
      window.history.replaceState(null, "", `${window.location.pathname}${params.size ? `?${params}` : ""}`);
    }
  }, [states]);

  const home = () => {
    setView({ kind: "home" });
    load();
  };

  if (view.kind === "practice") {
    // Opened straight from today's list: leaving goes back there, not to a page you never saw.
    const toList = fromToday && !!view.direct;
    return (
      <Practice
        skill={view.skill}
        start={states?.[view.skill]}
        timed={reasoning?.recent[view.skill]}
        exitLabel={toList ? "Back to today's list" : "Level Up"}
        onExit={toList ? () => router.push("/dashboard") : home}
      />
    );
  }
  if (view.kind === "placement") {
    return (
      <Placement
        area={view.area}
        onExit={home}
        onDone={() => {
          setJustPlaced(true);
          home();
        }}
      />
    );
  }

  const started = states ? Object.values(states).filter((s) => s.placed || s.answered > 0) : [];
  const overall = started.length ? Math.round(started.reduce((a, s) => a + s.score, 0) / started.length) : 0;
  const rank = rankFor(overall);
  // Days scored under an older rule can't be compared with today's.
  const scored = history.filter((h) => h.rule === SCORE_RULE);
  const rescored = started.some((s) => s.prior && s.prior.score !== s.score) && scored.length <= 7;
  const mastered = started.filter((s) => s.score >= MASTERED).length;

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <PageHeader
        title="Level Up"
        subtitle="Every reading skill scored 0–100. Questions get harder as you climb; 80–100 is the challenge zone, and 100 means mastered."
        icon={<TrendingUp className="w-6 h-6 text-orange-400" />}
      />
      <ErrorBox message={error} />
      {justPlaced && <NextOnToday current="level" className="mb-6" />}

      {rescored && (
        <Panel className="mb-6">
          <p className="font-semibold">Your scores were recalculated</p>
          <p className="text-sm text-muted-foreground mt-1">
            The old scoring let lucky guesses push you up. Your same answers were scored again under a stricter rule, so most scores are lower. You didn&apos;t
            get worse. To climb now, you need to get more than about 55% right, rising to 80% near the top.
          </p>
        </Panel>
      )}

      <div className="grid sm:grid-cols-3 gap-3 mb-6">
        <Panel className="p-5">
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <Award className="w-3.5 h-3.5 text-orange-400" /> Rank
          </p>
          <p className="text-2xl font-bold">{started.length ? rank.name : "Unranked"}</p>
          <p className="text-xs text-muted-foreground">
            {!started.length ? "Take a placement test to get ranked" : rank.next ? `${rank.toNext} points to ${rank.next}` : "Top rank"}
          </p>
        </Panel>
        <Panel className="p-5">
          <p className="text-xs text-muted-foreground">Overall score</p>
          <p className="text-2xl font-bold">
            {started.length ? overall : "—"} <span className="text-base text-muted-foreground font-normal">/ 100</span>
          </p>
          <p className="text-xs text-muted-foreground">
            average of {started.length} {started.length === 1 ? "skill" : "skills"}
          </p>
        </Panel>
        <Panel className="p-5">
          <p className="text-xs text-muted-foreground">Mastered</p>
          <p className="text-2xl font-bold">
            {mastered} <span className="text-base text-muted-foreground font-normal">/ {LEVEL_SKILLS.length}</span>
          </p>
          <p className="text-xs text-muted-foreground">skills at 100</p>
        </Panel>
      </div>

      {states && <GrowthProjection history={history} states={states} realTest={realTest} linkCheck={linkCheck} onPractice={(skill) => setView({ kind: "practice", skill })} />}

      {states && scored.length > 0 && <WeeklyReport history={scored} states={states} onPractice={(skill) => setView({ kind: "practice", skill })} />}

      {!states ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <AreaTabs states={states} reasoning={reasoning} onPractice={(skill) => setView({ kind: "practice", skill })} onPlace={(area) => setView({ kind: "placement", area })} />
      )}

      <ToLearnList
        items={toLearn}
        onRemove={(id) => {
          setToLearn((t) => t.filter((x) => x.id !== id));
          api("/api/levels", { action: "to-learn-remove", id }).catch(() => {});
        }}
      />

      <RecentReading />
    </div>
  );
}

/** Last 7 days against the week before: what climbed, what's stuck, what you haven't touched. */
function WeeklyReport({
  history,
  states,
  onPractice,
}: {
  history: History;
  states: Record<string, SkillState>;
  onPractice: (skill: LevelSkillId) => void;
}) {
  const last = history[history.length - 1];
  const cutoff = new Date(new Date(last.day).getTime() - 7 * 86_400_000).toISOString().slice(0, 10);
  const earlier = history.filter((h) => h.day <= cutoff);
  const base = earlier.length ? earlier[earlier.length - 1] : history[0];
  const sinceStart = !earlier.length;

  const rows = LEVEL_SKILLS.map((s) => {
    const st = states[s.id];
    if (!st || !(st.placed || st.answered > 0)) return null;
    const then = base.scores[s.id] ?? 0;
    const answered = base.answered ? st.answered - (base.answered[s.id] ?? 0) : null;
    const right = base.correct ? st.correct - (base.correct[s.id] ?? 0) : null;
    return { skill: s, now: st.score, delta: st.score - then, answered, accuracy: answered && right !== null ? right / answered : null };
  }).filter((r): r is NonNullable<typeof r> => !!r);

  const moved = rows.filter((r) => r.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, 4);
  const stuck = rows
    .filter((r) => r.delta < 0 || (r.answered !== null && r.answered >= 5 && (r.delta <= 1 || (r.accuracy ?? 1) < 0.6)))
    .sort((a, b) => a.delta - b.delta)
    .slice(0, 4);
  const idle = rows.filter((r) => r.delta === 0 && (r.answered === null || r.answered === 0) && !stuck.includes(r));
  const overallThen = base.overall;
  const overallNow = last.overall;

  return (
    <Panel className="mb-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <p className="font-semibold">{sinceStart ? "Since you started" : "This week"}</p>
        <p className="text-sm text-muted-foreground">
          Overall {overallThen} → <span className="font-semibold text-foreground">{overallNow}</span> ({overallNow - overallThen >= 0 ? "+" : ""}
          {overallNow - overallThen}) ·{" "}
          {rankFor(overallNow).name}
        </p>
      </div>
      <div className="grid sm:grid-cols-3 gap-3 text-sm">
        <ReportColumn title="Climbing" empty="Nothing moved up yet. One practice round is enough to start.">
          {moved.map((r) => (
            <li key={r.skill.id} className="flex justify-between gap-2">
              <span>{r.skill.label}</span>
              <span className="text-emerald-600 font-medium">+{r.delta}</span>
            </li>
          ))}
        </ReportColumn>
        <ReportColumn title="Stuck or slipping" empty="Nothing stuck. Keep the streak going.">
          {stuck.map((r) => (
            <li key={r.skill.id}>
              <button onClick={() => onPractice(r.skill.id)} className="w-full text-left hover:underline">
                <span className="flex justify-between gap-2">
                  <span>{r.skill.label}</span>
                  <span className={r.delta < 0 ? "text-rose-600 font-medium" : "text-muted-foreground"}>
                    {r.delta > 0 ? "+" : ""}
                    {r.delta}
                  </span>
                </span>
                <span className="block text-xs text-muted-foreground">
                  {r.answered ? `${r.answered} answered, ${Math.round((r.accuracy ?? 0) * 100)}% right` : "dropped"}
                  {SKILL_MODULES[r.skill.id] ? ` · review Cambridge Module ${SKILL_MODULES[r.skill.id]![0]}` : ""}
                </span>
              </button>
            </li>
          ))}
        </ReportColumn>
        <ReportColumn title="Not touched" empty="You trained every skill you've started.">
          {idle.slice(0, 5).map((r) => (
            <li key={r.skill.id}>
              <button onClick={() => onPractice(r.skill.id)} className="hover:underline text-left">
                {r.skill.label}
              </button>
            </li>
          ))}
          {idle.length > 5 && <li className="text-xs text-muted-foreground">+{idle.length - 5} more</li>}
        </ReportColumn>
      </div>
    </Panel>
  );
}

function ReportColumn({ title, empty, children }: { title: string; empty: string; children: React.ReactNode[] }) {
  return (
    <div className="rounded-xl border border-border p-3">
      <p className="text-xs uppercase tracking-wide text-muted-foreground mb-2">{title}</p>
      {children.flat().filter(Boolean).length ? <ul className="space-y-1.5">{children}</ul> : <p className="text-xs text-muted-foreground">{empty}</p>}
    </div>
  );
}

/** One tab per area, each with its own rank, so the page never becomes a long scroll. */
function AreaTabs({
  states,
  reasoning,
  onPractice,
  onPlace,
}: {
  states: Record<string, SkillState>;
  reasoning: ReasoningLog | null;
  onPractice: (skill: LevelSkillId) => void;
  onPlace: (area: AreaId) => void;
}) {
  const [areaId, setAreaId] = useState<AreaId>(AREAS[0].id);
  const summary = (id: AreaId) => {
    const skills = LEVEL_SKILLS.filter((s) => s.area === id);
    const started = skills.map((s) => states[s.id]).filter((st) => st && (st.placed || st.answered > 0));
    const avg = started.length ? Math.round(started.reduce((a, st) => a + st.score, 0) / started.length) : null;
    // Skills added after you placed bring the test back, for just those.
    const fresh = skills.filter((s) => !states[s.id]?.placed && !states[s.id]?.answered).length;
    return { skills, avg, placed: skills.some((s) => states[s.id]?.placed) && fresh < 2 };
  };
  const area = AREAS.find((a) => a.id === areaId)!;
  const { skills, avg, placed } = summary(areaId);

  return (
    <div className="mb-6">
      <div className="flex flex-wrap gap-1 border border-border rounded-xl p-1 mb-4 text-sm">
        {AREAS.map((a) => {
          const sm = summary(a.id);
          return (
            <button
              key={a.id}
              onClick={() => setAreaId(a.id)}
              className={cn("px-3 py-1.5 rounded-lg text-left", areaId === a.id ? "bg-orange-400/15 text-orange-600" : "text-muted-foreground")}
            >
              <span className="block">{a.label}</span>
              <span className="block text-xs opacity-80">{sm.avg === null ? "not placed" : `${rankFor(sm.avg).name} · ${sm.avg}`}</span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between mb-3">
        <div>
          <p className="font-semibold">{area.label}</p>
          <p className="text-xs text-muted-foreground">
            {avg === null
              ? "Take the placement test to get ranked here."
              : `${rankFor(avg).name} (${avg}/100)${rankFor(avg).next ? ` · ${rankFor(avg).toNext} points to ${rankFor(avg).next}` : ""}`}
          </p>
        </div>
        {!placed && (
          <GhostButton onClick={() => onPlace(area.id)}>
            <Compass className="w-4 h-4" /> Placement test
          </GhostButton>
        )}
      </div>

      {areaId === "reasoning" && <ReasoningPanel log={reasoning} />}

      <div className="grid sm:grid-cols-2 gap-3">
        {skills.map((s) => {
          const st = states[s.id];
          return (
            <button
              key={s.id}
              onClick={() => onPractice(s.id)}
              className="text-left bg-card border border-border rounded-2xl p-4 hover:border-orange-400/50 transition-colors"
            >
              <div className="flex items-center justify-between">
                <p className="font-medium">{s.label}</p>
                <span className={cn("text-lg font-bold", st.score >= MASTERED ? "text-amber-400" : st.score >= CHALLENGE_ZONE ? "text-orange-400" : "")}>
                  {st.score >= MASTERED ? "★ 100" : st.score}
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">{s.blurb}</p>
              <ScoreBar score={st.score} />
              <p className="text-xs text-muted-foreground mt-1">
                {rankFor(st.score).name} · {st.answered} answered
                {st.answered > 0 && ` · ${Math.round((st.correct / st.answered) * 100)}% right`}
              </p>
              {SKILL_MODULES[s.id] && (
                <p className="text-xs text-muted-foreground mt-1">
                  Taught in Cambridge {SKILL_MODULES[s.id]!.map((n) => `Module ${n}`).join(" & ")}
                </p>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

type ReadingRow = {
  id: string;
  kind: "open" | "quiz" | "rsvp";
  title: string | null;
  url: string | null;
  wpm: number | null;
  rampTo: number | null;
  correct: number | null;
  total: number | null;
  score: number | null;
  at: string;
};

/** What you've opened, sped through and been quizzed on, newest first. */
function RecentReading() {
  const [rows, setRows] = useState<ReadingRow[] | null>(null);
  useEffect(() => {
    fetch("/api/reading/log")
      .then((r) => (r.ok ? r.json() : { entries: [] }))
      .then((d) => setRows(d.entries ?? []))
      .catch(() => setRows([]));
  }, []);
  if (!rows) return null;
  const label = { open: "Read", quiz: "Quiz", rsvp: "RSVP" } as const;
  return (
    <Panel className="mt-2">
      <p className="font-semibold mb-1">Recent reading</p>
      <p className="text-xs text-muted-foreground mb-3">
        Articles you open, RSVP runs and quiz scores. Article quiz answers also count toward the skills above.
      </p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing yet. Open an article or do an RSVP run and it shows up here.</p>
      ) : (
        <ul className="divide-y divide-border">
          {rows.map((r) => (
            <li key={r.id} className="py-2 flex items-center gap-3 text-sm">
              <span className="text-xs uppercase tracking-wide w-12 shrink-0 text-muted-foreground">{label[r.kind] ?? r.kind}</span>
              <span className="flex-1 min-w-0 truncate">
                {r.url ? (
                  <a href={r.url} target="_blank" rel="noreferrer" className="hover:underline">{r.title ?? "Untitled"}</a>
                ) : (
                  r.title ?? "Untitled"
                )}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground text-right">
                {r.wpm ? `${r.wpm}${r.rampTo ? `→${r.rampTo}` : ""} wpm` : ""}
                {r.score !== null ? `${r.wpm ? " · " : ""}${r.correct ?? "?"}/${r.total ?? "?"} (${r.score}%)` : ""}
                <span className="block">{new Date(r.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Where this skill is taught: the Cambridge lessons whose drills also feed it. */
function StudyLinks({ skill }: { skill: LevelSkillId }) {
  const mods = SKILL_MODULES[skill];
  if (!mods) return null;
  return (
    <p className="text-xs mt-1">
      Study it:{" "}
      {mods.map((n, i) => (
        <span key={n}>
          {i > 0 && " · "}
          <Link href={`/grammar?module=${n}`} className="text-primary hover:underline">
            Cambridge Module {n}
          </Link>
        </span>
      ))}
    </p>
  );
}

function ScoreBar({ score }: { score: number }) {
  return (
    <div className="relative h-2 bg-muted rounded-full mt-2">
      <div className="absolute inset-y-0 left-[80%] right-0 bg-orange-400/15 rounded-r-full" title="Challenge zone" />
      <div
        className={cn("absolute inset-y-0 left-0 rounded-full", score >= MASTERED ? "bg-amber-400" : score >= CHALLENGE_ZONE ? "bg-orange-400" : "bg-sky-400")}
        style={{ width: `${score}%` }}
      />
    </div>
  );
}

function NotLearnedButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      title="Leaves this question out of your score and saves the topic to learn later"
      className="flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm text-muted-foreground hover:text-foreground hover:bg-accent"
    >
      <GraduationCap className="w-4 h-4" /> Haven&apos;t learned this yet
    </button>
  );
}

/** Topics you skipped because they haven't been taught yet. */
function ToLearnList({ items, onRemove }: { items: ToLearn[]; onRemove: (id: string) => void }) {
  const [skillFilter, setSkillFilter] = useState<string>("all");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  if (!items.length) return null;
  const PER = 8;
  const skills = [...new Set(items.map((t) => t.skill))];
  const shown = items.filter((t) => skillFilter === "all" || t.skill === skillFilter);
  const pages = Math.max(1, Math.ceil(shown.length / PER));
  const slice = shown.slice(page * PER, page * PER + PER);
  return (
    <Panel className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <p className="font-semibold flex items-center gap-2">
          <GraduationCap className="w-4 h-4" /> To learn later ({items.length})
        </p>
        <select
          value={skillFilter}
          onChange={(e) => {
            setSkillFilter(e.target.value);
            setPage(0);
          }}
          className="rounded-lg border border-border bg-background px-2 py-1 text-sm"
        >
          <option value="all">All skills</option>
          {skills.map((k) => (
            <option key={k} value={k}>
              {SKILL_BY_ID[k].label}
            </option>
          ))}
        </select>
      </div>
      <p className="text-xs text-muted-foreground mb-3">Questions you skipped as not taught yet. They didn&apos;t count against your score.</p>
      <div className="divide-y divide-border">
        {slice.map((t) => (
          <div key={t.id} className="py-2.5">
            <div className="flex items-center justify-between gap-3">
              <button onClick={() => setOpen(open === t.id ? null : t.id)} className="text-left min-w-0">
                <p className="font-medium">{t.topic}</p>
                <p className="text-xs text-muted-foreground">
                  {SKILL_BY_ID[t.skill].label} · {new Date(t.createdAt).toLocaleDateString()}
                </p>
              </button>
              <button onClick={() => onRemove(t.id)} className="text-xs text-muted-foreground hover:text-foreground shrink-0">
                Learned it
              </button>
            </div>
            {open === t.id && (
              <div className="mt-2 rounded-xl bg-muted/30 p-3 text-sm space-y-2">
                {t.passage && <p className="whitespace-pre-line">{t.passage}</p>}
                <p className="font-medium">{t.question}</p>
              </div>
            )}
          </div>
        ))}
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm mt-3">
          <GhostButton onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}>
            Prev
          </GhostButton>
          <span className="text-muted-foreground">
            {page + 1} / {pages}
          </span>
          <GhostButton onClick={() => setPage((p) => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1}>
            Next
          </GhostButton>
        </div>
      )}
    </Panel>
  );
}

/** Where the passage comes from: title, author and source, or a plain AI-written label. */
function PassageCredit({ q }: { q: LevelQuestion }) {
  const s = q.source;
  if (!s) {
    return (
      <p className="mt-3 pt-3 border-t border-border text-xs text-muted-foreground">
        {q.aiWritten ? "Practice passage written by AI, not from a published source." : null}
      </p>
    );
  }
  const where = [s.name, s.date?.slice(0, 4)].filter(Boolean).join(", ");
  return (
    <p data-capture-source={s.title} className="mt-3 pt-3 border-t border-border text-xs text-muted-foreground">
      From <i className="text-foreground/80">{s.title}</i>
      {s.author ? ` by ${s.author}` : ""}
      {where ? ` · ${where}` : ""}
      {s.url && (
        <>
          {" · "}
          <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
            {s.kind === "test" ? "About the questions" : s.kind === "paper" ? "Read the paper" : s.kind === "book" ? "Read the book free" : "Read the full article"}
          </a>
        </>
      )}
      {s.note && <span className="block mt-1">{s.note}</span>}
    </p>
  );
}

function QuestionCard({
  q,
  picked,
  onPick,
}: {
  q: LevelQuestion;
  picked: number | null;
  /** Called when you check your answer, not when you first tap one. */
  onPick: (i: number) => void;
}) {
  const { chosen, choose, check } = useAnswerPick(q, picked !== null, onPick);
  return (
    <div className="space-y-4">
      {q.passage && (
        <div className="bg-muted/30 rounded-xl p-4">
          {/* Test passages are long and shared by several questions: they scroll in place, so your spot is kept. */}
          <p
            key={q.test ? q.source?.title : q.question}
            tabIndex={q.test ? 0 : undefined}
            className={cn("reading whitespace-pre-line", q.test && "max-h-[55vh] overflow-y-auto pr-2")}
          >
            {q.passage}
          </p>
          <PassageCredit q={q} />
          {q.test && <p className="mt-1 text-xs text-muted-foreground">{q.test.note}</p>}
        </div>
      )}
      <p className="reading-sm font-medium whitespace-pre-line">{q.question.replace(/\*\*(.+?)\*\*/g, "“$1”")}</p>
      <div className="space-y-2">
        {q.choices.map((c, i) => (
          <button
            key={i}
            disabled={picked !== null}
            aria-pressed={chosen === i}
            onClick={() => choose(i)}
            className={cn(
              "w-full text-left rounded-xl border px-4 py-3 reading-sm transition-colors",
              picked === null && (chosen === i ? "border-primary bg-primary/10" : "border-border hover:bg-accent"),
              picked !== null && i === q.answer && "border-emerald-500 bg-emerald-500/10",
              picked !== null && i === picked && i !== q.answer && "border-red-500 bg-red-500/10",
              picked !== null && i !== q.answer && i !== picked && "border-border opacity-60"
            )}
          >
            <span className="font-mono text-xs text-muted-foreground mr-2">{"ABCD"[i]}</span>
            {c}
          </button>
        ))}
      </div>
      {picked === null && (
        <PrimaryButton disabled={chosen === null} onClick={check}>
          Check
        </PrimaryButton>
      )}
      {picked !== null && (
        <div className="text-sm text-muted-foreground space-y-1">
          {q.test && (
            <p className="font-medium text-foreground">
              {q.test.result} {q.test.skill ? `It counts toward ${SKILL_BY_ID[q.test.skill].label}.` : "It doesn't change your score."}
            </p>
          )}
          <p>{q.explanation}</p>
          {q.map && <ArgumentParts map={q.map} />}
        </div>
      )}
    </div>
  );
}

// ── Practice: unlimited questions at your level ──

/** Practice never ends by itself, so after this many answers it offers the next task on today's list. */
const ENOUGH_FOR_TODAY = 5;

function Practice({
  skill,
  start,
  timed,
  exitLabel,
  onExit,
}: {
  skill: LevelSkillId;
  start?: SkillState;
  /** Recent answers with their times, for reasoning skills. */
  timed?: TimedAnswer[];
  exitLabel: string;
  onExit: () => void;
}) {
  const def = SKILL_BY_ID[skill];
  const [score, setScore] = useState(start?.score ?? 0);
  const [delta, setDelta] = useState<number | null>(null);
  const [streak, setStreak] = useState(0);
  const [queue, setQueue] = useState<LevelQuestion[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [session, setSession] = useState({ answered: 0, correct: 0 });
  const [error, setError] = useState<string | null>(null);
  const fetching = useRef(false);
  const batches = useRef(0);
  const [loading, setLoading] = useState(false);
  const [skipped, setSkipped] = useState(0);

  const refill = useCallback(async () => {
    if (fetching.current) return;
    fetching.current = true;
    setLoading(true);
    try {
      const d = await api<{ questions: LevelQuestion[] }>("/api/levels", {
        action: "questions",
        skill,
        // Once a visit, after a warm-up batch, a real test passage can come next.
        real: batches.current === 1,
      });
      batches.current += 1;
      setQueue((q) => [...q, ...d.questions]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't get questions");
    } finally {
      fetching.current = false;
      setLoading(false);
    }
  }, [skill]);

  useEffect(() => {
    refill();
  }, [refill]);

  const q = queue[0];

  // Reasoning is timed quietly; a time to aim for shows only once accuracy holds.
  const reasons = isReasoning(skill);
  const [recent, setRecent] = useState<TimedAnswer[]>(timed ?? []);
  const [took, setTook] = useState<number | null>(null);
  const shownAt = useRef<number | null>(null);
  useEffect(() => {
    shownAt.current = q ? Date.now() : null;
  }, [q]);
  const words = q ? wordCount([q.passage ?? "", q.question, ...q.choices].join(" ")) : 0;
  const aim = reasons && q && !q.test ? targetSeconds(recent, q.difficulty, words) : null;

  // An answer is saved when you move on, so "Haven't learned this yet" can still take it back.
  function pick(i: number) {
    if (!q) return;
    setPicked(i);
    setTook(shownAt.current ? Math.round((Date.now() - shownAt.current) / 1000) : null);
    // Real test questions may score a different skill than the one on screen, or none.
    setDelta(q.test && q.test.skill !== skill ? null : nextScore(score, i === q.answer) - score);
  }

  async function commit() {
    if (!q || picked === null) return;
    const correct = picked === q.answer;
    setSession((s) => ({ answered: s.answered + 1, correct: s.correct + (correct ? 1 : 0) }));
    setStreak((s) => (correct ? s + 1 : 0));
    try {
      if (q.test) {
        const { state } = await api<{ state: SkillState | null }>("/api/levels", { action: "test-answer", id: q.test.id, choice: picked });
        if (state?.skill === skill) setScore(state.score);
        return;
      }
      const timing = { words, seconds: took, difficulty: q.difficulty };
      if (reasons) setRecent((r) => [...r, { ok: correct, ...timing }]);
      const st = await api<SkillState>("/api/levels", {
        action: "answer",
        skill,
        correct,
        stem: q.question,
        practice: true,
        ...(reasons ? { ...timing, field: q.field } : {}),
      });
      setScore(st.score);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save your answer");
    }
  }

  function advance() {
    setPicked(null);
    setDelta(null);
    setTook(null);
    setQueue((qs) => qs.slice(1));
    // Questions are made at your current level, so fetch the next batch near the end.
    if (queue.length <= 2) refill();
  }

  function next() {
    void commit();
    advance();
  }

  function skipTest() {
    const rest = queue.filter((x) => !x.test);
    setQueue(rest);
    if (rest.length <= 1) refill();
  }

  function notLearned() {
    if (!q) return;
    setSkipped((n) => n + 1);
    api("/api/levels", { action: "to-learn", skill, question: q.question, passage: q.passage, answer: q.choices[q.answer] }).catch(() =>
      setError("Couldn't save that topic")
    );
    advance();
  }

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <button
        onClick={async () => {
          await commit();
          onExit();
        }}
        className="text-sm text-muted-foreground hover:text-foreground mb-3"
      >
        ← {exitLabel}
      </button>
      <div className="flex items-end justify-between mb-2">
        <div>
          <h1 className="text-2xl font-bold">{def.label}</h1>
          <p className="text-sm text-muted-foreground">{def.blurb}</p>
          <StudyLinks skill={skill} />
        </div>
        <div className="text-right">
          <p className="text-xs text-muted-foreground">Score</p>
          <p className={cn("text-3xl font-bold", score >= CHALLENGE_ZONE && "text-orange-400")}>
            {score}
            {delta !== null && delta !== 0 && (
              <span className={cn("text-sm ml-1", delta > 0 ? "text-emerald-500" : "text-red-500")}>
                {delta > 0 ? `+${delta}` : delta}
              </span>
            )}
          </p>
        </div>
      </div>
      <ScoreBar score={score} />
      <p className="text-xs text-muted-foreground mt-1 mb-5 flex items-center gap-3">
        <span>Level {difficultyFor(score)} questions</span>
        {score >= CHALLENGE_ZONE && score < MASTERED && <span className="text-orange-400">Challenge zone: misses cost more</span>}
        {streak >= 3 && (
          <span className="text-orange-400 flex items-center gap-1">
            <Flame className="w-3 h-3" /> {streak} in a row
          </span>
        )}
        <span className="ml-auto">
          This session: {session.correct}/{session.answered}
          {skipped > 0 && ` · ${skipped} saved for later`}
        </span>
      </p>

      <ErrorBox message={error} />
      {score >= MASTERED && picked === null && (
        <Panel className="mb-4 border-amber-400/40">
          <p className="font-semibold text-amber-400">★ Mastered</p>
          <p className="text-sm text-muted-foreground">Keep practicing to stay sharp, or pick another skill.</p>
        </Panel>
      )}

      <Panel>
        {!q && !loading ? (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">No questions came back that time.</p>
            <PrimaryButton
              onClick={() => {
                setError(null);
                refill();
              }}
            >
              Try again
            </PrimaryButton>
          </div>
        ) : !q ? (
          <p className="text-sm text-muted-foreground">Writing questions at your level…</p>
        ) : (
          <>
            {q.test && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm">
                <p>
                  <span className="font-medium">{q.test.kind}</span>{" "}
                  <span className="text-muted-foreground">
                    · question {q.test.number} of {q.test.of}
                    {q.test.scored && " · scroll inside the box to read it all"}
                  </span>
                </p>
                {picked === null && (
                  <button onClick={skipTest} className="text-muted-foreground hover:text-foreground underline">
                    Save for another day
                  </button>
                )}
              </div>
            )}
            {aim !== null && picked === null && (
              <p className="mb-3 text-sm text-muted-foreground">
                Your accuracy is holding, so now for speed: aim for about <span className="font-medium text-foreground">{fmt(aim)}</span>. Going over costs
                nothing.
              </p>
            )}
            <QuestionCard q={q} picked={picked} onPick={pick} />
            {aim !== null && picked !== null && took !== null && (
              <p className="mt-3 text-sm text-muted-foreground">
                {fmt(took)}, aiming for {fmt(aim)}.{" "}
                {picked !== q.answer ? "Getting it right comes first, so take the time you need." : took <= aim ? "Right and on pace." : "Right, a little over."}
              </p>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {picked !== null && (
                <PrimaryButton onClick={next} disabled={queue.length <= 1 && loading}>
                  Next <ChevronRight className="w-4 h-4" />
                </PrimaryButton>
              )}
              {!q.test && (picked === null || picked !== q.answer) && <NotLearnedButton onClick={notLearned} />}
            </div>
          </>
        )}
      </Panel>
      {session.answered >= ENOUGH_FOR_TODAY && <NextOnToday current="level" onLeave={() => void commit()} className="mt-4" />}
    </div>
  );
}

// ── Placement: one easier and one harder question per skill ──

interface PlacementSet {
  skill: LevelSkillId;
  easy: LevelQuestion;
  hard: LevelQuestion;
}

function Placement({ area, onExit, onDone }: { area: AreaId; onExit: () => void; onDone: () => void }) {
  const [sets, setSets] = useState<PlacementSet[] | null>(null);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  // null = "Haven't learned this yet" (left out of the placement score).
  const [answers, setAnswers] = useState<(boolean | null)[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api<{ sets: PlacementSet[] }>("/api/levels", { action: "placement", area })
      .then((d) => {
        setSets(d.sets);
        setFailed(!d.sets.length);
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : "Couldn't build the placement test");
        setFailed(true);
      });
  }, [area, attempt]);

  const retry = () => {
    setError(null);
    setFailed(false);
    setSets(null);
    setI(0);
    setAnswers([]);
    setAttempt((a) => a + 1);
  };

  const items = (sets ?? []).flatMap((s) => [
    { skill: s.skill, q: s.easy },
    { skill: s.skill, q: s.hard },
  ]);
  const item = items[i];
  const label = AREAS.find((a) => a.id === area)?.label;

  async function finish(all: (boolean | null)[]) {
    setSaving(true);
    try {
      // A skipped question takes the other one's result; skip both and the skill stays unplaced.
      const results = (sets ?? []).flatMap((s, k) => {
        const easy = all[k * 2];
        const hard = all[k * 2 + 1];
        if (easy === null && hard === null) return [];
        return [{ skill: s.skill, easy: easy ?? hard ?? false, hard: hard ?? easy ?? false }];
      });
      await api("/api/levels", { action: "placed", results });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save placement");
      setSaving(false);
    }
  }

  function record(result: boolean | null) {
    const all = [...answers, result];
    setAnswers(all);
    setPicked(null);
    if (i + 1 >= items.length) finish(all);
    else setI(i + 1);
  }

  function next() {
    record(picked === item.q.answer);
  }

  function notLearned() {
    api("/api/levels", { action: "to-learn", skill: item.skill, question: item.q.question, passage: item.q.passage, answer: item.q.choices[item.q.answer] }).catch(() =>
      setError("Couldn't save that topic")
    );
    record(null);
  }

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <button onClick={onExit} className="text-sm text-muted-foreground hover:text-foreground mb-3">
        ← Level Up
      </button>
      <h1 className="text-2xl font-bold">Placement: {label}</h1>
      <p className="text-sm text-muted-foreground mb-5">
        Two questions per skill, one easier and one harder. Two questions can be luck, so everyone starts at Genin or below and earns the rest in practice.
      </p>
      <ErrorBox message={error} />
      <Panel>
        {failed ? (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">No questions came back that time.</p>
            <PrimaryButton onClick={retry}>Try again</PrimaryButton>
          </div>
        ) : !sets ? (
          <p className="text-sm text-muted-foreground">Building your placement test… (about 20 seconds)</p>
        ) : !item ? (
          <p className="text-sm text-muted-foreground">{saving ? "Saving your starting levels…" : "No questions came back. Try again."}</p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground mb-3">
              {i + 1} of {items.length} · {SKILL_BY_ID[item.skill].label}
            </p>
            <QuestionCard q={item.q} picked={picked} onPick={setPicked} />
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {picked !== null && (
                <>
                  {picked === item.q.answer ? <CheckCircle2 className="w-5 h-5 text-emerald-500" /> : <XCircle className="w-5 h-5 text-red-500" />}
                  <PrimaryButton loading={saving} onClick={next}>
                    {i + 1 >= items.length ? "See my levels" : "Next"}
                  </PrimaryButton>
                </>
              )}
              {!saving && (picked === null || picked !== item.q.answer) && <NotLearnedButton onClick={notLearned} />}
            </div>
          </>
        )}
      </Panel>
    </div>
  );
}
