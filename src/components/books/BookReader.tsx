"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, GraduationCap } from "lucide-react";
import type { BookMeta } from "@/lib/books/store";
import { BackLink } from "@/components/layout/BackLink";
import { NextOnToday, useFromToday } from "@/components/training/NextOnToday";
import { GhostButton } from "@/components/training/shared";
import { withToday } from "@/lib/training/plan";

interface Chapter {
  index: number;
  title: string;
  text: string;
  words: number;
}

export function BookReader({ id }: { id: string }) {
  const router = useRouter();
  const fromToday = useFromToday();
  const [book, setBook] = useState<BookMeta | null>(null);
  const [n, setN] = useState<number | null>(null);
  const [chapter, setChapter] = useState<Chapter | null>(null);
  const [error, setError] = useState<string | null>(null);
  const resumeAt = useRef<number | null>(null);
  const lastSaved = useRef<string>("");
  const visible = useRef(0);

  // Load the book and jump to the saved place.
  useEffect(() => {
    fetch(`/api/books/${id}`)
      .then((r) => r.json())
      .then((b: BookMeta & { error?: string }) => {
        if (b.error) throw new Error(b.error);
        setBook(b);
        resumeAt.current = b.position.paragraph;
        setN(b.position.chapter);
      })
      .catch((e) => setError(e.message));
  }, [id]);

  useEffect(() => {
    if (n === null) return;
    let cancelled = false;
    fetch(`/api/books/${id}/chapters/${n}`)
      .then((r) => r.json())
      .then((c: Chapter & { error?: string }) => {
        if (cancelled) return;
        if (c.error) throw new Error(c.error);
        setChapter(c);
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [id, n]);

  const save = useCallback(
    (chapterIdx: number, paragraph: number) => {
      const key = `${chapterIdx}:${paragraph}`;
      if (key === lastSaved.current) return;
      lastSaved.current = key;
      fetch(`/api/books/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "position", chapter: chapterIdx, paragraph }),
        keepalive: true,
      }).catch(() => {});
    },
    [id]
  );

  // After a chapter renders: restore the saved paragraph, then track the one at the top of the screen.
  useEffect(() => {
    if (!chapter) return;
    const paras = [...document.querySelectorAll<HTMLElement>("[data-para]")];
    const target = resumeAt.current ?? 0;
    resumeAt.current = null;
    if (target > 0) paras[target]?.scrollIntoView({ block: "start" });
    else window.scrollTo({ top: 0 });
    visible.current = target;

    const io = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).map((e) => Number((e.target as HTMLElement).dataset.para));
        if (top.length) visible.current = Math.min(...top);
      },
      { rootMargin: "0px 0px -70% 0px" }
    );
    paras.forEach((p) => io.observe(p));
    const timer = setInterval(() => save(chapter.index, visible.current), 4000);
    const onHide = () => save(chapter.index, visible.current);
    window.addEventListener("pagehide", onHide);
    return () => {
      io.disconnect();
      clearInterval(timer);
      window.removeEventListener("pagehide", onHide);
      save(chapter.index, visible.current);
    };
  }, [chapter, save]);

  function go(to: number) {
    if (!book || to < 0 || to >= book.chapters.length) return;
    setChapter(null);
    setN(to);
    save(to, 0);
  }

  function quickPass() {
    if (!chapter || !book) return;
    // Split locally into ~400-word sections on paragraph breaks (no AI needed, nothing truncated).
    const sections: { title: string; text: string }[] = [];
    let cur: string[] = [];
    let count = 0;
    for (const p of chapter.text.split(/\n{2,}/)) {
      cur.push(p);
      count += p.split(/\s+/).length;
      if (count >= 400) {
        sections.push({ title: "", text: cur.join("\n\n") });
        cur = [];
        count = 0;
      }
    }
    if (cur.length) {
      if (sections.length && count < 150) sections[sections.length - 1].text += `\n\n${cur.join("\n\n")}`;
      else sections.push({ title: "", text: cur.join("\n\n") });
    }
    sections.forEach((sec, i) => {
      sec.title = `Part ${i + 1}: ${sec.text.split(/\s+/).slice(0, 6).join(" ")}…`;
    });
    sessionStorage.setItem("lecture-text", JSON.stringify({ title: `${book.title}: ${chapter.title}`, sections }));
    router.push(fromToday ? withToday("/train/lecture") : "/train/lecture");
  }

  if (error) return <p className="p-8 text-sm text-red-500">{error}</p>;
  if (!book || n === null) return <p className="p-8 text-sm text-muted-foreground">Opening your book…</p>;

  const paragraphs = chapter?.text.split(/\n{2,}/) ?? [];

  return (
    <div className="min-h-screen">
      <span hidden data-capture-source={book.title} />
      <div className="sticky top-0 z-40 bg-background/95 backdrop-blur-sm border-b border-border">
        <div className="max-w-3xl mx-auto px-6 h-14 flex items-center gap-3">
          <BackLink fallback={fromToday ? withToday("/books") : "/books"} nested iconOnly className="text-muted-foreground hover:text-foreground" />
          <p className="font-medium truncate flex-1">{book.title}</p>
          <select
            value={n}
            onChange={(e) => go(Number(e.target.value))}
            className="max-w-[40%] bg-card border border-border rounded-lg px-2 py-1 text-sm"
          >
            {book.chapters.map((c, i) => (
              <option key={i} value={i}>
                {i + 1}. {c.title || `Chapter ${i + 1}`}
              </option>
            ))}
          </select>
        </div>
      </div>

      <article className="max-w-2xl mx-auto px-6 py-10">
        {!chapter ? (
          <p className="text-sm text-muted-foreground">Loading chapter…</p>
        ) : (
          <>
            <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">
              Chapter {n + 1} of {book.chapters.length} · {chapter.words.toLocaleString()} words · ~{Math.max(1, Math.round(chapter.words / 230))} min
            </p>
            <h1 className="text-2xl font-bold mb-6">{chapter.title}</h1>
            <div className="mb-8">
              <GhostButton onClick={quickPass}>
                <GraduationCap className="w-4 h-4" /> Quick pass this chapter
              </GhostButton>
            </div>
            {paragraphs.map((p, i) => (
              <p key={i} data-para={i} className="reading mb-5">
                {p}
              </p>
            ))}
            <div className="flex justify-between mt-12 pt-6 border-t border-border">
              <GhostButton disabled={n === 0} onClick={() => go(n - 1)}>
                <ChevronLeft className="w-4 h-4" /> Previous
              </GhostButton>
              <GhostButton disabled={n + 1 >= book.chapters.length} onClick={() => go(n + 1)}>
                Next chapter <ChevronRight className="w-4 h-4" />
              </GhostButton>
            </div>
            <NextOnToday current="reading" className="mt-6" />
          </>
        )}
      </article>
    </div>
  );
}
