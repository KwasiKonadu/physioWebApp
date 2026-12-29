"use client";
// Medical history: the body chart as it stands now, and each part's earlier entries on click.

import { useState } from "react";
import { formatDate } from "@/lib/format";
import { historyByPart, currentByPart, groupFindings, partsLabel } from "@/lib/body-findings";
import { cn } from "@/lib/utils";
import { SectionCard } from "@/components/molecules/section-card";
import { EmptyState } from "@/components/molecules/empty-state";
import { AtomIcon } from "@/components/atoms/icon";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { BodyOutline } from "../assessments/BodyOutline";
import { PAIN_TONES } from "../assessments/AssessmentFormParts";
import { useBodyHistory } from "../assessments/assessments-api";

const dot = (pain?: number | null) => cn("h-2.5 w-2.5 shrink-0 rounded-full", pain == null ? "bg-slate-400" : PAIN_TONES[pain]);

export function BodyHistory({ patientId }: { patientId: string }) {
  const historyQ = useBodyHistory(patientId);
  const [active, setActive] = useState<string[]>([]);
  const records = historyQ.data ?? [];
  const history = historyByPart(records);
  const all = [...currentByPart(records)].map(([, f]) => f);
  const open = all.filter((f) => !f.resolved);
  const resolved = all.filter((f) => f.resolved);
  const select = (part: string) => setActive((a) => (a.length === 1 && a[0] === part ? [] : [part]));
  // the selected parts' entries, record by record, newest first
  const entries = [...records].sort((a, b) => b.date.localeCompare(a.date))
    .flatMap((r) => groupFindings(r.findings.filter((f) => active.includes(f.part))).map((g) => ({ ...g, record: r })));

  const row = (f: ReturnType<typeof groupFindings<(typeof all)[number]>>[number]) => {
    const before = history.get(f.part)?.[1]?.pain;
    return (
      <li key={f.label + f.date}>
        <button type="button" onClick={() => setActive(f.parts)} className="flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left hover:bg-muted/60">
          <span className={dot(f.resolved ? null : f.pain)} />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">{f.label}{f.diagnosis ? `: ${f.diagnosis}` : ""}</span>
            <span className="block text-xs text-muted-foreground">
              {f.resolved ? "Resolved" : "Updated"} {formatDate(f.date)}
              {f.pain != null ? ` · pain ${f.pain}/10${before != null ? ` (was ${before}/10)` : ""}` : ""}
            </span>
          </span>
          <AtomIcon name="ChevronRight" className="h-4 w-4 opacity-50" />
        </button>
      </li>
    );
  };

  return (
    <SectionCard title="Body chart" icon="Accessibility" description="How each part stands now. Select one to see its history." className="mb-4">
      {historyQ.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : historyQ.isError ? (
        <p className="text-sm text-rose-600">Could not load the body chart history.</p>
      ) : !records.length ? (
        <EmptyState icon="Accessibility" title="Nothing recorded yet" description="Parts marked in a completed assessment or session appear here." />
      ) : (
        <div className="grid gap-5 xl:grid-cols-[360px_minmax(0,1fr)] *:min-w-0">
          <BodyOutline active={active} recorded={new Map(open.map((f) => [f.part, f.pain ?? null]))} onSelect={select} recordedOnly />
          {active.length ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold">{partsLabel(active)}</h3>
                <Button type="button" variant="ghost" size="sm" onClick={() => setActive([])}>
                  <AtomIcon name="ArrowLeft" className="h-4 w-4" />Current list
                </Button>
              </div>
              {entries.length ? (
                <ol className="space-y-2">
                  {entries.map((e) => (
                    <li key={`${e.record.id}-${e.label}`} className="rounded-lg border px-3 py-2">
                      <p className="flex items-center gap-2 text-sm font-medium">
                        <span className={dot(e.pain)} />{formatDate(e.record.date)}
                        <span className="text-xs font-normal text-muted-foreground">{[e.record.source, e.record.therapistName].filter(Boolean).join(" · ")}</span>
                      </p>
                      {active.length > 1 ? <p className="mt-1 text-sm font-medium">{e.label}</p> : null}
                      <p className="mt-1 text-sm">
                        {[e.resolved ? "Resolved" : "", e.diagnosis, e.pain != null ? `Pain ${e.pain}/10` : "", e.signs.join(", ")].filter(Boolean).join(" · ")}
                      </p>
                      {e.notes ? <p className="whitespace-pre-wrap text-sm text-muted-foreground">{e.notes}</p> : null}
                    </li>
                  ))}
                </ol>
              ) : <p className="text-sm text-muted-foreground">Nothing recorded for this part.</p>}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="label-caps">Current ({open.length})</p>
                {open.length ? <ul className="space-y-2">{groupFindings(open).map(row)}</ul> : <p className="text-sm text-muted-foreground">No open problems.</p>}
              </div>
              {resolved.length ? (
                <div className="space-y-2">
                  <p className="label-caps">Resolved ({resolved.length})</p>
                  <ul className="space-y-2">{groupFindings(resolved).map(row)}</ul>
                </div>
              ) : null}
            </div>
          )}
        </div>
      )}
    </SectionCard>
  );
}
