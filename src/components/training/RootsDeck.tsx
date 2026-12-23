"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Search, Sparkles, X } from "lucide-react";
import type { RootEntry } from "@/lib/vocab/roots";
import { ROOT_GROUPS, ROOTS, type RootCard } from "@/lib/vocab/roots-data";
import { GRADE_LABELS, isExtraRoot, type Grade } from "@/lib/vocab/shared";
import { useAnswerPick } from "@/components/quiz/useAnswerPick";
import { cn } from "@/lib/utils";
import { api, ErrorBox, GhostButton, Panel, PrimaryButton } from "./shared";

type View = "quiz" | "browse";
type Status = "any" | "new" | "due" | "learning" | "mastered";
type Kind = "meaning" | "part" | "word";

const PAGE = 24;
const BASIC_GROUPS = new Set(["Core prefixes", "Core suffixes", "Body regions & direction"]);

const shuffle = <T,>(xs: T[]) => xs.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
const isDue = (r: RootEntry, now: number) => !r.mastered && new Date(r.dueAt).getTime() <= now;

export function RootsDeck() {
  const [roots, setRoots] = useState<RootEntry[] | null>(null);
  const [view, setView] = useState<View>("quiz");
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const synced = useRef(false);
  /** Graded since the last load, so the counts keep up during a quiz. */
  const [graded, setGraded] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const d = await api<{ roots: RootEntry[] }>("/api/vocab/roots");
      setRoots(d.roots);
      setGraded([]);
      setNow(Date.now());
      // First visit: pull in the roots from words already in your bank.
      if (!d.roots.length && !synced.current) {
        synced.current = true;
        await api("/api/vocab/roots", { action: "sync" });
        const again = await api<{ roots: RootEntry[] }>("/api/vocab/roots");
        setRoots(again.roots);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your roots");
      setRoots([]);
    }
  }, []);

  useEffect(() => {
    void load(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [load]);

  const byId = useMemo(() => new Map((roots ?? []).map((r) => [r.id, r])), [roots]);
  const due = useMemo(() => (roots ?? []).filter((r) => isDue(r, now)), [roots, now]);
  const left = due.filter((r) => !graded.includes(r.id));
  // Roots you chose to start today are extra: they're in this quiz but not in today's due reviews.
  const extraLeft = left.filter((r) => isExtraRoot(r, now)).length;
  const mastered = (roots ?? []).filter((r) => r.mastered).length;
  const fresh = ROOTS.filter((r) => !byId.has(r.id));

  async function learn(ids: string[]) {
    try {
      await api("/api/vocab/roots", { action: "start", ids });
      await load();
      setView("quiz");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't start those roots");
    }
  }

  if (roots === null) return <p className="text-sm text-muted-foreground">Loading…</p>;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
        <Mini label="Due" value={left.length - extraLeft} />
        <Mini label="New today" value={extraLeft} />
        <Mini label="Learning" value={roots.length - mastered} />
        <Mini label="Mastered" value={mastered} />
        <Mini label="Not started" value={fresh.length} />
      </div>

      <div className="flex gap-1 border border-border rounded-xl p-1 text-sm w-fit">
        {(
          [
            ["quiz", `Quiz${left.length ? ` (${left.length})` : ""}`],
            ["browse", "Browse all"],
          ] as [View, string][]
        ).map(([v, label]) => (
          <button
            key={v}
            onClick={() => setView(v)}
            className={cn("px-3 py-1.5 rounded-lg", view === v ? "bg-violet-500/15 text-violet-500" : "text-muted-foreground")}
          >
            {label}
          </button>
        ))}
      </div>

      <ErrorBox message={error} />

      {view === "quiz" ? (
        due.length ? (
          <RootQuiz key={due.map((r) => r.id).join()} cards={due} onDone={load} onGraded={(id) => setGraded((xs) => [...xs, id])} />
        ) : (
          <Panel className="text-center space-y-3">
            <p className="font-semibold">Nothing due right now</p>
            <p className="text-sm text-muted-foreground">
              FSRS will bring roots back just before you&apos;d forget them. Roots from words you add join automatically.
            </p>
            {fresh.length > 0 && (
              <PrimaryButton onClick={() => learn(fresh.slice(0, 10).map((r) => r.id))}>
                <Sparkles className="w-4 h-4" /> Learn 10 new roots
              </PrimaryButton>
            )}
          </Panel>
        )
      ) : (
        <RootBrowser roots={roots} now={now} onLearn={learn} />
      )}
    </div>
  );
}

function Mini({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border bg-card py-2">
      <p className="text-lg font-bold">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

// ── Quiz ──

/** `onGraded` runs once a grade is saved; `left` is how many cards remain after it. */
export function RootQuiz({ cards, onDone, onGraded }: { cards: RootEntry[]; onDone: () => void; onGraded: (id: string, left: number) => void }) {
  const [queue] = useState(() => shuffle(cards));
  const [i, setI] = useState(0);
  const [intro, setIntro] = useState(() => queue[0]?.reviews === 0);
  const [picked, setPicked] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [tally, setTally] = useState({ right: 0, total: 0 });
  const card = queue[i];
  const q = useMemo(() => (card ? makeQuestion(card) : null), [card]);
  const { chosen, choose, check } = useAnswerPick(q, picked !== null, submit);

  if (!card || !q) {
    return (
      <Panel className="text-center space-y-3">
        <p className="font-semibold">
          Done: {tally.right}/{tally.total} right
        </p>
        <PrimaryButton onClick={onDone}>Back to the deck</PrimaryButton>
      </Panel>
    );
  }

  function submit(k: number) {
    if (picked !== null || !q) return;
    setPicked(k);
    const correct = k === q.answer;
    setTally((t) => ({ right: t.right + (correct ? 1 : 0), total: t.total + 1 }));
    // Root answers also move your Level Up vocabulary skills.
    void api("/api/levels", {
      action: "answer",
      skill: BASIC_GROUPS.has(card.group) ? "roots_affixes" : "medical_terms",
      correct,
      stem: `Root ${card.part}`,
    }).catch(() => {});
  }

  async function grade(g: Grade) {
    setBusy(true);
    const n = i + 1;
    await api("/api/vocab/roots", { action: "review", id: card.id, grade: g })
      .then(() => onGraded(card.id, queue.length - n))
      .catch(() => {});
    setBusy(false);
    setI(n);
    setPicked(null);
    setIntro(queue[n]?.reviews === 0);
  }

  const right = picked !== null && picked === q.answer;

  return (
    <Panel className="space-y-4">
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>
          {card.group}
          {card.custom && " · from your words"}
        </span>
        <span>
          {i + 1} / {queue.length}
        </span>
      </div>

      {intro ? (
        <div className="space-y-3">
          <p className="text-xs uppercase tracking-wide text-violet-500 font-medium">New {card.kind}</p>
          <RootFace card={card} />
          <PrimaryButton onClick={() => setIntro(false)}>Got it, quiz me</PrimaryButton>
        </div>
      ) : (
        <>
          <div>
            <p className="text-sm text-muted-foreground mb-1">{q.prompt}</p>
            <p className="text-2xl font-semibold">{q.focus}</p>
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            {q.choices.map((c, k) => (
              <button
                key={k}
                disabled={picked !== null}
                aria-pressed={chosen === k}
                onClick={() => choose(k)}
                className={cn(
                  "text-left px-4 py-3 rounded-xl border text-sm",
                  picked === null && (chosen === k ? "border-violet-500 bg-violet-500/10" : "border-border hover:border-violet-400/60"),
                  picked !== null && k === q.answer && "border-emerald-500 text-emerald-600",
                  picked === k && k !== q.answer && "border-rose-500 text-rose-600",
                  picked !== null && k !== q.answer && picked !== k && "border-border opacity-60",
                )}
              >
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
            <div className="space-y-3 border-t border-border pt-3">
              <p className={cn("text-sm font-semibold flex items-center gap-1", right ? "text-emerald-600" : "text-rose-600")}>
                {right ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />} {right ? "Right" : "Not quite"}
              </p>
              <RootFace card={card} />
              {right ? (
                <div className="flex gap-2">
                  {([2, 3, 4] as Grade[]).map((g) => (
                    <button
                      key={g}
                      disabled={busy}
                      onClick={() => grade(g)}
                      className={cn(
                        "flex-1 py-2 rounded-xl border text-sm",
                        g === 3 ? "bg-primary text-primary-foreground border-primary" : "border-border",
                      )}
                    >
                      {GRADE_LABELS[g]}
                    </button>
                  ))}
                </div>
              ) : (
                <PrimaryButton loading={busy} onClick={() => grade(1)}>
                  Next (comes back tomorrow)
                </PrimaryButton>
              )}
            </div>
          )}
        </>
      )}
    </Panel>
  );
}

function RootFace({ card }: { card: RootEntry | RootCard }) {
  const fromWords = "fromWords" in card ? card.fromWords : [];
  return (
    <div className="rounded-xl bg-violet-500/5 border border-violet-500/20 p-4 space-y-1">
      <p>
        <span className="text-lg font-semibold">{card.part}</span>{" "}
        <span className="text-sm">= {card.meaning}</span>{" "}
        <span className="text-xs text-muted-foreground">· {card.origin}</span>
      </p>
      <p className="text-xs text-muted-foreground">e.g. {card.examples.join(", ")}</p>
      {fromWords.length > 0 && <p className="text-xs text-violet-600">In your words: {fromWords.join(", ")}</p>}
    </div>
  );
}

/** Rotate the angle: part → meaning, meaning → part, or decode a real word. */
function makeQuestion(card: RootEntry) {
  const kinds: Kind[] = ["meaning", "word", "part"];
  let kind = kinds[card.reviews % kinds.length];
  const word = [...(card.fromWords ?? []), ...card.examples][Math.floor(Math.random() * (card.examples.length + (card.fromWords?.length ?? 0)))];
  if (kind === "word" && !word) kind = "meaning";
  const pool = ROOTS.filter((r) => r.id !== card.id && r.meaning !== card.meaning);
  const same = pool.filter((r) => r.kind === card.kind);
  const others = shuffle(same.length >= 3 ? same : pool).slice(0, 3);
  const field = kind === "part" ? "part" : "meaning";
  const options = shuffle([card, ...others]);
  return {
    prompt:
      kind === "meaning"
        ? `What does this ${card.kind} mean?`
        : kind === "part"
          ? `Which ${card.kind} means “${card.meaning}”?`
          : `In “${word}”, what does ${card.part} mean?`,
    focus: kind === "part" ? card.meaning : kind === "word" ? word : card.part,
    choices: options.map((o) => o[field]),
    answer: options.indexOf(card),
  };
}

// ── Browse ──

function RootBrowser({ roots, now, onLearn }: { roots: RootEntry[]; now: number; onLearn: (ids: string[]) => void }) {
  const [group, setGroup] = useState<string>("all");
  const [status, setStatus] = useState<Status>("any");
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);

  const mine = useMemo(() => new Map(roots.map((r) => [r.id, r])), [roots]);
  const all: (RootCard | RootEntry)[] = useMemo(() => [...ROOTS.map((r) => mine.get(r.id) ?? r), ...roots.filter((r) => r.custom)], [roots, mine]);

  const statusOf = (r: RootCard | RootEntry): Exclude<Status, "any"> => {
    const m = mine.get(r.id);
    if (!m) return "new";
    if (m.mastered) return "mastered";
    return isDue(m, now) ? "due" : "learning";
  };

  const inGroup = (r: RootCard | RootEntry) =>
    group === "all" || (group === "mine" ? (mine.get(r.id)?.fromWords?.length ?? 0) > 0 || ("custom" in r && r.custom) : r.group === group);
  const needle = q.trim().toLowerCase();
  const list = all.filter(
    (r) =>
      inGroup(r) &&
      (status === "any" || statusOf(r) === status) &&
      (!needle || `${r.part} ${r.meaning} ${r.examples.join(" ")}`.toLowerCase().includes(needle)),
  );
  const newHere = list.filter((r) => !mine.has(r.id));
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setShown(PAGE);
  };

  const chips: [string, string][] = [
    ["all", "All"],
    ["mine", "From your words"],
    ...ROOT_GROUPS.map((g) => [g, g] as [string, string]),
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {chips.map(([id, label]) => (
          <button
            key={id}
            onClick={() => reset(setGroup)(id)}
            className={cn(
              "text-xs px-2.5 py-1 rounded-full border",
              group === id ? "bg-violet-500/15 border-violet-400/50 text-violet-600" : "border-border text-muted-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <div className="flex-1 flex items-center gap-2 rounded-xl border border-border bg-background px-3">
          <Search className="w-4 h-4 text-muted-foreground" />
          <input value={q} onChange={(e) => reset(setQ)(e.target.value)} placeholder="Search parts, meanings, examples" className="flex-1 py-2 text-sm bg-transparent outline-none" />
        </div>
        <select value={status} onChange={(e) => reset(setStatus)(e.target.value as Status)} className="rounded-xl border border-border bg-background px-2 text-sm">
          <option value="any">Any status</option>
          <option value="new">Not started</option>
          <option value="due">Due now</option>
          <option value="learning">Learning</option>
          <option value="mastered">Mastered</option>
        </select>
      </div>

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{list.length} roots</span>
        {newHere.length > 0 && (
          <GhostButton onClick={() => onLearn(newHere.slice(0, 10).map((r) => r.id))}>
            <Sparkles className="w-3.5 h-3.5" /> Learn {Math.min(10, newHere.length)} from this list
          </GhostButton>
        )}
      </div>

      <div className="grid sm:grid-cols-2 gap-2">
        {list.slice(0, shown).map((r) => {
          const st = statusOf(r);
          return (
            <div key={r.id} className="rounded-xl border border-border bg-card p-3">
              <div className="flex items-start justify-between gap-2">
                <p>
                  <span className="font-semibold">{r.part}</span> <span className="text-sm">= {r.meaning}</span>
                </p>
                <span
                  className={cn(
                    "text-xs px-1.5 py-0.5 rounded-full shrink-0",
                    st === "mastered" ? "bg-amber-400/15 text-amber-600" : st === "due" ? "bg-rose-400/15 text-rose-600" : st === "learning" ? "bg-violet-500/15 text-violet-600" : "bg-muted text-muted-foreground",
                  )}
                >
                  {st === "new" ? "not started" : st}
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {r.origin} · e.g. {r.examples.slice(0, 3).join(", ")}
              </p>
              {st === "new" && (
                <button onClick={() => onLearn([r.id])} className="text-xs text-violet-600 mt-1 hover:underline">
                  + Learn this
                </button>
              )}
            </div>
          );
        })}
      </div>
      {shown < list.length && (
        <GhostButton className="w-full justify-center" onClick={() => setShown(shown + PAGE)}>
          Show more ({list.length - shown} left)
        </GhostButton>
      )}
    </div>
  );
}
