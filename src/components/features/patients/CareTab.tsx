"use client";
// Patient profile: care tab — the patient's assessments and the diagnoses (cases) they produced.
import { EmptyState } from "@/components/molecules/empty-state";
import { SectionCard } from "@/components/molecules/section-card";
import { StatusBadge } from "@/components/atoms/status-badge";
import { AtomIcon } from "@/components/atoms/icon";
import { Button } from "@/components/ui/button";
import { TabsContent } from "@/components/ui/tabs";
import { formatDate } from "@/lib/format";
import { useUIStore } from "@/stores/app-store";
import type { DiagnosisDto, PatientBundle } from "./hooks";
import DiagnosisCard from "./DiagnosisCard";

export function CareTab({ bundle, canClinicalManage, invalidate, patientId }: {
  bundle: PatientBundle; canClinicalManage: boolean; invalidate: () => void; patientId: string;
}) {
  const navigate = useUIStore((s) => s.navigate);
  const makeAssessment = () => navigate("assessments", { patientId, newAssessment: true });

  return (
    <TabsContent value="care" className="space-y-4">
      <SectionCard
        title="Diagnoses"
        icon="Stethoscope"
        description="Each diagnosis is a case of care — its treatment plan, sessions, reviews and discharge are tracked against it."
        actions={
          canClinicalManage ? (
            <Button size="sm" onClick={makeAssessment}>
              <AtomIcon name="ClipboardPlus" className="mr-1.5 h-3.5 w-3.5" /> Make assessment
            </Button>
          ) : undefined
        }
      >
        {bundle.diagnoses.length === 0 ? (
          <EmptyState
            icon="Stethoscope"
            title="No diagnoses yet"
            description="Make an assessment — the diagnosis is recorded in the assessment form and starts this patient's treatment."
            action={canClinicalManage ? <Button onClick={makeAssessment}>Make assessment</Button> : undefined}
          />
        ) : (
          <div className="space-y-3">
            {bundle.diagnoses.map((dx: DiagnosisDto) => (
              <DiagnosisCard key={dx.id} diagnosis={dx} patientId={patientId} onChanged={invalidate} />
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard title="Assessments" icon="ClipboardList" description="Draft assessments can be continued; completed ones are read-only.">
        {bundle.assessments.length === 0 ? (
          <p className="text-sm text-muted-foreground">No assessments recorded yet.</p>
        ) : (
          <ul className="divide-y">
            {bundle.assessments.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {formatDate(a.assessmentDate)}
                    {a.primaryComplaint ? ` — ${a.primaryComplaint}` : ""}
                    {a.correctedFromId ? " (correction)" : ""}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {a.diagnoses.length ? a.diagnoses.map((d) => d.title).join(" · ") : "No diagnosis recorded yet"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={a.status} />
                  <Button size="sm" variant="outline" onClick={() => navigate("assessments", { assessmentId: a.id, patientId })}>
                    {a.status === "DRAFT" ? "Continue" : "Open"}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </TabsContent>
  );
}
