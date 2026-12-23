import type { LinkSummary } from "@/lib/levels/hiddenLink";
import { Bar } from "./RealTestCheck";

/** Two choices each, so fewer than this says little. */
const MIN_ANSWERS = 10;

/** You against adults with a college degree, on the same reasoning questions. */
export function GraduateCheck({ check: c }: { check: LinkSummary }) {
  const enough = c.answered >= MIN_ANSWERS;
  const [low, high] = c.typical;
  const usual = low === high ? `${low}` : `${low} to ${high}`;
  return (
    <section className="rounded-xl border border-border p-4 mb-4">
      <h3 className="text-sm font-semibold text-foreground">Your reasoning vs. college graduates</h3>
      {!enough ? (
        <p className="text-sm text-muted-foreground mt-1">
          Every two weeks, five short questions in your Reasoning practice come from a published study. Answer {MIN_ANSWERS - c.answered}{" "}
          {c.answered ? "more " : ""}and your comparison appears here.
        </p>
      ) : (
        <>
          <div className="space-y-2 mt-3">
            <Bar label="You" pct={Math.round((c.right / c.answered) * 100)} fill="bg-[var(--sky-ink)]" />
            <Bar label="College graduates" pct={c.degree} fill="bg-muted-foreground/50" />
          </div>
          <p className="text-sm text-foreground mt-3">
            You got {c.right} of {c.answered}. An average graduate in the study would usually get {usual}
            {c.right > high ? ", so you're above that." : c.right < low ? ", so you're below that." : ", so this is too close to call."}
          </p>
        </>
      )}
      <p className="text-xs text-muted-foreground mt-3">
        On the study&apos;s full 100 questions, degrees made little difference: 80% right with a graduate degree (19 people), 81% with a bachelor&apos;s (78).
        Extensive training in logic stood out at 91%, though that was only 11 people. They were online volunteers reporting their own education, and guessing
        gets 50%.{" "}
        <a href="https://aclanthology.org/N18-1175/" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
          Habernal et al., 2018
        </a>
        . For a full outside test, take a free{" "}
        <a
          href="https://www.lawhub.org/prepare-for-the-lsat/prepare-with-lawhub"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-foreground"
        >
          official LSAT practice test
        </a>{" "}
        now and again in a few months.
      </p>
    </section>
  );
}
