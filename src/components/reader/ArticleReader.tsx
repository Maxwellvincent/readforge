"use client";

import { useState, useEffect, useEffectEvent, useRef } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Brain,
  Zap,
  Info,
  ExternalLink,
} from "lucide-react";
import type { Article, ArticleSection, KeyClauseAnalysis, CARSQuestion } from "@/types";
import { RSVPModal } from "./RSVPModal";
import { SectionBody, SectionTabs } from "./ArticleSections";
import { sectionText } from "@/lib/articleSections";
import { BookmarkButton } from "./BookmarkButton";
import { ReviewCoach } from "./ReviewCoach";
import { useReviewProgress, type SectionQuiz } from "./useReviewProgress";
import { focusSections } from "@/lib/reviewFocus";
import type { ReviewQuestion } from "@/lib/statpearlsAi";
import { SKIPPED, SteppedQuiz, fromCars } from "@/components/quiz/SteppedQuiz";
import { detectRhetoricalCues, isKeySentence } from "@/lib/cambridge/rhetorical-cues";
import {
  analyzeKeyClause,
  splitIntoSentences,
  splitIntoParagraphs,
} from "@/lib/cambridge/key-clause";
import { levelLabel, levelBadgeColor, estimateReadTime } from "@/lib/utils";
import { format } from "date-fns";

interface Props {
  article: Article;
}

const CUE_COLORS: Record<string, string> = {
  contrast: "cue-contrast",
  conclusion: "cue-conclusion",
  emphasis: "cue-emphasis",
  enumeration: "cue-enumeration",
  addition: "cue-addition",
};

const TO_LEARN_SKILL: Record<string, string> = { "main-idea": "main_idea", detail: "details", inference: "inference" };

const CUE_LEGEND = [
  { type: "contrast", label: "Contrast", color: "cue-contrast" },
  { type: "conclusion", label: "Conclusion", color: "cue-conclusion" },
  { type: "emphasis", label: "Emphasis", color: "cue-emphasis" },
  { type: "enumeration", label: "Enumeration", color: "cue-enumeration" },
  { type: "addition", label: "Addition", color: "cue-addition" },
];

export function ArticleReader({ article: opened }: Props) {
  // StatPearls cards carry no text: the full review replaces them once loaded.
  const statPearl = opened.id.startsWith("statpearls-") ? opened.id : null;
  const [loaded, setLoaded] = useState<Article | null>(null);
  const article = loaded ?? opened;
  const [sectionIndex, setSectionIndex] = useState(0);
  const sections = article.sections ?? [];
  const section: ArticleSection | undefined = sections[sectionIndex];
  const [cambridgeMode, setCambridgeMode] = useState(false);
  const [selectedSentence, setSelectedSentence] = useState<KeyClauseAnalysis | null>(null);
  const [quizMode, setQuizMode] = useState(false);
  const [questions, setQuestions] = useState<CARSQuestion[]>([]);
  const [quizResult, setQuizResult] = useState<{ score: number; correct: number; total: number; leveled: number | null } | null>(null);
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const [reviewQuestions, setReviewQuestions] = useState<ReviewQuestion[]>([]);
  const [quizSections, setQuizSections] = useState<SectionQuiz>({});
  const [quizError, setQuizError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // What's been read in this review. Coming back opens the next section you haven't read.
  const titles = sections.map((s) => s.title);
  const progress = useReviewProgress(statPearl, sections.length > 0, (read, stage) => {
    if (!read.length) return;
    const left = [...focusSections(titles, stage), ...titles].find((t) => !read.includes(t));
    if (left) setSectionIndex((i) => (i === 0 ? titles.indexOf(left) : i));
  });
  const focus = focusSections(titles, progress.stage);
  const isRead = !!section && progress.read.includes(section.title);
  // After this section: the next unread focus section, otherwise simply the next one.
  const nextFocus = section ? titles.slice(sectionIndex + 1).find((t) => focus.includes(t) && !progress.read.includes(t)) : undefined;
  const nextTitle = nextFocus ?? titles[sectionIndex + 1];
  const [expandedCue, setExpandedCue] = useState<string | null>(null);
  const startTime = useRef(Date.now());

  // RSVP mode
  const [rsvpOpen, setRsvpOpen] = useState(false);

  // Full article fetching
  const [fullText, setFullText] = useState<string | null>(null);
  const [fetchingFull, setFetchingFull] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [fetchBlocked, setFetchBlocked] = useState(false);

  // Content is "short" if under 300 words — means RSS only gave excerpt
  const rssContent = article.content || article.excerpt || "";
  const rssWordCount = rssContent.split(/\s+/).filter(Boolean).length;
  const isShortContent = rssWordCount < 300;

  // Fetch full article on mount if content looks like just an excerpt
  useEffect(() => {
    if (isShortContent && article.source_url && !fullText && !fetchingFull && !fetchBlocked) {
      setFetchingFull(true);
      if (statPearl) {
        fetch(`/api/statpearls?id=${encodeURIComponent(statPearl)}`)
          .then((r) => r.json())
          .then((data) => {
            if (data.article) {
              setLoaded(data.article);
              setFullText(data.article.content);
            } else {
              setFetchError(data.error ?? "Failed to load this article.");
              setFetchBlocked(true);
            }
          })
          .catch(() => setFetchError("Failed to load this article."))
          .finally(() => setFetchingFull(false));
        return;
      }
      fetch(`/api/fetch-article?url=${encodeURIComponent(article.source_url)}`)
        .then((r) => r.json())
        .then((data) => {
          if (data.error) {
            setFetchError(data.error);
            setFetchBlocked(!!data.blocked);
          } else if (data.text) {
            setFullText(data.text);
          }
        })
        .catch(() => setFetchError("Failed to load full article."))
        .finally(() => setFetchingFull(false));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // One section at a time: quizzes and speed reading then cover what's on screen.
  const displayContent = section ? sectionText(section) : fullText ?? rssContent;

  // Reaching the end of a section counts as reading it, but only after enough
  // time on screen to have read it (500 words a minute), so skimming past doesn't.
  const sectionTitle = section?.title;
  const sectionWords = section ? displayContent.split(/\s+/).filter(Boolean).length : 0;
  const markRead = useEffectEvent((title: string) => progress.mark(title, true));
  const watched = useRef(new Set<string>());
  useEffect(() => {
    if (!statPearl || !sectionTitle || isRead || quizMode || rsvpOpen || watched.current.has(sectionTitle)) return;
    const need = Math.max(5, (sectionWords / 500) * 60);
    let seconds = 0;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      seconds++;
      const end = document.getElementById("section-end");
      if (seconds < need || !end || end.getBoundingClientRect().top > window.innerHeight) return;
      clearInterval(timer);
      watched.current.add(sectionTitle);
      markRead(sectionTitle);
    }, 1000);
    return () => clearInterval(timer);
  }, [statPearl, sectionTitle, sectionWords, isRead, quizMode, rsvpOpen]);

  // Reading log: one "open" entry per visit, once we know the word count.
  const logged = useRef(false);
  useEffect(() => {
    const ready = !isShortContent || !article.source_url || fullText !== null || fetchError !== null;
    if (logged.current || !ready) return;
    logged.current = true;
    fetch("/api/reading/log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "open",
        title: article.title,
        url: article.source_url,
        articleId: article.id,
        words: (fullText ?? rssContent).split(/\s+/).filter(Boolean).length,
      }),
    }).catch(() => {});
  }, [isShortContent, fullText, fetchError, rssContent, article.title, article.source_url, article.id]);
  const paragraphs = splitIntoParagraphs(displayContent);
  const readTime = estimateReadTime(displayContent.split(/\s+/).length);

  async function generateQuiz() {
    setLoadingQuiz(true);
    setQuizMode(true);
    setQuizResult(null);
    setQuestions([]);
    setReviewQuestions([]);
    setQuizError(null);
    if (statPearl && sections.length) {
      try {
        if (!progress.read.length) throw new Error("Finish a section first. The quiz only covers what you've read.");
        const res = await fetch("/api/statpearls/coach", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: statPearl, action: "quiz", sections: progress.read }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? "Couldn't make the quiz. Try again.");
        setReviewQuestions(data.questions ?? []);
      } catch (err) {
        setQuizError(err instanceof Error ? err.message : "Couldn't make the quiz. Try again.");
      } finally {
        setLoadingQuiz(false);
      }
      return;
    }
    try {
      const res = await fetch("/api/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passage: displayContent,
          mode: "comprehension",
          level: article.reading_level,
          count: 5,
        }),
      });
      const data = await res.json();
      setQuestions(data.questions ?? []);
    } finally {
      setLoadingQuiz(false);
    }
  }

  const stepQuestions = reviewQuestions.length ? reviewQuestions : fromCars(questions);

  /** Results for each section, and topics you haven't been taught go to your "to learn" list. */
  function finishReviewQuiz(picked: number[]) {
    const bySection: SectionQuiz = {};
    reviewQuestions.forEach((q, i) => {
      if (picked[i] === SKIPPED) {
        fetch("/api/levels", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "to-learn",
            skill: TO_LEARN_SKILL[q.type] ?? "details",
            question: q.question,
            passage: article.title,
            answer: q.options[q.correctIndex],
          }),
        }).then((r) => { if (!r.ok) throw new Error(); }).catch(() => setSaveError("Couldn't add a skipped topic to your to-learn list."));
        return;
      }
      const s = (bySection[q.section] ??= { correct: 0, total: 0 });
      s.total++;
      if (picked[i] === q.correctIndex) s.correct++;
    });
    setQuizSections(bySection);
    if (Object.keys(bySection).length) progress.saveQuiz(bySection);
  }

  async function submitQuiz(picked: number[], score: number) {
    const correct = picked.filter((a, i) => a === stepQuestions[i].correctIndex).length;
    const answered = stepQuestions.map((q, i) => ({ q, pick: picked[i] })).filter((a) => a.pick !== SKIPPED);
    const total = answered.length;
    if (reviewQuestions.length) finishReviewQuiz(picked);
    if (!total) return;
    setQuizResult({ score, correct, total, leveled: null });
    const quizText = reviewQuestions.length ? sections.filter((s) => progress.read.includes(s.title)).map(sectionText).join(" ") : displayContent;
    try {
      const res = await fetch("/api/reading/log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "quiz",
          title: article.title,
          url: article.source_url,
          articleId: article.id,
          words: quizText.split(/\s+/).filter(Boolean).length,
          correct,
          total,
          score,
          answers: answered.map(({ q, pick }) => ({ type: q.type, question: q.question, correct: pick === q.correctIndex })),
        }),
      });
      const d = await res.json().catch(() => ({}));
      setQuizResult({ score, correct, total, leveled: res.ok ? (d.leveled ?? 0) : -1 });
    } catch {
      setQuizResult({ score, correct, total, leveled: -1 });
    }
  }

  function openSection(i: number) {
    setSectionIndex(i);
    setSelectedSentence(null);
    setQuizMode(false);
    setQuizResult(null);
    window.scrollTo({ top: 0 });
  }

  function handleSentenceClick(sentence: string) {
    if (!cambridgeMode) return;
    const analysis = analyzeKeyClause(sentence);
    setSelectedSentence(analysis);
  }

  function renderParagraph(paragraph: string, paraIndex: number) {
    // splitIntoSentences drops very short pieces ("vs. 5 mg."); clinical text must stay whole.
    const sentences = section ? paragraph.split(/(?<=[.!?])\s+/) : splitIntoSentences(paragraph);
    return (
      <p key={paraIndex} className="reading mb-6">
        {sentences.map((sentence, sentIdx) => {
          const key = `${paraIndex}-${sentIdx}`;
          const keySent = isKeySentence(sentence);
          const cues = detectRhetoricalCues(sentence);

          if (!cambridgeMode) {
            return <span key={key}>{sentence} </span>;
          }

          // In Cambridge mode: highlight cue words, mark key sentences
          const words = sentence.split(/\s+/);
          const highlightedWords = words.map((word, wi) => {
            const clean = word.toLowerCase().replace(/[^a-z'-]/g, "");
            const matchingCue = cues.find(
              (c) =>
                c.word.toLowerCase() === clean ||
                c.word.toLowerCase().split(/\s+/)[0] === clean
            );
            if (matchingCue) {
              return (
                <span
                  key={wi}
                  className={`cue-highlight ${CUE_COLORS[matchingCue.type] ?? ""} cursor-help`}
                  title={matchingCue.description}
                >
                  {word}{" "}
                </span>
              );
            }
            return <span key={wi}>{word} </span>;
          });

          return (
            <span
              key={key}
              className={`cursor-pointer transition-all ${
                keySent
                  ? "key-sentence inline-block mb-2 w-full rounded-r"
                  : ""
              }`}
              onClick={() => handleSentenceClick(sentence)}
              title={cambridgeMode ? "Click to analyze key clause" : undefined}
            >
              {highlightedWords}
            </span>
          );
        })}
      </p>
    );
  }

  return (
    <div className="min-h-screen">
      <span hidden data-capture-source={article.source} />
      {/* RSVP overlay */}
      {rsvpOpen && (
        <RSVPModal
          text={displayContent}
          title={article.title}
          articleId={article.id}
          onClose={() => setRsvpOpen(false)}
        />
      )}

      {/* Top bar */}
      <div className="sticky top-0 z-40 bg-background/95 backdrop-blur-sm border-b border-border">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 min-h-14 py-2 flex flex-wrap items-center gap-2 sm:gap-4">
          <Link
            href="/library"
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Library
          </Link>
          <div className="flex-1" />
          <span className="text-xs text-muted-foreground">
            ~{readTime} min read
          </span>
          <BookmarkButton article={article} onError={setSaveError} />
          <button
            onClick={() => setCambridgeMode(!cambridgeMode)}
            className={`flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors ${
              cambridgeMode
                ? "bg-[color-mix(in_oklab,var(--sage)_28%,transparent)] border-primary/40 text-primary"
                : "border-border text-muted-foreground hover:border-primary/30"
            }`}
          >
            {cambridgeMode ? (
              <Eye className="w-3.5 h-3.5" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" />
            )}
            Cambridge Mode
          </button>
          <button
            onClick={() => setRsvpOpen(true)}
            disabled={displayContent.split(/\s+/).length < 10}
            className="flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-lg border border-border bg-card text-[var(--sand-ink)] hover:bg-card transition-colors disabled:opacity-40"
          >
            <Zap className="w-3.5 h-3.5" />
            RSVP
          </button>
          <button
            onClick={generateQuiz}
            disabled={loadingQuiz}
            className="flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-lg bg-[color-mix(in_oklab,var(--sage)_28%,transparent)] border border-primary/30 text-primary hover:bg-[color-mix(in_oklab,var(--sage)_28%,transparent)] transition-colors disabled:opacity-50"
          >
            <Brain className="w-3.5 h-3.5" />
            {loadingQuiz ? "Generating..." : "Quiz Me"}
          </button>
          <a
            href={article.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted-foreground hover:text-foreground"
          >
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-6 py-10">
        {(saveError || progress.error) && (
          <p role="alert" className="mb-6 text-sm text-destructive">{saveError ?? progress.error}</p>
        )}
        {/* Article meta */}
        <div className="mb-8">
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <span
              className={`text-xs font-medium px-2 py-1 rounded-full ${levelBadgeColor(article.reading_level)}`}
            >
              {levelLabel(article.reading_level)}
            </span>
            <span className="text-xs text-muted-foreground bg-muted px-2 py-1 rounded-full">
              {article.source}
            </span>
            {article.topic.map((t) => (
              <span
                key={t}
                className="text-xs text-muted-foreground bg-muted px-2 py-1 rounded-full"
              >
                {t}
              </span>
            ))}
          </div>
          <h1 className="text-3xl font-bold leading-tight mb-3 max-w-[22ch] text-balance">
            {article.title}
          </h1>
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            {article.author && <span>{article.author}</span>}
            {article.published_at && (
              <span>{article.license ? "Updated " : ""}{format(new Date(article.published_at), "MMMM d, yyyy")}</span>
            )}
            {article.flesch_score > 0 && (
              <span className="flex items-center gap-1">
                <Zap className="w-3 h-3" />
                Flesch {article.flesch_score}
              </span>
            )}
          </div>
          {article.license && (
            <p className="mt-3 text-xs text-muted-foreground">
              {article.source}, {article.license}.{" "}
              <a href={article.source_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                Read the original on NCBI Bookshelf
              </a>{" "}
              for figures, references and review questions.
            </p>
          )}
          {article.archived && (
            <p className="mt-3 text-sm text-[var(--rose-ink)]">
              Archived: StatPearls no longer updates this article, so check a current source before relying on it.
            </p>
          )}
        </div>

        {statPearl && sections.length > 0 && !quizMode && (
          <ReviewCoach
            id={statPearl}
            stage={progress.stage}
            onStage={progress.setStage}
            focus={focus}
            read={progress.read}
            onOpen={(t) => openSection(titles.indexOf(t))}
          />
        )}
        {sections.length > 0 && (
          <SectionTabs sections={sections} active={sectionIndex} read={progress.read} focus={focus} onPick={openSection} />
        )}

        {/* Cambridge Mode Legend */}
        {cambridgeMode && (
          <div className="mb-6 bg-card border border-primary/20 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-3">
              <Info className="w-4 h-4 text-primary" />
              <span className="text-sm font-medium text-primary">
                Cambridge Mode Active
              </span>
            </div>
            <p className="text-xs text-muted-foreground mb-3">
              Key sentences have a blue left border. Click any sentence to
              analyze its Key Clause (Subject → Verb → Complement). Rhetorical
              cues are color-coded:
            </p>
            <div className="flex flex-wrap gap-2">
              {CUE_LEGEND.map((c) => (
                <span key={c.type} className={`text-xs px-2 py-0.5 rounded ${c.color}`}>
                  {c.label}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Key Clause Panel */}
        {cambridgeMode && selectedSentence && (
          <div className="mb-6 bg-primary/5 border border-primary/30 rounded-xl p-5">
            <div className="flex items-start justify-between mb-3">
              <h3 className="text-sm font-semibold text-primary">
                Key Clause Analysis
              </h3>
              <button
                onClick={() => setSelectedSentence(null)}
                className="text-muted-foreground hover:text-foreground text-xs"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-muted-foreground italic mb-4 leading-relaxed">
              &ldquo;{selectedSentence.sentence}&rdquo;
            </p>
            <div className="grid grid-cols-3 gap-3 mb-4">
              {[
                { label: "Subject", value: selectedSentence.subject, color: "text-[var(--sand-ink)]" },
                { label: "Verb", value: selectedSentence.verb, color: "text-[var(--rose-ink)]" },
                { label: "Complement", value: selectedSentence.complement?.slice(0, 60) + "...", color: "text-[var(--sage-ink)]" },
              ].map((item) => (
                <div key={item.label} className="bg-background rounded-lg p-3">
                  <p className="text-xs text-muted-foreground mb-1">{item.label}</p>
                  <p className={`text-sm font-semibold ${item.color}`}>
                    {item.value || "—"}
                  </p>
                </div>
              ))}
            </div>
            {selectedSentence.modifiers.length > 0 && (
              <div>
                <p className="text-xs text-muted-foreground mb-1">
                  Key Modifiers:
                </p>
                <div className="flex flex-wrap gap-1">
                  {selectedSentence.modifiers.map((m, i) => (
                    <span
                      key={i}
                      className="text-xs bg-muted px-2 py-0.5 rounded-full"
                    >
                      {m}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {selectedSentence.rhetoricalCues.length > 0 && (
              <div className="mt-3 pt-3 border-t border-border">
                <p className="text-xs text-muted-foreground mb-1">
                  Rhetorical Cues Detected:
                </p>
                <div className="flex flex-wrap gap-1">
                  {selectedSentence.rhetoricalCues.map((c, i) => (
                    <span
                      key={i}
                      className={`text-xs px-2 py-0.5 rounded ${CUE_COLORS[c.type] ?? ""}`}
                    >
                      {c.type}: &ldquo;{c.word}&rdquo;
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Full-text fetch status */}
        {fetchingFull && (
          <div className="flex items-center gap-3 text-sm text-muted-foreground bg-card border border-border rounded-xl px-5 py-4 mb-6">
            <svg className="w-4 h-4 animate-spin shrink-0" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
            </svg>
            {statPearl ? "Loading the full article from StatPearls..." : "Loading full article from publisher..."}
          </div>
        )}
        {!fetchingFull && fetchError && (
          <div className="bg-card border border-border rounded-xl px-5 py-4 mb-6 text-sm">
            <p className="text-muted-foreground mb-2">{fetchError}</p>
            {fetchBlocked ? (
              <a
                href={article.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary text-xs hover:underline"
              >
                Read full article on {article.source} →
              </a>
            ) : null}
            <p className="text-xs text-muted-foreground mt-2 opacity-60">Showing excerpt below.</p>
          </div>
        )}
        {!fetchingFull && fullText && (
          <div className="flex items-center gap-2 text-xs text-[var(--sage-ink)] mb-6">
            <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/>
            </svg>
            Full article loaded from {article.source}
          </div>
        )}

        {/* Article Body */}
        {!quizMode && (
          <div className="reading-body mx-auto">
            {section ? (
              <SectionBody
                section={section}
                renderParagraph={renderParagraph}
                isRead={isRead}
                onRead={(r) => { watched.current.add(section.title); progress.mark(section.title, r); }}
                next={nextTitle}
                nextLabel={nextFocus ? `Next for ${progress.stage === "Resident" ? "residency" : progress.stage}` : "Next"}
                onNext={() => {
                  if (!isRead) progress.mark(section.title, true);
                  openSection(titles.indexOf(nextTitle));
                }}
                onQuiz={progress.read.length ? generateQuiz : undefined}
              />
            ) : (
              paragraphs.map((para, i) => renderParagraph(para, i))
            )}
          </div>
        )}

        {/* Quiz Mode */}
        {quizMode && (
          <div className="mt-4">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold">Comprehension Quiz</h2>
              <button
                onClick={() => {
                  setQuizMode(false);
                  setQuizResult(null);
                }}
                className="text-sm text-muted-foreground hover:text-foreground"
              >
                ← Back to Article
              </button>
            </div>

            {loadingQuiz ? (
              <div className="text-center py-16 text-muted-foreground">
                <Brain className="w-8 h-8 mx-auto mb-3 animate-pulse text-primary" />
                <p>{statPearl ? "Writing questions on the sections you've read..." : "Writing your comprehension questions..."}</p>
              </div>
            ) : (
              <div className="space-y-6">
                {stepQuestions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{quizError ?? "Couldn't make questions for this article. Try Quiz Me again."}</p>
                ) : (
                  <div className="bg-card border border-border rounded-[10px] p-5">
                    <SteppedQuiz key={stepQuestions[0].question} questions={stepQuestions} onSubmit={submitQuiz} allowSkip={reviewQuestions.length > 0} />
                  </div>
                )}

                {quizResult && Object.values(quizSections).some((s) => s.correct < s.total) && reviewQuestions.length > 0 && (
                  <div className="bg-card border border-border rounded-[10px] p-5">
                    <h3 className="text-sm font-semibold mb-3">Worth rereading</h3>
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(quizSections).filter(([, s]) => s.correct < s.total).map(([t, s]) => (
                        <button
                          key={t}
                          onClick={() => openSection(titles.indexOf(t))}
                          className="text-xs px-3 py-1.5 rounded-full border border-border text-primary hover:border-primary/40"
                        >
                          {t} · {s.correct} of {s.total} right
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {quizResult && (
                  <div className="bg-card border border-border rounded-[10px] p-6 text-center">
                    <div
                      className={`text-5xl font-bold mb-2 ${
                        quizResult.score >= 80
                          ? "text-[var(--sage-ink)]"
                          : quizResult.score >= 60
                          ? "text-[var(--sand-ink)]"
                          : "text-[var(--rose-ink)]"
                      }`}
                    >
                      {quizResult.correct}/{quizResult.total}
                    </div>
                    <p className="text-muted-foreground">{quizResult.score}% comprehension</p>
                    <p className="text-xs text-muted-foreground mt-3">
                      {quizResult.leveled === null
                        ? "Saving…"
                        : quizResult.leveled === -1
                        ? "Couldn't save this score."
                        : quizResult.leveled > 0
                        ? `Saved to your reading log. ${quizResult.leveled} answers counted toward your Level Up skills.`
                        : "Saved to your reading log."}
                      {quizResult.leveled !== null && quizResult.leveled > 0 && (
                        <> <Link href="/train/levels" className="text-primary hover:underline">See Level Up →</Link></>
                      )}
                    </p>
                    {quizResult.score < 70 && !statPearl && (
                      <p className="text-sm text-muted-foreground mt-3">
                        Re-read the article in Cambridge Mode to identify key
                        sentences and rhetorical cues.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
