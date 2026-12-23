"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, Trash2, Upload } from "lucide-react";
import type { BookMeta } from "@/lib/books/store";
import type { ChapterInput } from "@/lib/books/chapters";
import { api, ErrorBox, GhostButton, PageHeader, Panel, PrimaryButton } from "@/components/training/shared";
import { useFromToday } from "@/components/training/NextOnToday";
import { withToday } from "@/lib/training/plan";

// Send chapters in batches that stay well under Vercel's ~4.5 MB request limit.
const BATCH_CHARS = 1_500_000;

export function BookShelf() {
  const fromToday = useFromToday();
  const [books, setBooks] = useState<BookMeta[] | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/books");
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? `Request failed (${res.status})`);
      setBooks(d.books);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your books");
      setBooks([]);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function upload() {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      let title: string;
      let author = "";
      let chapters: ChapterInput[];
      let format: "epub" | "pdf" | "text";
      if (/\.epub$/i.test(file.name)) {
        setStatus("Reading the EPUB…");
        const { parseEpub } = await import("@/lib/books/epub");
        ({ title, author, chapters } = await parseEpub(file));
        format = "epub";
      } else {
        if (file.size > 4_000_000) throw new Error("PDFs over 4 MB can't be uploaded yet. Use the EPUB version if you have it.");
        setStatus("Extracting text from the PDF…");
        const form = new FormData();
        form.set("file", file);
        const res = await fetch("/api/books/pdf", { method: "POST", body: form });
        const d = await res.json();
        if (!res.ok) throw new Error(d.error ?? "PDF upload failed");
        ({ title, chapters } = d);
        format = /\.pdf$/i.test(file.name) ? "pdf" : "text";
      }

      setStatus(`Saving ${chapters.length} chapters…`);
      const book = await api<BookMeta>("/api/books", { title, author, format, chapterCount: chapters.length });
      let start = 0;
      while (start < chapters.length) {
        let end = start;
        let size = 0;
        while (end < chapters.length && (end === start || size + chapters[end].text.length < BATCH_CHARS)) {
          size += chapters[end].text.length;
          end++;
        }
        await api(`/api/books/${book.id}`, { action: "chapters", start, chapters: chapters.slice(start, end) });
        start = end;
        setStatus(`Saving chapters… ${start}/${chapters.length}`);
      }
      setStatus(`Added “${title}”.`);
      setFile(null);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
      setStatus(null);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    await fetch(`/api/books/${id}`, { method: "DELETE" });
    load();
  }

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <PageHeader
        title="My Books"
        back="/library"
        subtitle="Books you own, split into chapters. Your place is saved, and any word or chapter can go into training."
        icon={<BookOpen className="w-6 h-6 text-emerald-400" />}
      />

      <Panel className="space-y-4 mb-6">
        <label className="flex items-center gap-3 border border-dashed border-border rounded-xl px-4 py-4 cursor-pointer hover:bg-accent">
          <Upload className="w-4 h-4" />
          <span className="text-sm">{file ? file.name : "Choose an EPUB (best) or PDF"}</span>
          <input type="file" accept=".epub,.pdf,.txt" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <p className="text-xs text-muted-foreground">
          EPUBs are read on your device, chapters and all. PDFs up to 4 MB are split by &quot;Chapter&quot; headings or into ~4,000-word parts.
          DRM-locked files (Kindle, Apple Books purchases) can&apos;t be read.
        </p>
        <PrimaryButton loading={busy} disabled={!file} onClick={upload}>
          Add book
        </PrimaryButton>
        {status && <p className="text-sm text-muted-foreground">{status}</p>}
        <ErrorBox message={error} />
      </Panel>

      {books === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : books.length === 0 ? (
        <p className="text-sm text-muted-foreground">No books yet.</p>
      ) : (
        <div className="space-y-3">
          {books.map((b) => {
            const done = b.chapters.slice(0, b.position.chapter).reduce((s, c) => s + c.words, 0);
            const pct = b.wordCount ? Math.round((done / b.wordCount) * 100) : 0;
            return (
              <div key={b.id} className="bg-card border border-border rounded-2xl p-4 flex items-center gap-4">
                <Link href={fromToday ? withToday(`/books/${b.id}`) : `/books/${b.id}`} className="flex-1 min-w-0">
                  <p className="font-medium truncate">{b.title}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {b.author && `${b.author} · `}
                    {b.chapters.length} chapters · {Math.round(b.wordCount / 1000)}k words
                    {!b.complete && " · upload incomplete"}
                  </p>
                  <div className="h-1 bg-muted rounded-full mt-2">
                    <div className="h-1 rounded-full bg-emerald-400" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {b.lastReadAt ? `Chapter ${b.position.chapter + 1}: ${b.chapters[b.position.chapter]?.title ?? ""}` : "Not started"}
                  </p>
                </Link>
                <GhostButton onClick={() => remove(b.id)} aria-label="Remove book">
                  <Trash2 className="w-4 h-4" />
                </GhostButton>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
