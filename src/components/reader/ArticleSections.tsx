"use client";

import { ArrowRight, Check } from "lucide-react";
import type { ReactNode } from "react";
import type { ArticleSection } from "@/types";

/** Section picker for structured articles, so a long review isn't one endless scroll. */
export function SectionTabs({ sections, active, read, focus, onPick }: {
  sections: ArticleSection[];
  active: number;
  read: string[];
  focus: string[];
  onPick: (i: number) => void;
}) {
  return (
    <nav aria-label="Article sections" className="flex flex-wrap gap-2 mb-8">
      {sections.map((s, i) => (
        <button
          key={`${i}-${s.title}`}
          onClick={() => onPick(i)}
          aria-current={i === active ? "true" : undefined}
          className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
            i === active
              ? "bg-[color-mix(in_oklab,var(--sage)_28%,transparent)] border-primary/40 text-primary font-medium"
              : "border-border text-muted-foreground hover:border-primary/40 hover:text-primary"
          }`}
        >
          {read.includes(s.title) ? (
            <Check aria-label="Read" className="inline w-3 h-3 mr-1 text-[var(--sage-ink)]" />
          ) : focus.includes(s.title) ? (
            <span aria-label="Focus section" className="mr-1 text-[var(--sand-ink)]">★</span>
          ) : null}
          {s.title}
        </button>
      ))}
    </nav>
  );
}

export function SectionBody({ section, renderParagraph, isRead, onRead, next, nextLabel, onNext, onQuiz }: {
  section: ArticleSection;
  renderParagraph: (text: string, index: number) => ReactNode;
  isRead: boolean;
  onRead: (read: boolean) => void;
  next?: string;
  nextLabel: string;
  onNext: () => void;
  onQuiz?: () => void;
}) {
  return (
    <>
      <h2 className="text-xl font-bold mb-5">{section.title}</h2>
      {section.blocks.map((b, i) => {
        if (b.kind === "heading") return <h3 key={i} className="font-semibold text-base mt-8 mb-3">{b.text}</h3>;
        if (b.kind === "item") {
          return (
            <div key={i} className="reading flex gap-3 mb-2 pl-2">
              <span aria-hidden className="text-primary">•</span>
              <span>{b.text}</span>
            </div>
          );
        }
        if (b.kind === "table") {
          return (
            <figure key={i} className="my-6">
              {b.text && <figcaption className="reading-sm font-medium mb-2">{b.text}</figcaption>}
              <div className="overflow-x-auto border border-border rounded-[10px]">
                <table className="w-full text-sm">
                  <tbody>
                    {b.rows?.map((row, r) => (
                      <tr key={r} className="border-b border-border last:border-0 align-top">
                        {row.map((cell, c) => <td key={c} className="px-3 py-2">{cell}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </figure>
          );
        }
        return renderParagraph(b.text, i);
      })}
      {/* The reader watches for this line: reaching it, at a readable pace, counts as reading the section. */}
      <div id="section-end" />
      <div className="mt-8 pt-5 border-t border-border flex flex-wrap items-center gap-4">
        {next && (
          <button
            onClick={onNext}
            className="inline-flex items-center gap-2 text-sm font-medium bg-primary text-primary-foreground rounded-lg px-4 py-2 hover:bg-primary/90"
          >
            {isRead ? "" : "Done. "}{nextLabel}: {next} <ArrowRight className="w-4 h-4" />
          </button>
        )}
        {onQuiz && (
          <button onClick={onQuiz} className="text-sm font-medium text-primary hover:underline">
            Quiz me on what I&apos;ve read
          </button>
        )}
        <button onClick={() => onRead(!isRead)} className="text-xs text-muted-foreground hover:text-foreground">
          {isRead ? "✓ Read. Mark as unread" : "Mark as read"}
        </button>
      </div>
    </>
  );
}
