import { redirect } from "next/navigation";
import { DashboardClient } from "@/components/dashboard/DashboardClient";
import { getSessionUser } from "@/lib/firebase/session";
import {
  getProfile,
  listGrammarProgress,
  listWpmTests,
} from "@/lib/db/server";
import { getStates } from "@/lib/levels/store";
import { todayData } from "@/lib/training/today";
import { AREAS, LEVEL_SKILLS } from "@/lib/levels/skills";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const [profile, wpmHistory, grammarProgress, states, today] = await Promise.all([
    getProfile(user.uid),
    listWpmTests(user.uid, 30),
    listGrammarProgress(user.uid),
    getStates(user.uid).catch(() => ({}) as Awaited<ReturnType<typeof getStates>>),
    todayData(user.uid),
  ]);

  // Level Up area scores: the mean of skills you've actually started (placed or answered).
  const areas = AREAS.map((a) => {
    const started = LEVEL_SKILLS.filter((s) => s.area === a.id).map((s) => states[s.id]).filter((s) => s && (s.placed || s.answered > 0));
    return { id: a.id, label: a.label, score: started.length ? Math.round(started.reduce((t, s) => t + s.score, 0) / started.length) : null };
  });

  // The single skill to practise today: the lowest started skill in your lowest area.
  const weakestArea = [...areas].filter((a) => a.score !== null).sort((a, b) => a.score! - b.score!)[0];
  const weakestSkill = weakestArea
    ? LEVEL_SKILLS.filter((s) => s.area === weakestArea.id)
        .map((s) => states[s.id])
        .filter((s) => s && (s.placed || s.answered > 0))
        .sort((a, b) => a.score - b.score)[0]?.skill ?? null
    : null;

  return (
    <DashboardClient
      weakestSkill={weakestSkill}
      profile={profile}
      wpmHistory={wpmHistory}
      grammarProgress={grammarProgress}
      areas={areas}
      today={today}
      // When each skill was last practised, so the plan can tick off Level Up.
      practicedAt={Object.values(states)
        .filter((s) => s.answered > 0)
        .map((s) => s.updatedAt)}
      userName={profile?.fullName ?? user.name ?? user.email ?? ""}
    />
  );
}
