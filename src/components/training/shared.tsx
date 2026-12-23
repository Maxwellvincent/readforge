"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { VignetteSpot } from "@/lib/training/guided";
import type { ErrorTag } from "@/lib/training/skills";
import { ERROR_TAGS } from "@/lib/training/skills";
import { BackLink } from "@/components/layout/BackLink";

export async function api<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data as T;
}

export interface TrainingProfile {
  hints: Record<string, number>;
  vignetteLevel: number;
  /** How much help vignettes give you, and case length; null before your first guided block. */
  vignetteSpot: VignetteSpot | null;
  dueRecall: number;
  firstSessionAt: string | null;
  pilotWeek: number;
}

export function useTrainingProfile() {
  const [profile, setProfile] = useState<TrainingProfile | null>(null);
  useEffect(() => {
    api<TrainingProfile>("/api/training/profile")
      .then(setProfile)
      .catch(() => setProfile({ hints: {}, vignetteLevel: 1, vignetteSpot: null, dueRecall: 0, firstSessionAt: null, pilotWeek: 1 }));
  }, []);
  return profile;
}

// Stopwatch that starts when `running` turns true. Returns elapsed seconds.
export function useStopwatch(running: boolean) {
  const [seconds, setSeconds] = useState(0);
  const start = useRef<number | null>(null);
  useEffect(() => {
    if (!running) return;
    start.current = Date.now() - seconds * 1000;
    const id = setInterval(() => {
      setSeconds(Math.floor((Date.now() - (start.current ?? Date.now())) / 1000));
    }, 250);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);
  const reset = () => {
    setSeconds(0);
    start.current = Date.now();
  };
  return { seconds, reset };
}

export function fmt(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function PageHeader({
  title,
  subtitle,
  icon,
  back = "/train",
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  /** Where Back goes when this page was opened directly. */
  back?: string;
}) {
  return (
    <div className="mb-6">
      <BackLink fallback={back} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-3" />
      <div className="flex items-center gap-2">
        {icon}
        <h1 className="text-2xl font-bold">{title}</h1>
      </div>
      {subtitle && <p className="text-muted-foreground mt-1">{subtitle}</p>}
    </div>
  );
}

export function Panel({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("bg-card border border-border rounded-2xl p-6", className)}>{children}</div>;
}

export function PrimaryButton({
  children,
  loading,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) {
  return (
    <button
      {...props}
      disabled={props.disabled || loading}
      className={cn(
        "inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground font-medium text-sm hover:opacity-90 disabled:opacity-50 transition-opacity",
        className
      )}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin" />}
      {children}
    </button>
  );
}

export function GhostButton({ className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={cn(
        "inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-border text-sm hover:bg-accent disabled:opacity-50 transition-colors",
        className
      )}
    />
  );
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cn(
        "w-full min-h-32 rounded-xl border border-border bg-background p-3 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary/40",
        props.className
      )}
    />
  );
}

export function ScaleRow({
  label,
  value,
  onChange,
  low,
  high,
}: {
  label: string;
  value: number | null;
  onChange: (v: number) => void;
  low: string;
  high: string;
}) {
  return (
    <div>
      <p className="text-sm font-medium mb-2">{label}</p>
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground w-14">{low}</span>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            className={cn(
              "w-9 h-9 rounded-lg border text-sm font-medium transition-colors",
              value === n ? "bg-primary text-primary-foreground border-primary" : "border-border hover:bg-accent"
            )}
          >
            {n}
          </button>
        ))}
        <span className="text-xs text-muted-foreground w-14 text-right">{high}</span>
      </div>
    </div>
  );
}

export function ChoiceRow({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: number; label: string }[];
  value: number | null;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <p className="text-sm font-medium mb-2">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={cn(
              "px-3 py-1.5 rounded-lg border text-sm transition-colors",
              value === o.value ? "bg-primary text-primary-foreground border-primary" : "border-border hover:bg-accent"
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export const REREAD_OPTIONS = [
  { value: 0, label: "None" },
  { value: 1, label: "1–2 times" },
  { value: 4, label: "3–5 times" },
  { value: 6, label: "6+ times" },
];

export function ScorePill({ score }: { score: number }) {
  const color =
    score >= 80 ? "bg-emerald-500/15 text-emerald-400" : score >= 50 ? "bg-yellow-500/15 text-yellow-400" : "bg-red-500/15 text-red-400";
  return <span className={cn("px-2 py-0.5 rounded-md text-xs font-semibold", color)}>{score}%</span>;
}

export function ErrorTagList({ tags }: { tags: ErrorTag[] }) {
  if (!tags?.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {tags.map((t) => (
        <span key={t} title={ERROR_TAGS[t]} className="px-2 py-0.5 rounded-md text-xs font-mono bg-orange-500/15 text-orange-400">
          {t} · {ERROR_TAGS[t].split(":")[0]}
        </span>
      ))}
    </div>
  );
}

export function ErrorBox({ message }: { message: string | null }) {
  if (!message) return null;
  return <p className="text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3">{message}</p>;
}

export function DomainToggle({
  value,
  onChange,
}: {
  value: "medical" | "nonmedical";
  onChange: (v: "medical" | "nonmedical") => void;
}) {
  return (
    <ChoiceRow
      label="Is this medical material?"
      value={value === "medical" ? 1 : 0}
      onChange={(v) => onChange(v === 1 ? "medical" : "nonmedical")}
      options={[
        { value: 1, label: "Medical" },
        { value: 0, label: "Non-medical (control)" },
      ]}
    />
  );
}
