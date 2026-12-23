import type { TestSummary } from "@/lib/levels/realTest";

/** Fewer than this and the comparison is mostly luck. */
const MIN_ANSWERS = 5;

/** You against 12th graders nationwide, on the same real test questions met during practice. */
export function RealTestCheck({ test }: { test: TestSummary }) {
  const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const enough = test.answered >= MIN_ANSWERS;
  const you = enough ? Math.round((test.right / test.answered) * 100) : 0;
  const [low, high] = test.typical;
  const left = test.totalSets - test.sets.length;

  return (
    <section className="rounded-xl border border-border p-4 mb-4">
      <h3 className="text-sm font-semibold text-foreground">You vs. 12th graders nationwide</h3>
      {!enough ? (
        <p className="text-sm text-muted-foreground mt-1">
          Every few weeks, one passage in your reading practice comes from a real national reading test. Answer {MIN_ANSWERS - test.answered}{" "}
          {test.answered ? "more " : ""}of its questions and your comparison appears here.
        </p>
      ) : (
        <>
          <div className="space-y-2 mt-3">
            <Bar label="You" pct={you} fill="bg-[var(--sky-ink)]" />
            <Bar label="12th graders" pct={test.national} fill="bg-muted-foreground/50" />
          </div>
          <p className="text-sm text-foreground mt-3">
            {test.right > high
              ? `You got ${test.right} of ${test.answered}, above the ${low} to ${high} an average 12th grader would usually get.`
              : test.right < low
                ? `You got ${test.right} of ${test.answered}, below the ${low} to ${high} an average 12th grader would usually get.`
                : `You got ${test.right} of ${test.answered}. An average 12th grader would usually get ${low} to ${high}, so this is too close to call.`}
          </p>
          {test.sets.length > 1 && (
            <table className="w-full text-sm mt-3">
              <thead className="text-xs text-muted-foreground text-left">
                <tr>
                  <th className="font-normal py-1">Passage</th>
                  <th className="font-normal py-1 text-right">You</th>
                  <th className="font-normal py-1 text-right">12th graders</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {test.sets.map((s) => (
                  <tr key={s.title}>
                    <td className="py-1.5 pr-2">
                      {s.title} <span className="text-xs text-muted-foreground">{day(s.date)}</span>
                    </td>
                    <td className="py-1.5 text-right tabular-nums whitespace-nowrap">
                      {s.right} of {s.answered}
                    </td>
                    <td className="py-1.5 text-right tabular-nums">{s.national}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="text-xs text-muted-foreground mt-3">
            {left === 0
              ? "You've started every passage we have. "
              : `${left} more ${left === 1 ? "passage" : "passages"} to come${test.nextOn ? `, the next from ${day(test.nextOn)}` : ""}. `}
            This compares you on a few questions; it isn&apos;t an official score or a grade level, and the students took it timed. Source: U.S. Department of
            Education, Institute of Education Sciences, National Center for Education Statistics, National Assessment of Educational Progress (NAEP),{" "}
            {[...new Set(test.sets.map((s) => s.year))].sort().join(" and ")} Reading Assessment.
          </p>
        </>
      )}
    </section>
  );
}

export function Bar({ label, pct, fill }: { label: string; pct: number; fill: string }) {
  return (
    <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-3 gap-y-1 text-sm">
      <span className="sm:w-32 shrink-0 text-muted-foreground">{label}</span>
      <span className="order-last sm:order-none w-full sm:w-auto sm:flex-1 h-2.5">
        <span className={`block h-full rounded-r ${fill}`} style={{ width: `${pct}%` }} />
      </span>
      <span className="sm:w-20 shrink-0 text-right font-medium text-foreground">{pct}% right</span>
    </div>
  );
}
