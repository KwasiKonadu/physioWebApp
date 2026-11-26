"use client";
// Compact summary of a session's vitals: one small tile per measure, "start → end" once both exist.
import { cn } from "@/lib/utils";
import type { SessionVital } from "./session-form";

export function VitalsSummary({ vitals, painStart, painEnd, showEnd }: {
  vitals: SessionVital[]; painStart: number | null; painEnd?: number | null; showEnd?: boolean;
}) {
  const show = (v?: SessionVital) => (v ? `${v.value}${v.unit ? ` ${v.unit}` : ""}` : null);
  const pain = (n: number | null | undefined) => (n === null || n === undefined ? null : `${n}/10`);
  const find = (name: string, phase: SessionVital["phase"]) => show(vitals.find((v) => v.name === name && v.phase === phase));
  const items = [
    { label: "Pain", start: pain(painStart), end: pain(painEnd) },
    ...Array.from(new Set(vitals.map((v) => v.name))).map((name) => ({ label: name, start: find(name, "START"), end: find(name, "END") })),
  ].filter((i) => i.start || (showEnd && i.end));

  if (!items.length) return <p className="text-sm text-muted-foreground">No vitals recorded.</p>;

  const delta = showEnd && painStart != null && painEnd != null ? painEnd - painStart : 0;
  return (
    <dl className="flex flex-wrap gap-2">
      {items.map((i) => (
        <div key={i.label} className="rounded-md border bg-muted/20 px-3 py-1.5">
          <dt className="text-[11px] text-muted-foreground">{i.label}</dt>
          <dd className="text-sm font-semibold">
            {showEnd ? (
              <>
                <span className="font-normal text-muted-foreground">{i.start ?? "—"} → </span>
                <span className={cn(i.label === "Pain" && delta < 0 && "text-emerald-700", i.label === "Pain" && delta > 0 && "text-rose-600")}>{i.end ?? "—"}</span>
              </>
            ) : i.start}
          </dd>
        </div>
      ))}
    </dl>
  );
}
