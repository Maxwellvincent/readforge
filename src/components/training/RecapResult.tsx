import { CheckCircle2, CircleDashed, MinusCircle, XCircle } from "lucide-react";
import type { RecapGrade } from "@/lib/training/ai";
import type { UnitStatus } from "@/lib/training/recap";

const ICON: Record<UnitStatus, { icon: typeof CheckCircle2; color: string; label: string }> = {
  hit: { icon: CheckCircle2, color: "text-emerald-400", label: "Got it" },
  partial: { icon: MinusCircle, color: "text-yellow-400", label: "Partly" },
  miss: { icon: CircleDashed, color: "text-muted-foreground", label: "Not mentioned" },
  wrong: { icon: XCircle, color: "text-red-400", label: "Mixed up" },
};

function Row({ status, text, note }: { status: UnitStatus; text: string; note?: string }) {
  const { icon: Icon, color, label } = ICON[status];
  return (
    <li className="flex items-start gap-2">
      <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${color}`} aria-label={label} />
      <span>
        {text}
        {note && <span className="block text-muted-foreground">{note}</span>}
      </span>
    </li>
  );
}

/** A recap's marks: mix-ups first, then the big ideas that make up the score, then small facts that don't. */
export function RecapResult({ grade }: { grade: RecapGrade }) {
  const big = grade.rows.filter((r) => r.importance === "big");
  const details = grade.rows.filter((r) => r.importance === "detail");
  return (
    <div className="space-y-4 text-sm">
      {grade.mixups.length > 0 && (
        <div className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 space-y-1">
          <p className="font-medium">Mix-up to fix</p>
          {grade.mixups.map((m, i) => (
            <p key={i}>{m}</p>
          ))}
        </div>
      )}
      <div className="space-y-1.5">
        <p className="font-medium">Big ideas (your score)</p>
        <ul className="space-y-1.5">
          {big.map((r) => (
            <Row key={r.id} status={r.status} text={r.text} note={r.earlier ? "Counted from an earlier step" : r.status === "partial" || r.status === "wrong" ? r.note : ""} />
          ))}
          {grade.connection && <Row status={grade.connection.status} text="How the ideas fit together" note={grade.connection.note} />}
        </ul>
      </div>
      {details.length > 0 && (
        <div className="space-y-1.5">
          <p className="font-medium">Small facts (not in your score)</p>
          <ul className="space-y-1.5">
            {details.map((r) => (
              <Row key={r.id} status={r.status} text={r.text} note={r.status === "wrong" ? r.note : ""} />
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        The AI estimates which ideas are big. It doesn&apos;t know your exam, so check your course objectives for facts you need to memorize.
      </p>
    </div>
  );
}
