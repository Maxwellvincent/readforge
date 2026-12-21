import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/firebase/session";
import { listAttempts } from "@/lib/training/store";
import { PowerDashboard } from "@/components/training/PowerDashboard";

export const dynamic = "force-dynamic";

export default async function PowerPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const attempts = await listAttempts(user.uid, 5000);
  return <PowerDashboard attempts={attempts} />;
}
