"use client";
// Route wrapper for single-plan pages:
//   /treatment-plans/new            → create (patient & diagnosis chosen in a pop-up)
//   /treatment-plans/[id]           → detail
//   /treatment-plans/[id]/edit      → edit draft
//   /treatment-plans/[id]/revise    → revise
// ?assessmentId= marks a plan reached from an assessment: the breadcrumb then leads back through it.
import { useRouter, useSearchParams } from "next/navigation";
import type { Crumb } from "@/components/molecules/page-breadcrumb";
import { PlanDetail } from "./PlanDetail";
import { PlanForm } from "./PlanForm";

type Kind = "new" | "detail" | "edit" | "revise";

export default function PlanRoute({ kind, id }: { kind: Kind; id?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const assessmentId = params.get("assessmentId");
  const keep = assessmentId ? `?assessmentId=${assessmentId}` : "";
  const toList = () => router.push("/treatment-plans");
  const toPlan = (planId: string) => router.push(`/treatment-plans/${planId}${keep}`);

  const trail: Crumb[] = assessmentId
    ? [
        { label: "Assessments", onClick: () => router.push("/assessments") },
        { label: "Assessment", onClick: () => router.push(`/assessments/${assessmentId}`) },
      ]
    : [{ label: "Treatment Plans", onClick: toList }];

  if (kind === "detail" && id) {
    return (
      <PlanDetail
        planId={id}
        trail={trail}
        onBack={toList}
        onEdit={() => router.push(`/treatment-plans/${id}/edit${keep}`)}
        onRevise={() => router.push(`/treatment-plans/${id}/revise${keep}`)}
        onOpenVersion={toPlan}
      />
    );
  }

  const mode = kind === "new" ? "create" : kind;
  const title = kind === "new" ? "New treatment plan" : kind === "edit" ? "Edit plan draft" : "Revise treatment plan";
  const subtitle = kind === "new"
    ? "Define objectives, interventions and precautions"
    : kind === "edit"
      ? "Draft plans can be edited freely until activated"
      : "Creates a new draft version — the currently active plan stays governing until you activate the revision";

  return (
    <PlanForm
      mode={mode as "create" | "edit" | "revise"}
      title={title}
      subtitle={subtitle}
      trail={id ? [...trail, { label: "Plan", onClick: () => toPlan(id) }] : trail}
      sourcePlanId={id || null}
      preselectPatientId={params.get("patientId") || undefined}
      preselectDiagnosisId={params.get("diagnosisId") || undefined}
      onDone={(plan) => toPlan(plan.id)}
      onCancel={() => {
        if (id) toPlan(id);
        else if (assessmentId) router.push(`/assessments/${assessmentId}`);
        else toList();
      }}
    />
  );
}
