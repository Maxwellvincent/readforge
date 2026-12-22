// Server only: reads a lecture PDF into slides (see slides.ts for the cleaning rules).
import { CanvasFactory, getData } from "pdf-parse/worker";
import { PDFParse } from "pdf-parse";
import { cleanSlides, type Slide } from "./slides";

PDFParse.setWorker(getData());

export async function readSlides(data: ArrayBuffer | Uint8Array): Promise<Slide[]> {
  const parser = new PDFParse({ data: data instanceof Uint8Array ? data : new Uint8Array(data), CanvasFactory });
  try {
    const text = await parser.getText();
    let images: number[] = [];
    try {
      const im = await parser.getImage({ imageThreshold: 60, imageDataUrl: false, imageBuffer: false });
      for (const p of im.pages) images[p.pageNumber] = p.images.length;
    } catch {
      images = [];
    }
    return cleanSlides(text.pages.map((p) => ({ n: p.num, text: p.text ?? "", images: images[p.num] ?? 0 })));
  } finally {
    await parser.destroy();
  }
}

