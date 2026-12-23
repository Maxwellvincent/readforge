// Speed on reasoning questions. Accuracy comes first: a time to aim for appears only
// while you're getting most questions right at your current difficulty, and it goes
// away when accuracy drops. Time never changes a score. Client-safe.

export interface TimedAnswer {
  ok: boolean;
  /** Words in the passage, question and choices. */
  words: number;
  /** Seconds from seeing the question to checking an answer; null when it wasn't measured. */
  seconds: number | null;
  difficulty: number;
}

/** The clock needs this many right out of the last LOOK_BACK at the current difficulty. */
export const LOOK_BACK = 10;
export const RIGHT_NEEDED = 8;
/** Aim a little under your own usual time. */
const PUSH = 0.9;
/** Never ask for faster than 240 words a minute, reading and thinking included. */
const FASTEST = 60 / 240;
/** Longer than this means you walked away. */
export const MAX_SECONDS = 600;

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Seconds to aim for on a question of `words` words, or null while accuracy comes first. */
export function targetSeconds(recent: TimedAnswer[], difficulty: number, words: number): number | null {
  const last = recent.filter((a) => a.difficulty === difficulty).slice(-LOOK_BACK);
  if (last.length < LOOK_BACK || last.filter((a) => a.ok).length < RIGHT_NEEDED) return null;
  const usual = median(last.flatMap((a) => (a.ok && a.seconds !== null && a.words > 0 ? [a.seconds / a.words] : [])));
  if (usual === null) return null;
  return Math.max(5, Math.round((Math.max(FASTEST, usual * PUSH) * words) / 5) * 5);
}
