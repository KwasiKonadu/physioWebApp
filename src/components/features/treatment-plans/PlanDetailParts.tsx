"use client";
// Treatment plan detail building blocks: objective rows, intervention rows and version history.

import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/atoms/status-badge";
import { AtomIcon } from "@/components/atoms/icon";
import { formatDate, formatDateTime, relativeTime } from "@/lib/format";
import type { PlanInterventionDto, PlanObjectiveDto, PlanVersionDto } from "./types";

export const PRIORITY_TONE: Record<string, string> = {
  HIGH: "bg-rose-50 text-rose-700 border-rose-200",
  MEDIUM: "bg-amber-50 text-amber-700 border-amber-200",
  LOW: "bg-slate-100 text-slate-600 border-slate-200",
};

export function ObjectiveRow({ objective }: { objective: PlanObjectiveDto }) {
  return (
    <div className="rounded-lg border bg-white/60 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 flex-1 text-sm font-medium text-foreground">{objective.description}</p>
        <div className="flex shrink-0 items-center gap-1.5">
          {objective.priority ? (
            <Badge variant="outline" className={`text-[10px] font-semibold uppercase ${PRIORITY_TONE[objective.priority] || ""}`}>
              {objective.priority}
            </Badge>
          ) : null}
          <StatusBadge status={objective.status} />
        </div>
      </div>
      {objective.condition ? <p className="mt-1 text-xs text-navy-800">For {objective.condition}</p> : null}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {objective.target ? (
          <span className="inline-flex items-center gap-1">
            <AtomIcon name="Target" className="h-3 w-3 text-navy-700" /> Target: <span className="font-semibold text-navy-800">{objective.target}</span>
          </span>
        ) : null}
        {objective.timeline ? (
          <span className="inline-flex items-center gap-1">
            <AtomIcon name="CalendarDays" className="h-3 w-3 text-sky-600" /> Timeline: {objective.timeline}
          </span>
        ) : null}
      </div>
      {objective.notes ? <p className="mt-1.5 text-xs text-muted-foreground italic">{objective.notes}</p> : null}
    </div>
  );
}

export function InterventionRow({ intervention }: { intervention: PlanInterventionDto }) {
  const meta = [
    { icon: "Repeat", tone: "text-sky-600", label: "Frequency", value: intervention.frequency },
    { icon: "Clock", tone: "text-amber-600", label: "Duration", value: intervention.duration },
    { icon: "Gauge", tone: "text-rose-600", label: "Intensity", value: intervention.intensity },
  ].filter((m) => m.value);
  return (
    <div className="rounded-lg border bg-white/60 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 flex-1 text-sm font-medium text-foreground">{intervention.name}</p>
        {intervention.targetArea ? (
          <Badge variant="outline" className="shrink-0 border-teal-200 bg-teal-50 text-[10px] font-semibold uppercase text-teal-800">
            {intervention.targetArea}
          </Badge>
        ) : null}
      </div>
      {intervention.condition ? <p className="mt-1 text-xs text-navy-800">For {intervention.condition}</p> : null}
      {meta.length ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {meta.map((m) => (
            <span key={m.label} className="inline-flex items-center gap-1">
              <AtomIcon name={m.icon} className={`h-3 w-3 ${m.tone}`} /> {m.label}: {m.value}
            </span>
          ))}
        </div>
      ) : null}
      {intervention.instructions ? <p className="mt-1.5 text-xs text-muted-foreground italic">{intervention.instructions}</p> : null}
    </div>
  );
}

export function VersionHistory({ versions, currentId, onOpen }: {
  versions: PlanVersionDto[];
  currentId: string;
  onOpen: (id: string) => void;
}) {
  const ordered = useMemo(() => [...versions].sort((a, b) => b.version - a.version), [versions]);
  const versionLabel = (id: string) => {
    const v = versions.find((x) => x.id === id);
    return v ? `v${v.version}` : "earlier version";
  };
  return (
    <ol className="relative space-y-3 border-l border-slate-200 pl-5">
      {ordered.map((v) => {
        const isCurrent = v.id === currentId;
        return (
          <li key={v.id} className="relative">
            <span
              className={`absolute -left-6.5 top-2 h-2.5 w-2.5 rounded-full border-2 ${
                isCurrent ? "border-navy-800 bg-navy-800" : "border-slate-300 bg-white"
              }`}
            />
            <button
              type="button"
              onClick={() => onOpen(v.id)}
              className={`flex w-full flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                isCurrent ? "border-navy-200 bg-navy-50/60" : "border-slate-200 bg-white hover:bg-slate-50"
              }`}
            >
              <span className="text-sm font-semibold text-foreground">v{v.version}</span>
              <StatusBadge status={v.status} />
              {isCurrent ? <Badge className="bg-navy-800 text-[10px] text-white">Viewing</Badge> : null}
              <span className="ml-auto text-xs text-muted-foreground">{formatDateTime(v.createdAt)}</span>
              {v.activatedAt ? (
                <span className="w-full text-xs text-muted-foreground">
                  <AtomIcon name="Zap" className="mr-1 inline h-3 w-3 text-amber-500" />
                  activated {relativeTime(v.activatedAt)}
                </span>
              ) : null}
              {v.revisedFromId ? (
                <span className="w-full text-xs text-slate-500">
                  <AtomIcon name="GitBranch" className="mr-1 inline h-3 w-3" />
                  revised from {versionLabel(v.revisedFromId)}
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
