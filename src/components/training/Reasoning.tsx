import type { ArgumentMap } from "@/lib/levels/argument";
import type { ReasoningLog } from "@/lib/levels/reasoningLog";
import { FIELDS } from "@/lib/levels/skills";

/** The argument taken apart: evidence at the bottom, holding up the claim through the unsaid link. */
export function ArgumentParts({ map }: { map: ArgumentMap }) {
  return (
    <figure className="mt-3 rounded-xl border border-border p-4 text-foreground">
      <figcaption className="text-xs text-muted-foreground mb-3">The argument, taken apart</figcaption>
      <Part label="Claim" className="border-2 border-primary/60">
        {map.claim}
      </Part>
      <Stem />
      <Part label="Unsaid link" className="border-2 border-dashed border-orange-400/70">
        {map.gap}
      </Part>
      <Stem />
      <div className="grid gap-2 sm:grid-flow-col sm:auto-cols-fr">
        {map.evidence.map((e, i) => (
          <Part key={i} label="Evidence" className="border border-border bg-muted/30">
            {e}
          </Part>
        ))}
      </div>
    </figure>
  );
}

function Part({ label, className, children }: { label: string; className: string; children: React.ReactNode }) {
  return (
    <div className={`rounded-lg px-3 py-2 ${className}`}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="reading-sm">{children}</p>
    </div>
  );
}

const Stem = () => <div aria-hidden className="mx-auto h-4 w-0 border-l-2 border-border" />;

/** Fewer answers than this in a subject is mostly luck. */
const MIN_FIELD = 10;

/** Whether reasoning holds up when the subject changes. */
export function ReasoningPanel({ log }: { log: ReasoningLog | null }) {
  const rows = FIELDS.map((f) => ({ field: f, ...(log?.fields[f] ?? { answered: 0, correct: 0 }) }));
  return (
    <section className="rounded-2xl border border-border p-4 mb-4">
      <h3 className="font-semibold">Does it carry over?</h3>
      <p className="text-sm text-muted-foreground mt-1">
        Your accuracy in each subject. Similar numbers across the board mean you&apos;re learning to reason, not just learning a topic.
      </p>
      <ul className="mt-3 space-y-2 text-sm">
        {rows.map((r) => {
          const pct = r.answered >= MIN_FIELD ? Math.round((r.correct / r.answered) * 100) : null;
          return (
            <li key={r.field} className="flex items-center gap-3">
              <span className="w-44 shrink-0">{r.field}</span>
              <span className="flex-1 h-2.5 rounded bg-muted overflow-hidden">
                {pct !== null && <span className="block h-full bg-[var(--sky-ink)]" style={{ width: `${pct}%` }} />}
              </span>
              <span className="w-28 shrink-0 text-right text-muted-foreground tabular-nums">
                {pct !== null ? `${pct}% of ${r.answered}` : `${r.answered} of ${MIN_FIELD} needed`}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground mt-3">
        What to expect: students who spent a semester taking arguments apart got about 2.6 more LSAT reasoning questions right, against 0.5 for a comparison
        group (
        <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC6279835/" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
          Cullen et al., 2018
        </a>
        ). Carrying a skill to a new subject is{" "}
        <a href="https://www.aft.org/ae/fall2020/willingham" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
          harder and less certain
        </a>
        , which is why questions keep switching subjects. A time to aim for appears once you get 8 of your last 10 right.
      </p>
    </section>
  );
}
