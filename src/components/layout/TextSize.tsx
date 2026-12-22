"use client";

import { useEffect, useState } from "react";

/** Reading text size (passages, questions, answers). Saved on this device. */
const STEPS = [0.9, 1, 1.12, 1.25, 1.4];
const KEY = "readforge:reading-scale";

export function TextSize() {
  const [i, setI] = useState(1);

  useEffect(() => {
    const saved = Number(localStorage.getItem(KEY));
    const at = STEPS.indexOf(saved);
    if (at >= 0) setI(at); // eslint-disable-line react-hooks/set-state-in-effect
  }, []);

  useEffect(() => {
    document.documentElement.style.setProperty("--reading-scale", String(STEPS[i]));
    localStorage.setItem(KEY, String(STEPS[i]));
  }, [i]);

  const btn = "w-8 h-7 rounded-md border border-border hover:bg-sidebar-accent disabled:opacity-40";
  return (
    <div className="flex items-center justify-between px-3 py-2 text-sm text-sidebar-foreground">
      <span>Text size</span>
      <div className="flex gap-1">
        <button className={`${btn} text-xs`} onClick={() => setI((v) => Math.max(0, v - 1))} disabled={i === 0} aria-label="Smaller reading text">
          A−
        </button>
        <button className={`${btn} text-base`} onClick={() => setI((v) => Math.min(STEPS.length - 1, v + 1))} disabled={i === STEPS.length - 1} aria-label="Larger reading text">
          A+
        </button>
      </div>
    </div>
  );
}
