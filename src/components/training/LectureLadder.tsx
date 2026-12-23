"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { GraduationCap, Eye, Lightbulb, Upload, CheckCircle2, Zap, Layers, AlertTriangle, Trash2, Pencil, Check } from "lucide-react";
import type { AnswerGrade, Ladder, LectureSection, RecapGrade } from "@/lib/training/ai";
import type { Lecture, LectureSummary } from "@/lib/training/lectures";
import { openIdeas, type RecapUnit } from "@/lib/training/recap";
import { sectionForAI } from "@/lib/training/slides";
import { deletePdf, getPdf, savePdf } from "@/lib/training/slideStore";
import { NextOnToday, useFromToday } from "./NextOnToday";
import { LectureText, SlideViewer } from "./lecture/SlideViewer";
import { SKILLS, wordCount, wpm, type Domain, type ErrorTag } from "@/lib/training/skills";
import { cn } from "@/lib/utils";
import {
  api,
  DomainToggle,
  ErrorBox,
  ErrorTagList,
  fmt,
  GhostButton,
  PageHeader,
  Panel,
  PrimaryButton,
  ScorePill,
  TextArea,
  useStopwatch,
  useTrainingProfile,
} from "./shared";
import { Dictate, joinSpoken } from "./Dictate";
import { RecapResult } from "./RecapResult";

type Phase = "setup" | "sections" | "read" | "ladder" | "done";
type Mode = "quick" | "full";

// Quick pass: the three rungs that carry the most for long lectures.
// Plain-words summary, the why, then closed-book rebuild.
const QUICK_SKILLS = ["literal", "mechanism", "reconstruction"];
const WEAK_SCORE = 70;

interface StepResult {
  skill: string;
  score: number;
  hints: number;
  feedback: string;
  expected: string;
  tags: ErrorTag[];
  answer: string;
  /** Ideas this answer explained, and whether slides or a hint were used to write it. */
  covered: string[];
  helped: boolean;
  recap?: RecapGrade;
}

export function LectureLadder() {
  const fromToday = useFromToday();
  const profile = useTrainingProfile();
  const [phase, setPhase] = useState<Phase>("setup");
  const [domain, setDomain] = useState<Domain>("medical");
  const [pasted, setPasted] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [lectureTitle, setLectureTitle] = useState("");
  const [sections, setSections] = useState<LectureSection[]>([]);
  const [doneSections, setDoneSections] = useState<Set<number>>(new Set());
  const [weakSections, setWeakSections] = useState<Set<number>>(new Set());
  const [mode, setMode] = useState<Mode>("quick");
  const [sectionMode, setSectionMode] = useState<Mode | "deeper">("quick");
  const [current, setCurrent] = useState(0);
  const [ladder, setLadder] = useState<Ladder | null>(null);
  const ladderPromise = useRef<Promise<Ladder> | null>(null);
  const [step, setStep] = useState(0);
  const [answer, setAnswer] = useState("");
  const [hintsShown, setHintsShown] = useState(0);
  const [peeks, setPeeks] = useState(0);
  const [peeking, setPeeking] = useState(false);
  const [peekedStep, setPeekedStep] = useState(false);
  const [listening, setListening] = useState(false);
  const [grade, setGrade] = useState<StepResult | null>(null);
  const [results, setResults] = useState<StepResult[]>([]);
  const [readSeconds, setReadSeconds] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The saved copy of this lecture, so you can come back to it.
  const [lectureId, setLectureId] = useState<string | null>(null);
  const autoTitle = useRef("");
  // The PDF just uploaded (also kept in this browser for later), and whether the lecture was split slide by slide.
  const [pdfFile, setPdfFile] = useState<Blob | null>(null);
  const [, setSlideCount] = useState<number | null>(null);
  // Slide text is hidden by default so the slide is the focus; open it when you need it. Remembered.
  const [bigSlides, setBigSlides] = useState(true);
  useEffect(() => {
    if (localStorage.getItem("readforge:lecture-show-text") === "1") setBigSlides(false); // eslint-disable-line react-hooks/set-state-in-effect
  }, []);
  const toggleText = () =>
    setBigSlides((b) => {
      localStorage.setItem("readforge:lecture-show-text", b ? "1" : "0");
      return !b;
    });
  // Which slide of the section is showing, and which ones you've looked at (all of them before answering).
  const [slideAt, setSlideAt] = useState(0);
  const [seenSlides, setSeenSlides] = useState<Set<number>>(new Set([0]));
  const goSlide = (i: number) => {
    setSlideAt(i);
    setSeenSlides((s) => new Set(s).add(i));
  };
  const [redoing, setRedoing] = useState(false);
  const session = useStopwatch(phase !== "setup" && phase !== "sections");
  const reading = useStopwatch(phase === "read");

  const section = sections[current];
  const hasSlides = !!section?.slides?.length;
  const slideCountHere = section?.slides?.length ?? 0;
  const unseen = hasSlides ? slideCountHere - [...seenSlides].filter((i) => i < slideCountHere).length : 0;
  const slidePart = (i: number) => section?.parts?.[i] ?? section?.text ?? "";
  const items = !ladder
    ? []
    : sectionMode === "quick"
      ? ladder.items.filter((it) => QUICK_SKILLS.includes(it.skill))
      : sectionMode === "deeper"
        ? // after a quick pass: the four middle rungs, then rebuild it again
          ladder.items.filter((it) => !["literal", "mechanism"].includes(it.skill))
        : ladder.items;
  const item = items[step];
  const sectionWeak = results.some((r) => r.score < WEAK_SCORE);
  const isReconstruction = item?.skill === "reconstruction";
  // Ideas already explained from memory count in the last step; ones written with the slides or a hint are asked again.
  const fromMemory = results.filter((r) => !r.helped);
  const coveredIds = [...new Set(fromMemory.flatMap((r) => r.covered))];
  const ideas = openIdeas(ladder?.ideaUnits ?? [], coveredIds);
  const helpedIds = new Set(results.filter((r) => r.helped).flatMap((r) => r.covered));
  const hintCap = item ? profile?.hints[item.skill] ?? 2 : 0;

  // "Quick pass this chapter" from My Books hands over the chapter text.
  useEffect(() => {
    const raw = sessionStorage.getItem("lecture-text");
    if (!raw) return;
    sessionStorage.removeItem("lecture-text");
    const { title, sections: handed } = JSON.parse(raw) as { title: string; sections: LectureSection[] };
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLectureTitle(title);
    setDomain("nonmedical");
    setSections(handed);
    setPhase("sections");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // "Continue" from the dashboard plan: /train/lecture?continue=<id>
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("continue");
    if (!id) return;
    params.delete("continue");
    window.history.replaceState(null, "", `${window.location.pathname}${params.size ? `?${params}` : ""}`);
    void resume(id);
  }, []);

  async function upload() {
    setLoading(true);
    setError(null);
    try {
      const form = new FormData();
      if (pasted.trim()) form.set("text", pasted);
      else if (file) form.set("file", file);
      const res = await fetch("/api/training/lecture", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Upload failed");
      if (!Array.isArray(data.sections) || !data.sections.length) throw new Error("Couldn't split that lecture into sections. Try again, or paste the text.");
      const title = lectureTitle.trim() || (file ? titleFromFile(file.name) : "Lecture");
      const pdf = !pasted.trim() && file && file.name.toLowerCase().endsWith(".pdf") ? file : null;
      setPdfFile(pdf);
      setSlideCount(data.slideCount ?? null);
      setLectureId(null);
      setSections(data.sections);
      setLectureTitle(title);
      setDoneSections(new Set());
      setWeakSections(new Set());
      setPhase("sections");
      api<{ id: string | null }>("/api/training/lectures", { action: "create", title, domain, sections: data.sections, slideCount: data.slideCount })
        .then((r) => {
          setLectureId(r.id);
          if (r.id && pdf && data.slideCount) savePdf(r.id, pdf).catch(() => {});
        })
        .catch(() => setError("Couldn't save this lecture for later, but you can still work through it now."));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setLoading(false);
    }
  }

  /** Redo a lecture saved before slides were kept: split its PDF again, slide by slide. Progress starts over. */
  async function redoFromPdf(f: File) {
    if (!lectureId) return;
    setRedoing(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("file", f);
      const res = await fetch("/api/training/lecture", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Upload failed");
      if (!Array.isArray(data.sections) || !data.sections.length || !data.slideCount) throw new Error("Couldn't read slides from that PDF.");
      await api("/api/training/lectures", { action: "replace", id: lectureId, sections: data.sections, slideCount: data.slideCount });
      await savePdf(lectureId, f).catch(() => {});
      setPdfFile(f);
      setSlideCount(data.slideCount);
      setSections(data.sections);
      setDoneSections(new Set());
      setWeakSections(new Set());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't redo that lecture");
    } finally {
      setRedoing(false);
    }
  }

  async function resume(id: string) {
    setLoading(true);
    setError(null);
    try {
      const l = await api<Lecture>(`/api/training/lectures?id=${encodeURIComponent(id)}`);
      setLectureId(l.id);
      setPdfFile(null);
      setSlideCount(l.slideCount ?? null);
      setLectureTitle(l.title);
      setDomain(l.domain);
      setSections(l.sections);
      setDoneSections(new Set(l.done));
      setWeakSections(new Set(l.weak));
      setPhase("sections");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't open that lecture");
    } finally {
      setLoading(false);
    }
  }

  function openSection(i: number, m: Mode | "deeper" = mode, reuse?: Ladder) {
    setCurrent(i);
    setSectionMode(m);
    setLadder(reuse ?? null);
    setStep(0);
    setResults([]);
    setPeeks(0);
    setGrade(null);
    setAnswer("");
    setHintsShown(0);
    setPeeking(false);
    setPeekedStep(false);
    setSlideAt(0);
    setSeenSlides(new Set([0]));
    reading.reset();
    if (reuse) {
      // Going deeper on a section just read: skip straight to the questions.
      ladderPromise.current = Promise.resolve(reuse);
      setReadSeconds(0);
      setPhase("ladder");
      return;
    }
    // Build questions while the student reads.
    ladderPromise.current = api<Ladder>("/api/training/ai", { action: "buildLadder", section: sectionForAI(sections[i]) });
    ladderPromise.current.then(setLadder).catch((e) => setError(e.message));
    setPhase("read");
  }

  async function doneReading() {
    setReadSeconds(reading.seconds);
    setPhase("ladder");
    if (!ladder && ladderPromise.current) {
      setLoading(true);
      try {
        setLadder(await ladderPromise.current);
      } finally {
        setLoading(false);
      }
    }
  }

  async function submit() {
    if (!item || !ladder || !section) return;
    setLoading(true);
    setError(null);
    try {
      let result: StepResult;
      if (isReconstruction) {
        const g = await api<RecapGrade>("/api/training/ai", {
          action: "gradeRecap",
          sourceText: sectionForAI(section).text,
          ideaUnits: ladder.ideaUnits,
          answer,
          earlier: fromMemory.map((r) => r.answer),
          covered: coveredIds,
        });
        result = { skill: item.skill, score: g.score, hints: 0, feedback: g.feedback, expected: item.expected, tags: g.errorTags, answer, covered: [], helped: false, recap: g };
      } else {
        const g = await api<AnswerGrade>("/api/training/ai", {
          action: "gradeAnswer",
          skill: item.skill,
          question: item.question,
          expected: item.expected,
          answer,
          context: sectionForAI(section).text,
          ideaUnits: ladder.ideaUnits,
        });
        // Each hint used costs 15 points so cued and independent scores stay honest.
        const score = Math.max(0, g.score - hintsShown * 15);
        result = { skill: item.skill, score, hints: hintsShown, feedback: g.feedback, expected: item.expected, tags: g.errorTags, answer, covered: g.covered, helped: peekedStep || hintsShown > 0 };
      }
      setGrade(result);
      setResults((r) => [...r, result]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Grading failed");
    } finally {
      setLoading(false);
    }
  }

  async function next() {
    if (!ladder || !section) return;
    if (step + 1 < items.length) {
      setStep(step + 1);
      setAnswer("");
      setHintsShown(0);
      setGrade(null);
      setPeeking(false);
      setPeekedStep(false);
      return;
    }
    // Section finished: save.
    setLoading(true);
    try {
      const words = wordCount(section.text);
      await api("/api/training/save", {
        mode: "lecture",
        domain,
        title: `${lectureTitle}: ${section.title}`,
        data: { section, ladder, results, peeks, mode: sectionMode },
        attempts: results.map((r, i) => ({
          skill: r.skill,
          score: r.score,
          hints_used: r.hints,
          error_tags: r.tags,
          // first step carries the timed read
          ...(i === 0 && readSeconds > 0 ? { seconds: readSeconds, words, rereads: peeks } : {}),
        })),
        recallItems: [
          {
            title: section.title,
            prompt: `Explain "${section.title}" from memory: what it says and how the pieces connect.`,
            source_text: sectionForAI(section).text,
            idea_units: ladder.ideaUnits,
          },
        ],
      });
      const done = new Set(doneSections).add(current);
      const weak = new Set(weakSections);
      if (results.some((r) => r.score < WEAK_SCORE)) weak.add(current);
      else weak.delete(current);
      setDoneSections(done);
      setWeakSections(weak);
      if (lectureId) api("/api/training/lectures", { action: "progress", id: lectureId, done: [...done], weak: [...weak] }).catch(() => {});
      setPhase("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={cn("mx-auto", hasSlides && (phase === "read" || phase === "ladder") ? "px-6 py-6 max-w-[1800px]" : "p-8 max-w-3xl")}>
      <PageHeader
        title="Lecture Ladder"
        subtitle="Quick pass (3 steps) for whole lectures: plain words → why → rebuild it closed-book. Full ladder (7 levels) for the sections you miss."
        icon={<GraduationCap className="w-6 h-6 text-sky-400" />}
      />

      {phase !== "setup" && (
        <div className="flex justify-end -mt-4 mb-3 text-sm text-muted-foreground font-mono">
          Session {fmt(session.seconds)} {session.seconds >= 15 * 60 && "· 15 min reached, finish this section and switch to vignettes"}
        </div>
      )}

      {phase === "setup" && <SavedLectures onOpen={resume} />}

      {phase === "setup" && (
        <Panel className="space-y-5">
          <p className="font-semibold">New lecture</p>
          <div>
            <p className="text-sm font-medium mb-2">Lecture title</p>
            <input
              value={lectureTitle}
              onChange={(e) => setLectureTitle(e.target.value)}
              placeholder="e.g. Renal tubular physiology"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
            />
          </div>
          <div>
            <p className="text-sm font-medium mb-2">Upload a lecture PDF</p>
            <label className="flex items-center gap-3 border border-dashed border-border rounded-xl px-4 py-4 cursor-pointer hover:bg-accent">
              <Upload className="w-4 h-4" />
              <span className="text-sm">{file ? file.name : "Choose a PDF or .txt file"}</span>
              <input type="file" accept=".pdf,.txt,.md" className="hidden" onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setFile(f);
                  // Fill the title from the file name, unless you've typed your own.
                  if (f && (!lectureTitle.trim() || lectureTitle === autoTitle.current)) {
                    autoTitle.current = titleFromFile(f.name);
                    setLectureTitle(autoTitle.current);
                  }
                }} />
            </label>
          </div>
          <div>
            <p className="text-sm font-medium mb-2">…or paste the text</p>
            <TextArea rows={6} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="Paste lecture text" />
          </div>
          <DomainToggle value={domain} onChange={setDomain} />
          <p className="text-xs text-muted-foreground">
            Pick a lecture you haven&apos;t studied yet. The AI won&apos;t simplify the text for you; you do the translating.
          </p>
          <ErrorBox message={error} />
          <PrimaryButton loading={loading} disabled={!file && pasted.trim().length < 200} onClick={upload}>
            Split into sections
          </PrimaryButton>
        </Panel>
      )}

      {(phase === "sections" || phase === "done") && (
        <div className="space-y-3">
          <LectureTitle
            title={lectureTitle}
            onSave={(t) => {
              setLectureTitle(t);
              if (lectureId) void api("/api/training/lectures", { action: "rename", id: lectureId, title: t }).catch(() => {});
            }}
          />
          {phase === "done" && (
            <Panel className="border-emerald-500/30">
              <p className="font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Section saved
              </p>
              <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
                {results.map((r) => (
                  <div key={r.skill} className="flex items-center justify-between bg-muted/40 rounded-lg px-3 py-2 text-sm">
                    <span>{SKILLS[r.skill as keyof typeof SKILLS]?.label}</span>
                    <ScorePill score={r.score} />
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground mt-3">
                Read at {wpm(wordCount(section?.text ?? ""), readSeconds)} wpm · peeked {peeks}× · memory checks in about a day, a week and a month.
              </p>
              {sectionMode === "quick" && sectionWeak && ladder && (
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <p className="text-sm text-amber-500 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" /> Something didn&apos;t land here. Worth the full ladder.
                  </p>
                  <GhostButton onClick={() => openSection(current, "deeper", ladder)}>
                    <Layers className="w-4 h-4" /> Go deeper (4 more levels + rebuild)
                  </GhostButton>
                </div>
              )}
            </Panel>
          )}
          {phase === "done" && <NextOnToday current="lecture" />}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex rounded-xl border border-border p-1 text-sm">
              {(["quick", "full"] as Mode[]).map((m) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={cn("px-3 py-1.5 rounded-lg flex items-center gap-1.5", mode === m ? "bg-sky-500/15 text-sky-500" : "text-muted-foreground")}
                >
                  {m === "quick" ? <Zap className="w-3.5 h-3.5" /> : <Layers className="w-3.5 h-3.5" />}
                  {m === "quick" ? "Quick pass · 3 steps" : "Full ladder · 7 levels"}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              {mode === "quick"
                ? `About ${Math.max(1, Math.round(sections.length * 3))} min for all ${sections.length} sections.`
                : "Deep work. Pick one or two sections, not all of them."}
            </p>
          </div>
          <p className="text-sm text-muted-foreground">
            Quick pass the whole lecture, then go deeper only where it says something didn&apos;t land.
            {lectureId && " Your progress is saved, so you can leave and continue later."}
          </p>
          {lectureId && !sections.some((s) => s.parts?.length) && (
            <Panel className="border-amber-500/30 space-y-2">
              <p className="text-sm">
                {sections.some((s) => s.slides?.length)
                  ? "This lecture was split before the app learned to read tables and two-column slides in order, so some text may be jumbled."
                  : "This lecture was split before the app kept slide titles, bullets and the slides themselves, so some sections may read as cut off."}{" "}
                Redo it to fix that. Your progress on it starts over.
              </p>
              <div className={cn("flex flex-wrap items-center gap-4 text-sm", redoing && "opacity-50 pointer-events-none")}>
                {sections.some((s) => s.slides?.length) && (
                  <button
                    className="inline-flex items-center gap-2 text-primary hover:underline"
                    onClick={async () => {
                      const blob = await getPdf(lectureId);
                      if (blob) void redoFromPdf(new File([blob], "lecture.pdf", { type: "application/pdf" }));
                      else setError("The PDF isn't saved on this device. Choose it below.");
                    }}
                  >
                    <Layers className="w-4 h-4" /> {redoing ? "Redoing…" : "Redo with the PDF saved on this device"}
                  </button>
                )}
                <label className="inline-flex items-center gap-2 text-primary cursor-pointer hover:underline">
                  <Upload className="w-4 h-4" /> Choose the lecture PDF
                  <input
                    type="file"
                    accept=".pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void redoFromPdf(f);
                    }}
                  />
                </label>
              </div>
              <ErrorBox message={error} />
            </Panel>
          )}
          {sections.map((s, i) => (
            <button
              key={i}
              onClick={() => openSection(i)}
              className={cn(
                "w-full text-left bg-card border border-border rounded-2xl p-4 hover:border-sky-500/40 transition-colors",
                doneSections.has(i) && !weakSections.has(i) && "opacity-60"
              )}
            >
              <p className="font-medium flex items-center gap-2">
                {doneSections.has(i) &&
                  (weakSections.has(i) ? (
                    <AlertTriangle className="w-4 h-4 text-amber-500" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ))}
                {i + 1}. {s.title}
              </p>
              <p className="text-xs text-muted-foreground">
                {wordCount(s.text)} words
                {s.slides?.length ? ` · slide${s.slides.length > 1 ? "s" : ""} ${s.slides[0]}${s.slides.length > 1 ? `–${s.slides[s.slides.length - 1]}` : ""}` : ""}
              </p>
            </button>
          ))}
          <Link href={fromToday ? "/dashboard" : "/train"} className="inline-block text-sm text-muted-foreground hover:text-foreground mt-2">
            End session
          </Link>
        </div>
      )}

      {phase === "read" && section && !hasSlides && (
        <Panel>
          <div className="flex items-center justify-between mb-4">
            <p className="font-semibold">{section.title}</p>
            <span className="font-mono text-sm">{fmt(reading.seconds)}</span>
          </div>
          <span hidden data-capture-source={lectureTitle || "Lecture"} />
          <LectureText text={section.text} className="reading" />
          <PrimaryButton className="mt-6" onClick={doneReading}>
            Done reading
          </PrimaryButton>
        </Panel>
      )}

      {phase === "read" && section && hasSlides && (
        <div className="space-y-4">
          <span hidden data-capture-source={lectureTitle || "Lecture"} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-lg font-semibold">{section.title}</p>
            <div className="flex items-center gap-4">
              <span className="font-mono text-sm">{fmt(reading.seconds)}</span>
              <PrimaryButton onClick={doneReading} disabled={unseen > 0}>
                {unseen > 0 ? `Look at all ${slideCountHere} slides first (${unseen} left)` : "Done reading"}
              </PrimaryButton>
            </div>
          </div>
          <div className={cn("grid gap-6 items-start", !bigSlides && "xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]")}>
            <Panel className="p-4">
              <SlideViewer
                lectureId={lectureId}
                file={pdfFile}
                slides={section.slides!}
                visual={section.visual}
                large={bigSlides}
                onToggleLarge={toggleText}
                index={slideAt}
                onIndex={goSlide}
                seen={seenSlides}
              />
            </Panel>
            {!bigSlides && (
              <Panel className="xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] overflow-y-auto">
                <p className="text-xs uppercase tracking-wider text-muted-foreground mb-3">
                  Text from slide {section.slides![slideAt]}
                </p>
                <LectureText text={slidePart(slideAt) || "(No text on this slide; it's all in the picture.)"} className="reading" />
                {section.parts && (
                  <details className="mt-5 text-sm">
                    <summary className="cursor-pointer text-muted-foreground">All the text in this section</summary>
                    <LectureText text={section.text} className="mt-3 text-sm leading-7" />
                  </details>
                )}
              </Panel>
            )}
          </div>
          {unseen > 0 && (
            <p className="text-sm text-muted-foreground">
              This section has {slideCountHere} slides. The questions cover all of them, so flip through each one before you start.
            </p>
          )}
        </div>
      )}

      {phase === "ladder" && section && (
        <div className="space-y-4">
          {/* Ladder progress */}
          <div className="flex gap-1.5">
            {items.map((it, i) => (
              <div
                key={i}
                title={SKILLS[it.skill]?.label}
                className={cn("h-1.5 flex-1 rounded-full", i < step ? "bg-sky-400" : i === step ? "bg-sky-400/50" : "bg-muted")}
              />
            ))}
          </div>

          {!item ? (
            <Panel>
              <p className="text-sm text-muted-foreground">{error ?? "Building your ladder…"}</p>
            </Panel>
          ) : (
            <div className={cn(hasSlides && "grid gap-6 items-start xl:grid-cols-2")}>
            <Panel className="space-y-4">
              <div>
                <p className="text-xs uppercase tracking-wider text-sky-400">
                  {sectionMode === "quick" ? "Step" : "Level"} {step + 1} of {items.length} · {SKILLS[item.skill]?.label}
                </p>
                <p className="font-medium mt-1">{isReconstruction ? "From memory, fill in what's left." : item.question}</p>
              </div>

              {!isReconstruction && (
                <div>
                  <GhostButton
                    onClick={() => {
                      if (!peeking) setPeeks((p) => p + 1);
                      if (!grade) setPeekedStep(true);
                      setPeeking(!peeking);
                    }}
                  >
                    <Eye className="w-4 h-4" /> {peeking ? (hasSlides ? "Hide slides" : "Hide text") : hasSlides ? "Look back at the slides" : "Look back at text"}
                  </GhostButton>
                  {peeking && !hasSlides && (
                    <div className="mt-3 bg-muted/30 rounded-xl p-4">
                      <LectureText text={section.text} className="text-sm leading-7" />
                    </div>
                  )}
                </div>
              )}
              {isReconstruction && (
                <StillToExplain explained={ideas.explained} missing={ideas.missing} helpedIds={helpedIds} />
              )}

              <div className="space-y-2">
                <TextArea rows={isReconstruction ? 6 : 4} value={answer} onChange={(e) => setAnswer(e.target.value)} disabled={!!grade} />
                {!grade && !loading && <Dictate key={step} onText={(t) => setAnswer((a) => joinSpoken(a, t))} onListening={setListening} />}
              </div>

              {!grade && !isReconstruction && (
                <div className="space-y-2">
                  {item.hints.slice(0, hintsShown).map((h, i) => (
                    <p key={i} className="text-sm bg-yellow-500/10 border border-yellow-500/20 rounded-xl px-3 py-2">
                      <Lightbulb className="w-3.5 h-3.5 inline mr-1 text-yellow-400" /> {h}
                    </p>
                  ))}
                  {hintCap > hintsShown ? (
                    <GhostButton onClick={() => setHintsShown((n) => n + 1)}>
                      <Lightbulb className="w-4 h-4" /> Hint ({hintCap - hintsShown} left, costs 15 pts)
                    </GhostButton>
                  ) : hintCap === 0 ? (
                    <p className="text-xs text-muted-foreground">No hints at this level. Your recent scores here are strong.</p>
                  ) : null}
                </div>
              )}

              <ErrorBox message={error} />

              {!grade ? (
                <PrimaryButton loading={loading} disabled={listening || answer.trim().length < 3} onClick={submit}>
                  {listening ? "Stop the mic to check" : "Check"}
                </PrimaryButton>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <ScorePill score={grade.score} />
                    <ErrorTagList tags={grade.tags} />
                  </div>
                  <p className="text-sm">{grade.feedback}</p>
                  {grade.recap && <RecapResult grade={grade.recap} />}
                  <details className="text-sm text-muted-foreground">
                    <summary className="cursor-pointer">Model answer</summary>
                    <p className="mt-2">{grade.expected}</p>
                  </details>
                  <PrimaryButton loading={loading} onClick={next}>
                    {step + 1 < items.length ? "Next" : "Finish section"}
                  </PrimaryButton>
                </div>
              )}
            </Panel>
            {hasSlides && (
              <div className="xl:sticky xl:top-4">
                {isReconstruction ? (
                  <Panel className="text-sm text-muted-foreground">
                    Slides locked for this step, so what you write comes from memory.
                  </Panel>
                ) : peeking ? (
                  <Panel className="p-4 space-y-4">
                    <SlideViewer
                      lectureId={lectureId}
                      file={pdfFile}
                      slides={section.slides!}
                      visual={section.visual}
                      index={slideAt}
                      onIndex={goSlide}
                      seen={seenSlides}
                    />
                    <details className="text-sm">
                      <summary className="cursor-pointer text-muted-foreground">Text from this slide</summary>
                      <LectureText text={slidePart(slideAt)} className="mt-2 text-sm leading-7" />
                    </details>
                  </Panel>
                ) : (
                  <Panel className="text-sm text-muted-foreground">
                    Slides hidden. Answer from memory first; &ldquo;Look back at the slides&rdquo; shows them here (it counts as a peek).
                  </Panel>
                )}
              </div>
            )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The last step: what you've already explained, and the big ideas still to say from memory. */
function StillToExplain({ explained, missing, helpedIds }: { explained: RecapUnit[]; missing: RecapUnit[]; helpedIds: Set<string> }) {
  return (
    <div className="space-y-4 text-sm">
      {explained.length > 0 && (
        <div className="space-y-1.5">
          <p className="font-medium">Already counted from your earlier answers</p>
          {explained.map((u) => (
            <p key={u.id} className="flex items-start gap-2 text-muted-foreground">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" /> {u.text}
            </p>
          ))}
        </div>
      )}
      <div className="space-y-1.5">
        <p className="font-medium">{explained.length ? "Still to explain" : "Explain these"}</p>
        <ul className="list-disc pl-5 space-y-1">
          {missing.map((u) => (
            <li key={u.id}>
              {u.ask}
              {helpedIds.has(u.id) && <span className="text-muted-foreground"> (you had this with help, so say it once from memory)</span>}
            </li>
          ))}
          {explained.length + missing.length > 1 && <li>How do these ideas fit together?</li>}
        </ul>
      </div>
      <p className="text-muted-foreground">A sentence for each is enough. Small facts are optional and don&apos;t change your score.</p>
    </div>
  );
}

/** A lecture's name with a pencil to rename it. */
function LectureTitle({ title, onSave, compact }: { title: string; onSave: (t: string) => void; compact?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const save = () => {
    const t = draft.trim();
    if (t && t !== title) onSave(t);
    setEditing(false);
  };
  if (editing)
    return (
      <div className="flex items-center gap-2">
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") setEditing(false);
          }}
          className={cn("flex-1 min-w-0 rounded-lg border border-border bg-background px-2 py-1", compact ? "text-sm" : "text-lg font-semibold")}
        />
        <button onClick={save} aria-label="Save name" className="p-1.5 rounded-lg hover:bg-muted">
          <Check className="w-4 h-4 text-emerald-500" />
        </button>
      </div>
    );
  return (
    <div className="flex items-center gap-1.5 min-w-0">
      <p className={cn("truncate", compact ? "font-medium" : "text-lg font-semibold")}>{title || "Lecture"}</p>
      <button
        onClick={() => {
          setDraft(title);
          setEditing(true);
        }}
        aria-label="Rename lecture"
        title="Rename"
        className="p-1 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground shrink-0"
      >
        <Pencil className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

/** "Renal_Physiology-Lecture 3 (2).pdf" → "Renal Physiology Lecture 3" */
function titleFromFile(name: string) {
  return (
    name
      .replace(/\.[^.]+$/, "")
      .replace(/\s*\(\d+\)$/, "")
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim() || "Lecture"
  );
}

/** Lectures you've uploaded before: continue any of them. Newest activity first. */
function SavedLectures({ onOpen }: { onOpen: (id: string) => void }) {
  const [lectures, setLectures] = useState<LectureSummary[] | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "progress" | "finished">("all");
  const [page, setPage] = useState(0);

  useEffect(() => {
    api<{ lectures: LectureSummary[] }>("/api/training/lectures")
      .then((d) => setLectures(d.lectures))
      .catch(() => setLectures([]));
  }, []);

  if (!lectures?.length) return null;
  const finished = (l: LectureSummary) => l.done.length >= l.sectionCount;
  const shown = lectures
    .filter((l) => (filter === "all" ? true : filter === "finished" ? finished(l) : !finished(l)))
    .filter((l) => !q || l.title.toLowerCase().includes(q.toLowerCase()));
  const PER = 6;
  const pages = Math.max(1, Math.ceil(shown.length / PER));
  const slice = shown.slice(page * PER, page * PER + PER);

  async function remove(id: string) {
    setLectures((ls) => (ls ?? []).filter((l) => l.id !== id));
    void deletePdf(id);
    await api("/api/training/lectures", { action: "delete", id }).catch(() => {});
  }

  return (
    <Panel className="mb-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <p className="font-semibold">Your lectures ({lectures.length})</p>
        <div className="flex rounded-xl border border-border p-1 text-sm">
          {(
            [
              ["all", "All"],
              ["progress", "In progress"],
              ["finished", "Finished"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              onClick={() => {
                setFilter(k);
                setPage(0);
              }}
              className={cn("px-3 py-1 rounded-lg", filter === k ? "bg-sky-500/15 text-sky-500" : "text-muted-foreground")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {lectures.length > PER && (
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(0);
          }}
          placeholder="Search your lectures"
          className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm mb-3"
        />
      )}
      <div className="divide-y divide-border">
        {slice.map((l) => (
          <div key={l.id} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <LectureTitle
                compact
                title={l.title}
                onSave={(t) => {
                  setLectures((ls) => (ls ?? []).map((x) => (x.id === l.id ? { ...x, title: t } : x)));
                  void api("/api/training/lectures", { action: "rename", id: l.id, title: t }).catch(() => {});
                }}
              />
              <div className="flex items-center gap-2 mt-1">
                <div className="h-1.5 w-28 rounded-full bg-muted overflow-hidden">
                  <div className="h-full bg-sky-500" style={{ width: `${Math.round((l.done.length / Math.max(1, l.sectionCount)) * 100)}%` }} />
                </div>
                <p className="text-xs text-muted-foreground">
                  {l.done.length}/{l.sectionCount} sections
                  {l.weak.length > 0 && ` · ${l.weak.length} to go deeper on`} · {new Date(l.updatedAt).toLocaleDateString()}
                </p>
              </div>
            </div>
            <GhostButton onClick={() => onOpen(l.id)}>{l.done.length ? "Continue" : "Start"}</GhostButton>
            <button onClick={() => remove(l.id)} aria-label="Delete lecture" className="text-muted-foreground hover:text-destructive">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
        {!slice.length && <p className="text-sm text-muted-foreground py-2">Nothing here.</p>}
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm mt-3">
          <GhostButton onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}>
            Prev
          </GhostButton>
          <span className="text-muted-foreground">
            {page + 1} / {pages}
          </span>
          <GhostButton onClick={() => setPage((p) => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1}>
            Next
          </GhostButton>
        </div>
      )}
    </Panel>
  );
}
