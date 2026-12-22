"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { BookA, BookmarkPlus, Check, Highlighter, Lightbulb, X } from "lucide-react";
import { AddWordForm } from "./WordBank";

/**
 * Select text anywhere in the app:
 *  - a word or short phrase → "Save word" (one tap, define later), or "Define now";
 *  - any text → highlight it as a Clue or a Key idea.
 * Mounted once (in the sidebar), so every reading screen gets it.
 * A page can name the source for saved words with data-capture-source on any element.
 */

type Kind = "clue" | "key";
interface Pick {
  text: string;
  context: string;
  x: number;
  y: number;
  range: Range;
}
interface Mark {
  text: string;
  kind: Kind;
}

const KEY = (path: string) => `readforge:highlights:${path}`;
const HL: Record<Kind, string> = { clue: "rf-clue", key: "rf-key" };

function cssHighlights(): Map<string, unknown> | null {
  const c = (globalThis as { CSS?: { highlights?: Map<string, unknown> } }).CSS;
  return c?.highlights ?? null;
}

function sourceName() {
  return document.querySelector("[data-capture-source]")?.getAttribute("data-capture-source") || document.title.split(/[—|-]/)[0].trim() || "Reading";
}

/** Find saved highlight texts again after a re-render (within one text node). */
function rangesFor(marks: Mark[]): Record<Kind, Range[]> {
  const out: Record<Kind, Range[]> = { clue: [], key: [] };
  const root = document.querySelector("main") ?? document.body;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  for (const m of marks) {
    for (const n of nodes) {
      const i = n.data.indexOf(m.text);
      if (i < 0) continue;
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + m.text.length);
      out[m.kind].push(r);
      break;
    }
  }
  return out;
}

export function WordCapture() {
  const path = usePathname();
  const [pick, setPick] = useState<Pick | null>(null);
  const [open, setOpen] = useState<{ word: string; context: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [marks, setMarks] = useState<Mark[]>([]);
  const session = useRef<Record<Kind, Range[]>>({ clue: [], key: [] });
  // Highlights that span paragraphs last only until you leave the page.
  const [loose, setLoose] = useState(0);

  // Load this page's saved highlights.
  useEffect(() => {
    try {
      setMarks(JSON.parse(localStorage.getItem(KEY(path)) ?? "[]")); // eslint-disable-line react-hooks/set-state-in-effect
    } catch {
      setMarks([]);
    }
    session.current = { clue: [], key: [] };
    setLoose(0);
  }, [path]);

  // Paint highlights with the CSS Custom Highlight API (no DOM changes, so React is unaffected).
  const paint = useCallback(() => {
    const reg = cssHighlights();
    const H = (globalThis as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
    if (!reg || !H) return;
    const found = rangesFor(marks);
    for (const kind of ["clue", "key"] as Kind[]) {
      const live = session.current[kind].filter((r) => !r.collapsed && r.startContainer.isConnected);
      reg.set(HL[kind], new H(...live, ...found[kind]));
    }
  }, [marks]);

  useEffect(() => {
    paint();
    // Passages often load after the page; repaint when the content changes.
    let t: ReturnType<typeof setTimeout> | undefined;
    const obs = new MutationObserver(() => {
      clearTimeout(t);
      t = setTimeout(paint, 300);
    });
    obs.observe(document.querySelector("main") ?? document.body, { childList: true, subtree: true, characterData: true });
    return () => {
      obs.disconnect();
      clearTimeout(t);
    };
  }, [paint]);

  useEffect(() => {
    function onUp(e: MouseEvent | TouchEvent) {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.("[data-word-capture]")) return;
      if (target?.closest?.("input, textarea, [contenteditable]")) return setPick(null);
      setTimeout(() => {
        const sel = window.getSelection();
        const text = sel?.toString().trim() ?? "";
        if (!sel || !sel.rangeCount || !text || text.length > 1500) return setPick(null);
        const range = sel.getRangeAt(0).cloneRange();
        const rect = range.getBoundingClientRect();
        // The sentence around the word gives the right sense.
        const block = sel.anchorNode?.parentElement?.closest("p, li, div")?.textContent ?? "";
        const sentence = block.split(/(?<=[.!?])\s+/).find((s) => s.toLowerCase().includes(text.toLowerCase().slice(0, 40))) ?? "";
        setPick({ text, context: sentence.trim().slice(0, 500), x: rect.left + rect.width / 2, y: rect.top, range });
      }, 10);
    }
    document.addEventListener("mouseup", onUp);
    document.addEventListener("touchend", onUp);
    return () => {
      document.removeEventListener("mouseup", onUp);
      document.removeEventListener("touchend", onUp);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  const word = pick ? pick.text.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "") : "";
  const isWord = !!word && word.split(/\s+/).length <= 4 && word.length <= 60;

  async function saveForLater() {
    if (!pick) return;
    const body = { action: "inbox", word, context: pick.context, source: sourceName() };
    setPick(null);
    window.getSelection()?.removeAllRanges();
    const res = await fetch("/api/vocab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setToast(res?.ok ? `Saved “${word}” to define later (Word Bank → Saved)` : "Couldn't save that word");
  }

  function highlight(kind: Kind) {
    if (!pick) return;
    session.current[kind].push(pick.range);
    // Single-paragraph highlights are kept for next time on this page.
    const keep = pick.range.startContainer === pick.range.endContainer;
    const next = keep ? [...marks.filter((m) => m.text !== pick.range.toString()), { text: pick.range.toString(), kind }] : marks;
    if (keep) {
      setMarks(next);
      localStorage.setItem(KEY(path), JSON.stringify(next.slice(-200)));
    } else setLoose((n) => n + 1);
    setPick(null);
    window.getSelection()?.removeAllRanges();
    if (!cssHighlights()) setToast("This browser can't show highlights yet");
    else paint();
  }

  function clearAll() {
    session.current = { clue: [], key: [] };
    setLoose(0);
    setMarks([]);
    localStorage.removeItem(KEY(path));
    const reg = cssHighlights();
    reg?.delete(HL.clue);
    reg?.delete(HL.key);
  }

  const count = marks.length + loose;

  return (
    <>
      <style>{`::highlight(rf-clue){background-color:rgba(250,204,21,.45)}::highlight(rf-key){background-color:rgba(52,211,153,.4)}`}</style>

      {pick && !open && (
        <div
          data-word-capture
          style={{ position: "fixed", left: pick.x, top: Math.max(8, pick.y - 48), transform: "translateX(-50%)" }}
          className="z-50 flex items-center gap-1 rounded-xl bg-neutral-900 text-white text-xs font-medium p-1 shadow-lg"
        >
          {isWord && (
            <>
              <ToolButton onClick={saveForLater} title="Save to your Word Bank; define it later">
                <BookmarkPlus className="w-3.5 h-3.5" /> Save word
              </ToolButton>
              <ToolButton
                onClick={() => {
                  setOpen({ word, context: pick.context });
                  setPick(null);
                }}
                title="Look it up and add it now"
              >
                <BookA className="w-3.5 h-3.5" /> Define now
              </ToolButton>
              <span className="w-px h-4 bg-white/20 mx-0.5" />
            </>
          )}
          <ToolButton onClick={() => highlight("clue")} title="Highlight as a clue">
            <Highlighter className="w-3.5 h-3.5 text-yellow-300" /> Clue
          </ToolButton>
          <ToolButton onClick={() => highlight("key")} title="Highlight as a key idea">
            <Lightbulb className="w-3.5 h-3.5 text-emerald-300" /> Key idea
          </ToolButton>
        </div>
      )}

      {count > 0 && (
        <div data-word-capture className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs shadow">
          <Highlighter className="w-3.5 h-3.5" /> {count} highlight{count === 1 ? "" : "s"}
          <button onClick={clearAll} className="text-muted-foreground hover:text-foreground">
            Clear
          </button>
        </div>
      )}

      {toast && (
        <div data-word-capture className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-xl bg-neutral-900 text-white text-xs px-3 py-2 shadow-lg">
          <Check className="w-3.5 h-3.5 text-emerald-400" /> {toast}
        </div>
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
            <AddWordForm initialWord={open.word} context={open.context} source={sourceName()} autoLookUp />
          </div>
        </div>
      )}
    </>
  );
}

function ToolButton({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...props} className="flex items-center gap-1 rounded-lg px-2 py-1.5 hover:bg-white/10">
      {children}
    </button>
  );
}
