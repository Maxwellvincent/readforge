// The ordered steps of "Today's training". Pure, so the dashboard and the "what's next" card
// at the end of each task always agree on what's done and what comes next.
import type { LevelFocus } from "@/lib/levels/focus";
import type { TodayData } from "./today";

export type PlanMinutes = 30 | 60;
export type StepKey = "reviews" | "lecture" | "level" | "vignette" | "reading";

export interface PlanInput extends Pick<LevelFocus, "weakest" | "weakestSkill" | "practicedAt" | "reasoning"> {
  data: TodayData;
}

export interface Step {
  key: StepKey;
  label: string;
  why: string;
  minutes: number;
  href: string;
  done: boolean;
}

const LENGTH_KEY = "readforge:plan-minutes";
export const readPlanMinutes = (): PlanMinutes => (localStorage.getItem(LENGTH_KEY) === "60" ? 60 : 30);
export const savePlanMinutes = (m: PlanMinutes) => localStorage.setItem(LENGTH_KEY, String(m));

/** Marks a link as opened from today's list, so the page it opens can lead back to it. */
export function withToday(href: string): string {
  return `${href}${href.includes("?") ? "&" : "?"}from=today`;
}

function localDay(d: Date) {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/** `now` is null until the browser has loaded: "today" is decided in your time zone, not the server's. */
export function planSteps({ data, weakest, weakestSkill, practicedAt, reasoning }: PlanInput, minutes: PlanMinutes, now: Date | null): Step[] {
  const did = (times: string[]) => !!now && times.some((t) => localDay(new Date(t)) === localDay(now));
  const { recall, words, roots } = data.due;
  const count = (n: number, one: string) => (n ? [`${n} ${one}${n === 1 ? "" : "s"}`] : []);
  const dueParts = [...count(recall, "memory check"), ...count(words, "word"), ...count(roots, "root")];
  // Alternate the 10-minute slot day by day in the 30-minute plan.
  const evenDay = (now ?? new Date()).getDate() % 2 === 0;

  const reviews: Step = {
    key: "reviews",
    label: "Due reviews",
    why: dueParts.length ? `${dueParts.join(", ")} due. Spaced reviews only work if you do them on the day.` : "Nothing due right now.",
    minutes: 5,
    // Words and roots run as one sitting in the Word Bank; memory checks have their own page and come first.
    href: recall ? "/train/recall" : "/train/words",
    done: !dueParts.length,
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
    minutes: 10,
    done: did(practicedAt),
    ...levelTarget({ weakest, weakestSkill, reasoning }),
  };
  const vignette: Step = {
    key: "vignette",
    label: "Vignette Speed",
    why: "Question first, then what each finding means. Guided at first; the help and then the clock change as you improve.",
    minutes: 10,
    href: "/train/vignette?start=1",
    done: did(data.activity.vignette),
  };
  const reading: Step = {
    key: "reading",
    label: "Read for enjoyment",
    why: "A book from My Books or an article from your interests. Lots of real reading builds comprehension more than any speed drill. Select words you don't know to save them.",
    minutes: 20,
    href: "/books",
    done: did(data.activity.reading),
  };
  return minutes === 30 ? [reviews, lecture, evenDay ? level : vignette] : [reviews, lecture, level, vignette, reading];
}

/** What the Level Up slot opens: reasoning every other turn, otherwise your weakest area. */
function levelTarget({ weakest, weakestSkill, reasoning }: Pick<PlanInput, "weakest" | "weakestSkill" | "reasoning">): Pick<Step, "label" | "why" | "href"> {
  if (weakest && reasoning && "place" in reasoning)
    return {
      label: "Level Up: Reasoning placement",
      why: "Two questions per skill set your starting level in claims, assumptions and what follows.",
      href: "/train/levels?place=reasoning",
    };
  if (weakest && reasoning && "skill" in reasoning)
    return {
      label: `Level Up: ${reasoning.label}`,
      why: `Your lowest reasoning skill (${reasoning.score}/100). Reasoning takes every other turn here.`,
      href: `/train/levels?practice=${reasoning.skill}`,
    };
  return {
    label: weakest ? `Level Up: ${weakest.label}` : "Level Up: take a placement",
    why: weakest ? `Your lowest area (${weakest.score}/100). Practice here moves your rank the most.` : "Sets your starting level in each area.",
    // Straight into practice on your weakest skill, or into placement if you haven't placed yet.
    href: weakestSkill ? `/train/levels?practice=${weakestSkill}` : "/train/levels",
  };
}
