import {
  buildLadder,
  gradeAnswer,
  gradeCompression,
  gradeMeanings,
  gradeRecall,
  gradeRecap,
  generateVignette,
} from "@/lib/training/ai";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// One endpoint for the training coach. The action picks the task.
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();

  try {
    const body = await request.json();
    switch (body.action) {
      case "gradeRecall":
        return Response.json(await gradeRecall(body));
      case "gradeRecap":
        return Response.json(await gradeRecap(body));
      case "buildLadder":
        return Response.json(await buildLadder(body.section));
      case "gradeAnswer":
        return Response.json(await gradeAnswer(body));
      case "vignette":
        return Response.json(await generateVignette(body));
      case "gradeCompression":
        return Response.json(await gradeCompression(body));
      case "gradeMeanings":
        return Response.json(await gradeMeanings(body));
      default:
        return Response.json({ error: "Unknown action" }, { status: 400 });
    }
  } catch (err) {
    return serverError(err, "Training AI error");
  }
}
