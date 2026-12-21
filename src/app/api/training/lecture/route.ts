import { chunkLecture } from "@/lib/training/ai";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Upload a lecture (PDF or pasted text) and split it into concept sections.
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();

  try {
    const form = await request.formData();
    const file = form.get("file") as File | null;
    const pasted = (form.get("text") as string | null)?.trim() ?? "";

    let text = pasted;
    if (!text && file) {
      if (file.name.toLowerCase().endsWith(".pdf")) {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const pdfParse = require("pdf-parse");
        const data = await pdfParse(Buffer.from(await file.arrayBuffer()));
        text = String(data.text ?? "");
      } else {
        text = await file.text();
      }
    }
    text = text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

    if (text.length < 200) {
      return Response.json(
        { error: "Couldn't get enough text from that file. Try pasting the lecture text instead." },
        { status: 422 }
      );
    }

    const sections = await chunkLecture(text);
    return Response.json({ sections });
  } catch (err) {
    return serverError(err, "Lecture chunk error");
  }
}
