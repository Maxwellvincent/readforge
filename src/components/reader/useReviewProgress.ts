"use client";

import { useEffect, useRef, useState } from "react";
import { DEFAULT_STAGE, type Stage } from "@/lib/reviewFocus";

const post = async (body: Record<string, unknown>) => {
  const res = await fetch("/api/statpearls/progress", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error("Not saved");
  return res.json();
};

export type SectionQuiz = Record<string, { correct: number; total: number }>;

/** Which sections of a StatPearls review you've read, kept on the server. */
export function useReviewProgress(id: string | null, ready: boolean, onLoad: (read: string[], stage: Stage) => void) {
  const [read, setRead] = useState<string[]>([]);
  const [quiz, setQuiz] = useState<SectionQuiz>({});
  const [stage, setStageState] = useState<Stage>(DEFAULT_STAGE);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (!id || !ready || started.current) return;
    started.current = true;
    post({ id, action: "open" })
      .then((d) => {
        // Keep anything marked while this was loading.
        setRead((r) => [...new Set([...d.read, ...r])]);
        setQuiz((q) => ({ ...d.quiz, ...q }));
        setStageState(d.stage);
        onLoad(d.read, d.stage);
      })
      .catch(() => setError("Couldn't load your progress on this article."));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, ready]);

  function mark(section: string, isRead: boolean) {
    const apply = (on: boolean) => setRead((r) => (on ? [...new Set([...r, section])] : r.filter((x) => x !== section)));
    apply(isRead);
    setError(null);
    post({ id, action: "mark", section, read: isRead }).catch(() => {
      apply(!isRead);
      setError("Couldn't save that section. Check your connection and try again.");
    });
  }

  function saveQuiz(result: SectionQuiz) {
    setQuiz((q) => ({ ...q, ...result }));
    post({ id, action: "quiz", quiz: result }).catch(() => setError("Couldn't save your results for each section."));
  }

  function setStage(next: Stage) {
    const before = stage;
    setStageState(next);
    setError(null);
    post({ action: "stage", stage: next }).catch(() => {
      setStageState(before);
      setError("Couldn't save your year. Try again.");
    });
  }

  return { read, quiz, stage, error, mark, saveQuiz, setStage };
}
