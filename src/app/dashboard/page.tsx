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
import { levelFocus } from "@/lib/levels/focus";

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

  const { areas, weakest, weakestSkill, practicedAt, reasoning } = levelFocus(states);

  return (
    <DashboardClient
      profile={profile}
      wpmHistory={wpmHistory}
      grammarProgress={grammarProgress}
      areas={areas}
      plan={{ data: today, weakest, weakestSkill, practicedAt, reasoning }}
      userName={profile?.fullName ?? user.name ?? user.email ?? ""}
    />
  );
}
