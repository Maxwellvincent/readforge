// Server only: reads a lecture PDF into slides (see slides.ts for the cleaning rules).
import { CanvasFactory, getData } from "pdf-parse/worker";
import { PDFParse } from "pdf-parse";
import { cleanSlides, layoutLines, type TextItem, type Slide } from "./slides";

PDFParse.setWorker(getData());

interface PdfDoc {
  numPages: number;
  getPage(n: number): Promise<{
    getViewport(o: { scale: number }): { width: number; height: number };
    getTextContent(): Promise<{ items: unknown[] }>;
  }>;
}

export async function readSlides(data: ArrayBuffer | Uint8Array): Promise<Slide[]> {
  const parser = new PDFParse({ data: data instanceof Uint8Array ? data : new Uint8Array(data), CanvasFactory });
  try {
    // Text is rebuilt from each item's position on the slide, so tables read row by row and two-column slides
    // read one column at a time (the PDF's own order often jumps around). Falls back to pdf-parse's text.
    let pages: { n: number; text: string }[] = [];
    try {
      const doc = (await (parser as unknown as { load(): Promise<PdfDoc> }).load()) as PdfDoc;
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        const width = page.getViewport({ scale: 1 }).width;
        const content = await page.getTextContent();
        const items: TextItem[] = content.items.flatMap((raw) => {
          const it = raw as { str?: string; transform?: number[]; width?: number; height?: number };
          if (!it.str?.trim() || !it.transform) return [];
          const size = Math.abs(it.height || it.transform[3] || 10);
          return [{ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width ?? it.str.length * size * 0.5, size }];
        });
        pages.push({ n, text: layoutLines(items, width).join("\n") });
      }
    } catch {
      const text = await parser.getText();
      pages = text.pages.map((p) => ({ n: p.num, text: p.text ?? "" }));
    }
    let images: number[] = [];
    try {
      const im = await parser.getImage({ imageThreshold: 60, imageDataUrl: false, imageBuffer: false });
      for (const p of im.pages) images[p.pageNumber] = p.images.length;
    } catch {
      images = [];
    }
    return cleanSlides(pages.map((p) => ({ ...p, images: images[p.n] ?? 0 })));
  } finally {
    await parser.destroy();
  }
}
