"use client";

import { Suspense, useLayoutEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { cameFrom, subscribe, visit } from "@/lib/trail";

/** Pages worth naming on the Back link; the rest just say "Back". */
const NAMES: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/train": "Training Grounds",
  "/train/power": "Power Level",
  "/train/levels": "Level Up",
  "/train/words": "Word Bank",
  "/train/recall": "Memory Checks",
  "/train/lecture": "Lecture Ladder",
  "/train/vignette": "Vignette Speed",
  "/library": "Article Library",
  "/books": "My Books",
  "/speed": "Speed Trainer",
  "/grammar": "Grammar",
  "/cars": "CARS Prep",
  "/profile": "Profile",
};

/**
 * Goes to the page you came from; `fallback` is for a page you opened directly.
 * A task opened from today's list always leads back to the list, even after moving on from one task to the next.
 * `nested` is for a page inside a task (a book in My Books), which goes back one page like any other.
 */
export function BackLink({ fallback, iconOnly = false, nested = false, className }: { fallback: string; iconOnly?: boolean; nested?: boolean; className?: string }) {
  const pathname = usePathname();
  const fromToday = useSearchParams().get("from") === "today";
  const previous = useSyncExternalStore(subscribe, () => cameFrom(pathname), () => null);
  const href = fromToday && !nested ? "/dashboard" : previous ?? fallback;
  const path = href.split("?")[0];
  const label = fromToday && path === "/dashboard" ? "Back to today's list" : NAMES[path] ? `Back to ${NAMES[path]}` : "Back";
  return (
    <Link href={href} aria-label={iconOnly ? label : undefined} title={iconOnly ? label : undefined} className={className}>
      <ArrowLeft className="w-4 h-4" /> {!iconOnly && label}
    </Link>
  );
}

function Tracker() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  useLayoutEffect(() => {
    visit(search ? `${pathname}?${search}` : pathname);
  }, [pathname, search]);
  return null;
}

/** Mounted once per page, in the Sidebar. */
export function TrailTracker() {
  return (
    <Suspense fallback={null}>
      <Tracker />
    </Suspense>
  );
}
