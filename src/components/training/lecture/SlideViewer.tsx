"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, ImageOff, Maximize2, Minimize2 } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { getPdf, savePdf } from "@/lib/training/slideStore";
import { cn } from "@/lib/utils";

// One loaded PDF per lecture, shared between the reading view and the "look back" view.
const docs = new Map<string, Promise<PDFDocumentProxy>>();

async function loadDoc(key: string, blob: Blob): Promise<PDFDocumentProxy> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const data = new Uint8Array(await blob.arrayBuffer());
  return pdfjs.getDocument({ data }).promise;
}

function docFor(lectureId: string, file: Blob | null): Promise<PDFDocumentProxy | null> {
  const cached = docs.get(lectureId);
  if (cached) return cached;
  return (async () => {
    const blob = file ?? (await getPdf(lectureId));
    if (!blob) return null;
    const p = loadDoc(lectureId, blob);
    docs.set(lectureId, p);
    p.catch(() => docs.delete(lectureId));
    return p;
  })();
}

/** The section's own slides, one at a time, rendered from the lecture PDF kept in this browser. */
export function SlideViewer({
  lectureId,
  file,
  slides,
  visual,
  large,
  onToggleLarge,
  index,
  onIndex,
  seen,
}: {
  lectureId: string | null;
  file: Blob | null;
  slides: number[];
  visual?: number[];
  large?: boolean;
  onToggleLarge?: () => void;
  /** Controlled position (0-based) in `slides`; uncontrolled if left out. */
  index?: number;
  onIndex?: (i: number) => void;
  /** Positions already viewed, shown with a tick. */
  seen?: Set<number>;
}) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null | "loading">("loading");
  const [ownAt, setOwnAt] = useState(0);
  const at = index ?? ownAt;
  const setAt = (f: (a: number) => number) => {
    const n = f(at);
    if (onIndex) onIndex(n);
    else setOwnAt(n);
  };
  const [version, setVersion] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  // Re-draw sharp when the space changes (menu collapsed, "Slide only", window resized).
  const [boxWidth, setBoxWidth] = useState(0);
  useEffect(() => {
    const box = canvas.current?.parentElement;
    if (!box) return;
    const ro = new ResizeObserver(([e]) => setBoxWidth(Math.round(e.contentRect.width / 40) * 40));
    ro.observe(box);
    return () => ro.disconnect();
  }, [doc]);
  const key = lectureId ?? "unsaved";
  const page = slides[Math.min(at, slides.length - 1)];

  useEffect(() => {
    let live = true;
    setDoc("loading"); // eslint-disable-line react-hooks/set-state-in-effect
    docFor(key, file)
      .then((d) => live && setDoc(d))
      .catch(() => live && setDoc(null));
    return () => {
      live = false;
    };
  }, [key, file, version]);

  useEffect(() => {
    if (!doc || doc === "loading" || !page || !canvas.current) return;
    let task: { cancel: () => void } | null = null;
    let live = true;
    doc.getPage(page).then((p) => {
      if (!live || !canvas.current) return;
      const c = canvas.current;
      const width = c.parentElement?.clientWidth || 600;
      const base = p.getViewport({ scale: 1 });
      const scale = (width / base.width) * Math.min(2, window.devicePixelRatio || 1);
      const vp = p.getViewport({ scale });
      c.width = vp.width;
      c.height = vp.height;
      const r = p.render({ canvas: c, viewport: vp });
      task = r;
      r.promise.catch(() => {});
    });
    return () => {
      live = false;
      task?.cancel();
    };
  }, [doc, page, large, boxWidth]);

  if (!slides.length) return null;

  if (doc === null) {
    return (
      <div className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground space-y-2">
        <p className="flex items-center gap-2">
          <ImageOff className="w-4 h-4" /> The slides are kept only on the device you uploaded from.
          {visual?.length ? ` Slide${visual.length > 1 ? "s" : ""} ${visual.join(", ")} here ha${visual.length > 1 ? "ve" : "s"} a chart or picture.` : ""}
        </p>
        {lectureId && (
          <label className="inline-block cursor-pointer text-primary hover:underline">
            Add the lecture PDF on this device
            <input
              type="file"
              accept=".pdf"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                await savePdf(lectureId, f).catch(() => {});
                docs.delete(lectureId);
                setVersion((v) => v + 1);
              }}
            />
          </label>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative rounded-xl border border-border bg-white overflow-hidden min-h-24">
        {doc === "loading" && <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">Loading slide…</p>}
        <canvas ref={canvas} className="block w-full h-auto" aria-label={`Slide ${page}`} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setAt((a) => Math.max(0, a - 1))}
            disabled={at === 0}
            aria-label="Previous slide"
            className="p-1.5 rounded-lg hover:bg-muted disabled:opacity-30"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          {/* One pill per slide, so you can see at a glance how many there are and which you've looked at. */}
          {slides.map((n, i) => (
            <button
              key={n}
              onClick={() => setAt(() => i)}
              aria-label={`Slide ${n}`}
              className={cn(
                "min-w-9 h-8 px-2 rounded-lg border text-xs font-medium flex items-center justify-center gap-1",
                i === at ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:bg-muted"
              )}
            >
              {seen?.has(i) && i !== at && <Check className="w-3 h-3 text-emerald-500" />}
              {n}
            </button>
          ))}
          <button
            onClick={() => setAt((a) => Math.min(slides.length - 1, a + 1))}
            disabled={at >= slides.length - 1}
            aria-label="Next slide"
            className="p-1.5 rounded-lg hover:bg-muted disabled:opacity-30"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
        <div className="flex items-center gap-2 text-muted-foreground">
          <span className="font-medium text-foreground">
            Slide {at + 1} of {slides.length}
          </span>
          {onToggleLarge && (
            <button onClick={onToggleLarge} className="flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-muted">
              {large ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              {large ? "Show slide text" : "Hide text"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Section text with slide titles as headings and bullets as a list. */
export function LectureText({ text, className }: { text: string; className?: string }) {
  const blocks: { kind: "h" | "li" | "p"; text: string }[] = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => (l.startsWith("## ") ? { kind: "h", text: l.slice(3) } : l.startsWith("• ") ? { kind: "li", text: l.slice(2) } : { kind: "p", text: l }));
  return (
    <div className={cn("space-y-2", className)}>
      {blocks.map((b, i) =>
        b.kind === "h" ? (
          <p key={i} className={cn("font-semibold", i > 0 && "pt-3")}>
            {b.text}
          </p>
        ) : b.kind === "li" ? (
          <p key={i} className="pl-5 -indent-4">
            <span className="text-muted-foreground mr-2">•</span>
            {b.text}
          </p>
        ) : (
          <p key={i}>{b.text}</p>
        )
      )}
    </div>
  );
}
