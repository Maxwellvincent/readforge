// Scoring for lecture recaps and memory checks.
//
// The score covers the big ideas and how they connect. Small facts are listed on their own and never
// lower it, and ideas you already explained from memory in an earlier step count without repeating them.
// Which ideas are "big" is the AI's estimate of what matters in the text, not a list of exam content.
import type { IdeaUnit } from "./passages";

export type UnitStatus = "hit" | "partial" | "miss" | "wrong";
export type Importance = "big" | "detail";

export interface RecapUnit extends IdeaUnit {
  importance: Importance;
  /** A question that points at the idea without giving it away. */
  ask: string;
}

export interface RecapRow {
  id: string;
  text: string;
  importance: Importance;
  status: UnitStatus;
  note: string;
  /** Credited from an earlier step. */
  earlier: boolean;
}

/** Bump when recap scoring changes, so the dashboard never compares scores from different rules. */
export const RECAP_RULE = 2;
const RECAP_SKILLS = new Set(["reconstruction", "delayed_recall", "long_recall"]);
export const ruleFor = (skill: string) => (RECAP_SKILLS.has(skill) ? RECAP_RULE : 1);

const MAX_BIG = 5;
const STATUSES = new Set<unknown>(["hit", "partial", "miss", "wrong"]);
const POINTS: Record<UnitStatus, number> = { hit: 1, partial: 0.5, miss: 0, wrong: 0 };

const DEFAULT_ASK: Record<IdeaUnit["kind"], string> = {
  main: "What is the main point of this section?",
  cause: "What leads to what here, and why?",
  fact: "What else does this section say?",
};

/**
 * Clean idea units from the AI, or saved before importance existed: then the main point and the
 * cause-and-effect links are the big ideas, and plain facts are details. There is always one big idea.
 */
export function recapUnits(raw: unknown): RecapUnit[] {
  const seen = new Set<string>();
  const units = (Array.isArray(raw) ? raw : []).flatMap((x, i): RecapUnit[] => {
    const u = (x ?? {}) as Record<string, unknown>;
    const text = String(u.text ?? "").trim();
    const id = String(u.id ?? `u${i + 1}`);
    if (!text || seen.has(id)) return [];
    seen.add(id);
    const kind = u.kind === "main" || u.kind === "cause" ? u.kind : "fact";
    const importance = u.importance === "big" || u.importance === "detail" ? u.importance : kind === "fact" ? "detail" : "big";
    return [{ id, text, kind, importance, ask: String(u.ask ?? "").trim() || DEFAULT_ASK[kind] }];
  });
  if (units.length && !units.some((u) => u.importance === "big")) {
    (units.find((u) => u.kind === "main") ?? units[0]).importance = "big";
  }
  let big = 0;
  return units.map((u) => (u.importance === "big" && ++big > MAX_BIG ? { ...u, importance: "detail" } : u));
}

/** Only ids that belong to these units, each once. */
export function knownIds(raw: unknown, units: { id: string }[]): string[] {
  const ok = new Set(units.map((u) => u.id));
  return [...new Set((Array.isArray(raw) ? raw : []).map(String))].filter((id) => ok.has(id));
}

/** What the last step still needs to ask for. */
export function openIdeas(units: RecapUnit[], covered: Iterable<string>) {
  const done = new Set(covered);
  const big = units.filter((u) => u.importance === "big");
  return { explained: big.filter((u) => done.has(u.id)), missing: big.filter((u) => !done.has(u.id)) };
}

/**
 * Combine the AI's reading of this answer with what was explained earlier. Earlier credit stands unless this
 * answer gets the idea wrong: a real mix-up always shows.
 */
export function scoreRecap(
  units: RecapUnit[],
  graded: unknown,
  connection: unknown,
  covered: Iterable<string> = []
): { rows: RecapRow[]; connection: { status: UnitStatus; note: string } | null; score: number } {
  const done = new Set(covered);
  const list = (Array.isArray(graded) ? graded : []) as Record<string, unknown>[];
  const read = (g: Record<string, unknown> | undefined) => ({
    status: (STATUSES.has(g?.status) ? g!.status : "miss") as UnitStatus,
    note: String(g?.note ?? ""),
  });
  const rows = units.map((u): RecapRow => {
    const g = read(list.find((x) => String(x?.id) === u.id));
    const earlier = done.has(u.id) && g.status !== "wrong";
    return { id: u.id, text: u.text, importance: u.importance, note: g.note, earlier, status: earlier ? "hit" : g.status };
  });
  const big = rows.filter((r) => r.importance === "big");
  // One idea on its own has nothing to connect to.
  const link = big.length > 1 ? read((connection ?? undefined) as Record<string, unknown> | undefined) : null;
  const points = [...big.map((r) => r.status), ...(link ? [link.status] : [])].map((s) => POINTS[s]);
  const score = Math.round((points.reduce((a, b) => a + b, 0) / Math.max(1, points.length)) * 100);
  return { rows, connection: link, score };
}

/** Drop scores from an older rule once a skill has newer ones, so a rule change never looks like growth. */
export function newestRuleOnly<T extends { skill: string; rule?: number }>(rows: T[]): T[] {
  const newest = new Map<string, number>();
  for (const r of rows) newest.set(r.skill, Math.max(newest.get(r.skill) ?? 1, r.rule ?? 1));
  return rows.filter((r) => (r.rule ?? 1) === newest.get(r.skill));
}
