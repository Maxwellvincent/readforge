"use client";

import { useEffect, useState } from "react";

/**
 * Tapping a choice only selects it; nothing counts until `check` (a Check button, or Enter),
 * so a misclick can be changed. Selection resets by itself when `question` changes.
 * Give the choice buttons `aria-pressed={chosen === i}`: Enter relies on it.
 */
export function useAnswerPick(question: object | null | undefined, answered: boolean, onCheck: (i: number) => void) {
  const [pick, setPick] = useState<{ question: object; i: number } | null>(null);
  const chosen = !answered && pick && pick.question === question ? pick.i : null;

  function check() {
    if (chosen !== null) onCheck(chosen);
  }

  useEffect(() => {
    if (chosen === null) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Enter" || e.repeat) return;
      // Enter on some other control does that control's job (such as selecting a different choice).
      const control = e.target instanceof Element ? e.target.closest("button, a, input, textarea, select") : null;
      if (control && control.getAttribute("aria-pressed") !== "true") return;
      e.preventDefault();
      check();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return {
    chosen,
    choose: (i: number) => {
      if (question && !answered) setPick({ question, i });
    },
    check,
  };
}
