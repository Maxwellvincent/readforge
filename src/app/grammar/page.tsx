import { GrammarModuleClient } from "@/components/grammar/GrammarModuleClient";

// Server-rendered with the chosen module, so the lesson shows before any JS runs.
export default async function GrammarPage({ searchParams }: { searchParams: Promise<{ module?: string }> }) {
  const { module } = await searchParams;
  const n = parseInt(module ?? "1", 10);
  return <GrammarModuleClient initialModule={Number.isFinite(n) ? n - 1 : 0} />;
}
