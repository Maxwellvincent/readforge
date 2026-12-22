import { extractPdfText } from "@/lib/pdf";
import { chunkLecture, chunkSlides } from "@/lib/training/ai";
import { slideWords } from "@/lib/training/slides";
import { readSlides } from "@/lib/training/slides-pdf";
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
        // Slides: keep each slide's title and bullets, and remember which slides have pictures.
        const buf = await file.arrayBuffer();
        const slides = await readSlides(buf.slice(0)).catch(() => null);
        if (slides && slides.reduce((n, s) => n + slideWords(s), 0) >= 40) {
          const sections = await chunkSlides(slides);
          if (sections.length) return Response.json({ sections, slideCount: slides.length });
        }
        text = await extractPdfText(buf);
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
