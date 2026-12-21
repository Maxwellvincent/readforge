"use client";

import { useState } from "react";
import { Check, Search, X } from "lucide-react";
import type { WordEntry } from "@/lib/vocab/store";
import { WORD_PACKS } from "@/lib/vocab/packs";
import { cn } from "@/lib/utils";
import { GhostButton, Panel } from "./shared";
import { AddWordForm } from "./WordBank";

const PAGE = 60;

/** Packs of words worth knowing; pick one to look it up and add it in your own words. */
export function WordPacks({ words, onChange }: { words: WordEntry[]; onChange: () => void }) {
  const [packId, setPackId] = useState(WORD_PACKS[0].id);
  const [hideAdded, setHideAdded] = useState(false);
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);

  const have = new Set(words.map((w) => w.word.toLowerCase()));
  const pack = WORD_PACKS.find((p) => p.id === packId)!;
  const all = [...new Set(pack.words)].sort((a, b) => a.localeCompare(b));
  const added = all.filter((w) => have.has(w.toLowerCase())).length;
  const needle = q.trim().toLowerCase();
  const list = all.filter((w) => (!hideAdded || !have.has(w.toLowerCase())) && (!needle || w.includes(needle)));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1 border border-border rounded-xl p-1 text-sm w-fit">
        {WORD_PACKS.map((p) => (
          <button
            key={p.id}
            onClick={() => {
              setPackId(p.id);
              setShown(PAGE);
              setOpen(null);
            }}
            className={cn("px-3 py-1.5 rounded-lg", packId === p.id ? "bg-violet-500/15 text-violet-500" : "text-muted-foreground")}
          >
            {p.label}
          </button>
        ))}
      </div>

      <p className="text-xs text-muted-foreground">{pack.blurb}</p>

      <div className="flex items-center gap-3">
        <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
          <div className="h-full bg-violet-500" style={{ width: `${(added / all.length) * 100}%` }} />
        </div>
        <span className="text-xs text-muted-foreground shrink-0">
          {added} / {all.length} in your bank
        </span>
      </div>

      <div className="flex gap-2 items-center">
        <div className="flex-1 flex items-center gap-2 rounded-xl border border-border bg-background px-3">
          <Search className="w-4 h-4 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setShown(PAGE);
            }}
            placeholder="Find a word"
            className="flex-1 py-2 text-sm bg-transparent outline-none"
          />
        </div>
        <label className="text-xs text-muted-foreground flex items-center gap-1.5">
          <input type="checkbox" checked={hideAdded} onChange={(e) => setHideAdded(e.target.checked)} /> Hide added
        </label>
      </div>

      {open && (
        <Panel className="relative">
          <button onClick={() => setOpen(null)} className="absolute top-3 right-3 text-muted-foreground hover:text-foreground" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
          <AddWordForm
            key={open}
            initialWord={open}
            autoLookUp
            source={`Word pack: ${pack.label}`}
            onSaved={() => {
              setOpen(null);
              onChange();
            }}
          />
        </Panel>
      )}

      <div className="flex flex-wrap gap-1.5">
        {list.slice(0, shown).map((w) => {
          const inBank = have.has(w.toLowerCase());
          return (
            <button
              key={w}
              disabled={inBank}
              onClick={() => setOpen(w)}
              className={cn(
                "text-sm px-2.5 py-1 rounded-lg border",
                inBank ? "border-border text-muted-foreground bg-muted/40" : open === w ? "border-violet-400 text-violet-600" : "border-border hover:border-violet-400/60",
              )}
            >
              {inBank && <Check className="w-3 h-3 inline mr-1 text-emerald-500" />}
              {w}
            </button>
          );
        })}
      </div>
      {shown < list.length && (
        <GhostButton className="w-full justify-center" onClick={() => setShown(shown + PAGE)}>
          Show more ({list.length - shown} left)
        </GhostButton>
      )}
    </div>
  );
}
