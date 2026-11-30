"use client";
// Read-only view of the patient's treatment plan while documenting a session,
// so a session never starts from scratch.
import { frequencyLabel } from "@/lib/schedule";
import { useState } from "react";
import { AtomIcon } from "@/components/atoms/icon";
import { SectionCard } from "@/components/molecules/section-card";
import { StatusBadge } from "@/components/atoms/status-badge";
import { Button } from "@/components/ui/button";
import { useUIStore } from "@/stores/app-store";
import type { SessionPlan } from "./session-form";

export function SessionPlanPanel({ plan, diagnosisId, completedSessions }: {
  plan: SessionPlan | null; diagnosisId: string; completedSessions: number;
}) {
  const navigate = useUIStore((s) => s.navigate);
  const [open, setOpen] = useState(false);

  if (!plan) {
    return (
      <SectionCard title="Treatment plan" icon="Map">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">There is no active treatment plan for this diagnosis yet.</p>
          <Button size="sm" variant="outline" onClick={() => navigate("treatment-plans", { diagnosisId })}>Open treatment plans</Button>
        </div>
      </SectionCard>
    );
  }

  const precautions = [
    ["Contraindications", plan.contraindications],
    ["Restrictions", plan.restrictions],
    ["Activities to avoid", plan.activitiesToAvoid],
    ["Special precautions", plan.specialPrecautions],
  ].filter((p): p is [string, string] => !!p[1]);

  return (
    <SectionCard
      title={`Treatment plan — v${plan.version}`}
      icon="Map"
      description={[
        plan.sessionsPerWeek ? frequencyLabel(plan.sessionsPerWeek, plan.scheduleUnit) : null,
        plan.expectedTotalSessions ? `${completedSessions} of ${plan.expectedTotalSessions} sessions completed` : `${completedSessions} sessions completed`,
        plan.sessionDurationMin ? `${plan.sessionDurationMin} min each` : null,
        `${plan.objectives.length} goal${plan.objectives.length === 1 ? "" : "s"}`,
        `${plan.interventions.length} intervention${plan.interventions.length === 1 ? "" : "s"}`,
        // safety information shouldn't go unnoticed while the panel is closed
        precautions.length ? "has precautions" : null,
      ].filter(Boolean).join(" · ")}
      contentClassName={open ? undefined : "hidden"}
      actions={
        <>
          <Button size="sm" variant="outline" onClick={() => navigate("treatment-plans", { diagnosisId })}>Open plan</Button>
          <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            <AtomIcon name={open ? "ChevronUp" : "ChevronDown"} className="h-4 w-4" />
            {open ? "Hide details" : "Show details"}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {precautions.length ? (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            {precautions.map(([label, value]) => (
              <p key={label} className="whitespace-pre-wrap"><strong>{label}:</strong> {value}</p>
            ))}
          </div>
        ) : null}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 *:min-w-0">
          <div>
            <p className="label-caps mb-2">Goals</p>
            {plan.objectives.length ? (
              <ul className="space-y-2">
                {plan.objectives.map((o) => (
                  <li key={o.id} className="rounded-md border p-2 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0">{o.description}</span>
                      <StatusBadge status={o.status} />
                    </div>
                    {o.target || o.timeline ? <p className="text-xs text-muted-foreground">{[o.target ? `Target: ${o.target}` : null, o.timeline].filter(Boolean).join(" · ")}</p> : null}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">None recorded.</p>}
          </div>
          <div>
            <p className="label-caps mb-2">Planned interventions</p>
            {plan.interventions.length ? (
              <ul className="space-y-2">
                {plan.interventions.map((i) => (
                  <li key={i.id} className="rounded-md border p-2 text-sm">
                    <p className="font-medium">{i.name}</p>
                    <p className="text-xs text-muted-foreground">{[i.targetArea, i.frequency, i.duration, i.intensity].filter(Boolean).join(" · ") || "—"}</p>
                    {i.instructions ? <p className="text-xs text-muted-foreground">{i.instructions}</p> : null}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">None recorded.</p>}
          </div>
        </div>
      </div>
    </SectionCard>
  );
}
