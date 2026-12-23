"use client";

import { useEffect, useState } from "react";
import { Bookmark, BookmarkCheck } from "lucide-react";
import type { Article } from "@/types";

/** Save or remove an article through the server, so it works however long you've been signed in. */
export async function setBookmark(article: Article, saved: boolean): Promise<void> {
  const res = await fetch("/api/bookmarks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ article, saved }),
  });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw new Error(res.status === 401 ? "You've been signed out. Sign in again to save articles." : d.error ?? "Couldn't save that. Try again.");
  }
}

export function BookmarkButton({ article, onError }: { article: Article; onError: (message: string | null) => void }) {
  const [saved, setSaved] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    fetch(`/api/bookmarks?id=${encodeURIComponent(article.id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && setSaved((s) => s ?? d?.saved === true))
      .catch(() => {});
    return () => { live = false; };
  }, [article.id]);

  async function toggle() {
    const next = !saved;
    setBusy(true);
    onError(null);
    try {
      await setBookmark(article, next);
      setSaved(next);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Couldn't save that. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      onClick={toggle}
      disabled={busy}
      aria-pressed={saved === true}
      aria-label={saved ? "Remove bookmark" : "Bookmark this article"}
      className={`flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors disabled:opacity-50 ${
        saved ? "border-primary/40 text-primary" : "border-border text-muted-foreground hover:border-primary/30"
      }`}
    >
      {saved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
      <span className="hidden sm:inline">{saved ? "Saved" : "Save"}</span>
    </button>
  );
}
