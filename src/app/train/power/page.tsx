import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PowerDashboard } from "@/components/training/PowerDashboard";

export const dynamic = "force-dynamic";

export default async function PowerPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data } = await supabase
    .from("skill_attempts")
    .select("skill, mode, domain, score, hints_used, confidence, rereads, seconds, words, error_tags, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .limit(5000);

  return <PowerDashboard attempts={data ?? []} />;
}
