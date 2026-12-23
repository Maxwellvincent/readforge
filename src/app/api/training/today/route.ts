import { levelFocus } from "@/lib/levels/focus";
import { getStates } from "@/lib/levels/store";
import type { PlanInput } from "@/lib/training/plan";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";
import { todayData } from "@/lib/training/today";

export const dynamic = "force-dynamic";

// Where today's list stands right now, for the "what's next" card at the end of a task.
export async function GET() {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const [data, states] = await Promise.all([todayData(user.uid), getStates(user.uid)]);
    const { weakest, weakestSkill, practicedAt, reasoning } = levelFocus(states);
    return Response.json({ data, weakest, weakestSkill, practicedAt, reasoning } satisfies PlanInput);
  } catch (err) {
    return serverError(err, "Today's list error");
  }
}
