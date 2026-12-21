"use client";

import { useEffect, useState } from "react";
import { BookA, X } from "lucide-react";
import { AddWordForm } from "./WordBank";

// Highlight a word (or short phrase) anywhere on the page → "Add to Word Bank".
// Opens a small panel with the definition, roots and your own meaning, without leaving the page.
export function WordCapture({ source }: { source?: string }) {
  const [pick, setPick] = useState<{ word: string; context: string; x: number; y: number } | null>(null);
  const [open, setOpen] = useState<{ word: string; context: string } | null>(null);

  useEffect(() => {
    function onUp(e: MouseEvent | TouchEvent) {
      // Ignore clicks inside our own UI.
      if ((e.target as HTMLElement)?.closest?.("[data-word-capture]")) return;
      setTimeout(() => {
        const sel = window.getSelection();
        const text = sel?.toString().trim() ?? "";
        if (!sel || !text || text.split(/\s+/).length > 4 || text.length > 60) {
          setPick(null);
          return;
        }
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        // The sentence around the word gives the right sense.
        const block = sel.anchorNode?.parentElement?.closest("p, li, div")?.textContent ?? "";
        const sentence =
          block
            .split(/(?<=[.!?])\s+/)
            .find((s) => s.toLowerCase().includes(text.toLowerCase())) ?? "";
        setPick({
          word: text.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ""),
          context: sentence.trim().slice(0, 500),
          x: rect.left + rect.width / 2,
          y: rect.top,
        });
      }, 10);
    }
    document.addEventListener("mouseup", onUp);
    document.addEventListener("touchend", onUp);
    return () => {
      document.removeEventListener("mouseup", onUp);
      document.removeEventListener("touchend", onUp);
    };
  }, []);

  return (
    <>
      {pick && !open && pick.word && (
        <button
          data-word-capture
          onClick={() => {
            setOpen({ word: pick.word, context: pick.context });
            setPick(null);
          }}
          style={{ position: "fixed", left: pick.x, top: Math.max(8, pick.y - 44), transform: "translateX(-50%)" }}
          className="z-50 flex items-center gap-1.5 rounded-xl bg-violet-600 text-white text-xs font-medium px-3 py-2 shadow-lg hover:bg-violet-500"
        >
          <BookA className="w-3.5 h-3.5" /> Add to Word Bank
        </button>
      )}
      {open && (
        <div data-word-capture className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setOpen(null)}>
          <div className="w-full max-w-lg bg-card border border-border rounded-2xl p-5 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <p className="font-semibold flex items-center gap-2">
                <BookA className="w-4 h-4 text-violet-400" /> Word Bank
              </p>
              <button onClick={() => setOpen(null)} aria-label="Close">
                <X className="w-4 h-4" />
              </button>
            </div>
            <AddWordForm initialWord={open.word} context={open.context} source={source} />
          </div>
        </div>
      )}
    </>
  );
}
