// pdf-parse v2 runs pdf.js, which needs browser globals (DOMMatrix, Path2D,
// ImageData) that Node and Vercel functions don't have. Importing
// "pdf-parse/worker" first installs them from @napi-rs/canvas and gives us
// a canvas factory plus an inline worker, so this works server-side.
import { CanvasFactory, getData } from "pdf-parse/worker";
import { PDFParse } from "pdf-parse";

PDFParse.setWorker(getData());

export async function extractPdfText(data: ArrayBuffer | Uint8Array): Promise<string> {
  const parser = new PDFParse({
    data: data instanceof Uint8Array ? data : new Uint8Array(data),
    CanvasFactory,
  });
  try {
    const result = await parser.getText();
    return result.text ?? "";
  } finally {
    await parser.destroy();
  }
}
