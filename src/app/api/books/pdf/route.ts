import { extractPdfText } from "@/lib/pdf";
import { chaptersFromPlainText } from "@/lib/books/chapters";
import { requireUser, serverError, unauthorized } from "@/lib/training/server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// PDFs are parsed on the server and returned as chapters; the browser then
// saves them through /api/books like an EPUB. Uploads are capped at ~4 MB by Vercel.
export async function POST(request: Request) {
  const { user } = await requireUser();
  if (!user) return unauthorized();
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ error: "No file" }, { status: 400 });
    let text: string;
    if (file.name.toLowerCase().endsWith(".pdf")) {
      text = await extractPdfText(await file.arrayBuffer());
    } else {
      text = await file.text();
    }
    const chapters = chaptersFromPlainText(text);
    if (chapters.length === 0) return Response.json({ error: "No text found. Scanned PDFs need OCR first." }, { status: 422 });
    return Response.json({ title: file.name.replace(/\.[^.]+$/, ""), chapters });
  } catch (err) {
    return serverError(err, "PDF book error");
  }
}
