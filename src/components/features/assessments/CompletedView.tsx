"use client";
// Read-only view of a completed assessment, with the "start correction" flow.

import { PageBreadcrumb } from "@/components/molecules/page-breadcrumb";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AssessmentDiagnoses } from "./AssessmentDiagnoses";
import { NextStep } from "@/components/molecules/next-step";
import { groupFindings } from "@/lib/body-findings";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader } from "@/components/molecules/page-header";
import { SectionCard } from "@/components/molecules/section-card";
import { StatCard } from "@/components/molecules/stat-card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { DetailGrid } from "@/components/molecules/detail-row";
import { StatusBadge } from "@/components/atoms/status-badge";
import { AtomIcon } from "@/components/atoms/icon";
import { FUNCTIONAL_DIFFICULTY_LABELS, labelize } from "@/lib/constants";
import { formatDate, fullName, initials } from "@/lib/format";
import { useUIStore } from "@/stores/app-store";
import { AdmissionControl } from "../admissions/Admission";
import * as API from "./assessments-api";
import { Field, DRow, MeasurementTable } from "./AssessmentFormParts";

// ===================== completed read-only view + correction =====================
export function CompletedView({ detail, canManage, onReplaced, onBack }: {
  detail: API.AssessmentDetail;
  canManage: boolean;
  onReplaced: (id: string) => void;
  onBack: () => void;
}) {
  const navigate = useUIStore((s) => s.navigate);
  const router = useRouter();
  const searchParams = useSearchParams();
  const qc = useQueryClient();
  const topRef = useRef<HTMLDivElement>(null);
  const fromDiagnosis = searchParams.has("diagnosis");
  useEffect(() => {
    if (!fromDiagnosis) topRef.current?.scrollIntoView({ block: "start" });
  }, [fromDiagnosis]);
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [reason, setReason] = useState("");
  const correctQ = useMutation({
    mutationFn: () => API.updateAssessment(detail.id, { action: "correct", reason: reason.trim() }),
    onSuccess: (data) => {
      toast.success("Correction draft created", { description: "The original record is preserved; edit the new draft and complete it again." });
      setCorrectionOpen(false);
      setReason("");
      onReplaced(data.id);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to start correction"),
  });

  const patient = detail.patient;
  const rom = detail.romMeasurements || [];
  const strength = detail.strengthMeasurements || [];
  const functional = detail.functionalItems || [];

  return (
    <div className="pb-2" ref={topRef}>
      <PageBreadcrumb
        items={[
          // opened from a diagnosis row, the trail runs through the Diagnoses tab
          ...(searchParams.has("diagnosis")
            ? [{ label: "Assessments", onClick: () => router.push("/assessments") }, { label: "Diagnoses", onClick: onBack }]
            : [{ label: "Assessments", onClick: onBack }]),
          { label: patient ? `Assessment — ${fullName(patient)}` : "Assessment" },
        ]}
      />
      <PageHeader
        title="Assessment"
        description={`${patient ? fullName(patient) : ""}${patient?.patientCode ? ` · ${patient.patientCode}` : ""} ${detail.diagnoses?.length ? ` — ${detail.diagnoses.map((d) => d.title).join(", ")}` : ""}`}
        icon="ClipboardList"
      />

      {/* ---------- summary ---------- */}
      <div className="mb-4 rounded-lg border bg-card">
        <div className="flex flex-col gap-4 p-4 md:p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <Avatar className="h-12 w-12 rounded-xl">
              <AvatarFallback className="rounded-xl bg-navy-50 text-sm font-semibold text-navy-800">
                {initials(patient ? fullName(patient) : "")}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="min-w-0"><button type="button" title="Open patient profile" disabled={!patient?.id} className="truncate text-left text-lg font-semibold tracking-tight transition-colors hover:text-navy-800 hover:underline focus-visible:outline-none focus-visible:underline" onClick={() => patient?.id && navigate("patients", { patientId: patient.id })}>{patient ? fullName(patient) : "Patient"}</button></h2>
                {patient?.patientCode ? (
                  <span className="code-chip">{patient.patientCode}</span>
                ) : null}
                <StatusBadge status={detail.status} />
              </div>
              {patient?.id ? <div className="mt-1.5"><AdmissionControl patientId={patient.id} assessmentId={detail.id} /></div> : null}
              <p className="mt-0.5 truncate text-sm text-muted-foreground">{detail.diagnoses?.length ? detail.diagnoses.map((d) => d.title).join(" · ") : detail.correctedFromId ? "Correction draft" : "—"}</p>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-4 lg:shrink-0">
            {[
              { l: "Assessed", v: formatDate(detail.assessmentDate) },
              { l: "Completed", v: detail.completedAt ? formatDate(detail.completedAt) : "—" },
              { l: "Therapist", v: detail.therapist ? fullName(detail.therapist) : detail.therapistName || "—", sub: detail.therapist?.jobTitle },
              ...(detail.therapistSignature ? [{ l: "Signed by", v: detail.therapistSignature }] : []),
            ].map((x) => (
              <div key={x.l} className="min-w-0">
                <dt className="label-caps-sm">{x.l}</dt>
                <dd className="truncate text-sm font-semibold">{x.v}</dd>
                {x.sub ? <dd className="truncate text-xs text-muted-foreground">{x.sub}</dd> : null}
              </div>
            ))}
          </dl>
        </div>
        {canManage ? (
          <div className="flex items-center justify-between gap-3 border-t bg-slate-50/80 px-4 py-2.5 md:px-5">
            <p className="text-xs text-muted-foreground">Completed assessments are immutable. A correction creates a new editable draft and keeps this record in the audit trail.</p>
            <Button variant="outline" size="sm" className="shrink-0" onClick={() => setCorrectionOpen(true)}>
              <AtomIcon name="FilePenLine" className="h-4 w-4" />Start correction
            </Button>
          </div>
        ) : null}
      </div>

      {/* ---------- next step, per diagnosis ---------- */}
      {canManage && patient?.id && detail.status === "COMPLETED" && detail.diagnoses?.length ? (
        <div className="mb-4 space-y-2">
          {detail.diagnoses.filter((d) => !["DISCHARGED", "DISCONTINUED"].includes(d.status)).map((d) =>
            d.status === "AWAITING_PLAN" ? (
              <NextStep key={d.id} title={`Next: treatment plan for ${d.title}`} description="The diagnosis is awaiting its treatment plan."
                primary={{ label: "Create treatment plan", onClick: () => router.push(`/treatment-plans/new?patientId=${patient.id}&diagnosisId=${d.id}&assessmentId=${detail.id}`) }} />
            ) : (
              <NextStep key={d.id} title={`${d.title} is in treatment`} description={labelize(d.status)}
                primary={{ label: "Go to therapy sessions", onClick: () => navigate("therapy-sessions", { patientId: patient.id, diagnosisId: d.id }) }}
                secondary={{ label: "View plan", onClick: () => navigate("treatment-plans", { diagnosisId: d.id }) }} />
            ),
          )}
        </div>
      ) : null}

      {detail.diagnoses?.length ? (
        <AssessmentDiagnoses
          items={detail.diagnoses}
          selectedId={searchParams.get("diagnosis")}
          canManage={canManage}
          onSaved={() => {
            void qc.invalidateQueries({ queryKey: ["assessments"] });
            void qc.invalidateQueries({ queryKey: ["diagnoses"] });
          }}
        />
      ) : null}

      {/* ---------- key figures ---------- */}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={detail.bodyFindings?.length ? "Pain — highest" : "Pain — current"} value={detail.painCurrent != null ? `${detail.painCurrent}/10` : "—"} icon="Activity" tone="rose" />
        {detail.bodyFindings?.length ? null : <><StatCard label="Pain — worst" value={detail.painWorst != null ? `${detail.painWorst}/10` : "—"} icon="Flame" tone="amber" />
        <StatCard label="Pain — lowest" value={detail.painLowest != null ? `${detail.painLowest}/10` : "—"} icon="Snowflake" tone="sky" /></>}
        <StatCard label="Measurements" value={rom.length + strength.length + functional.length} icon="Ruler" tone="teal" hint={`${rom.length} ROM · ${strength.length} strength · ${functional.length} functional`} />
      </div>

      <div className="split-grid">
        {/* ---------- left: narrative + examination ---------- */}
        <div className="flex min-w-0 flex-col gap-4">
          {detail.bodyFindings?.length ? null : <SectionCard title="Presenting complaint" icon="MessageSquareText">
            <DetailGrid cols={2}>
              <DRow label="Primary complaint" value={detail.primaryComplaint} />
              {/* fields no longer collected: shown only where an older record has them */}
              {([
                ["Body part", detail.bodyPart],
                ["Affected side", detail.affectedSide ? labelize(detail.affectedSide) : ""],
                ["Duration", detail.duration],
                ["Onset", detail.onset ? labelize(detail.onset) : ""],
                ["Cause / mechanism", detail.cause],
                ["Aggravating", detail.aggravating],
                ["Relieving", detail.relieving],
                ["Previous treatment", detail.previousTreatment],
                ["Additional history", detail.additionalHistory],
              ] as const).map(([label, value]) => (value ? <DRow key={label} label={label} value={value} /> : null))}
            </DetailGrid>
          </SectionCard>}

          {detail.observation ? (
            <SectionCard title="Observations" icon="Eye">
              <p className="whitespace-pre-wrap text-sm">{detail.observation}</p>
            </SectionCard>
          ) : null}

          {detail.bodyFindings?.length ? (
            <SectionCard title="Body chart" icon="Accessibility">
              <div className="overflow-hidden rounded-lg border">
                <MeasurementTable rows={groupFindings(detail.bodyFindings)} columns={[
                  ["Part", (r) => r.label], ["Possible diagnosis", (r) => r.diagnosis || "—"], ["Pain", (r) => (r.pain != null ? `${r.pain}/10` : "—")],
                  ["Signs", (r) => r.signs.join(", ") || "—"], ["Assessment", (r) => r.notes || "—"],
                ]} />
              </div>
            </SectionCard>
          ) : null}

          {rom.length + strength.length > 0 ? (
            <SectionCard title="Measurements" icon="Ruler">
              {rom.length ? (
                <div className="mt-4">
                  <h4 className="label-caps mb-2">Range of motion</h4>
                  <div className="overflow-hidden rounded-lg border">
                    <MeasurementTable rows={rom} columns={[
                      ["Body part", (r) => r.bodyPart], ["Movement", (r) => r.movement], ["Side", (r) => labelize(r.side)],
                      ["Active", (r) => r.activeRom ?? "—"], ["Passive", (r) => r.passiveRom ?? "—"],
                      ["Normal", (r) => r.normalValue ?? "—"], ["Notes", (r) => r.notes || "—"],
                    ]} />
                  </div>
                </div>
              ) : null}
              {strength.length ? (
                <div className="mt-4">
                  <h4 className="label-caps mb-2">Muscle strength (MRC)</h4>
                  <div className="overflow-hidden rounded-lg border">
                    <MeasurementTable rows={strength} columns={[
                      ["Body part", (r) => r.bodyPart], ["Muscle group", (r) => r.muscleGroup], ["Side", (r) => labelize(r.side)],
                      ["Grade", (r) => <Badge variant="outline" className="bg-navy-50 text-navy-800 border-navy-200">{r.grade}/5</Badge>],
                      ["Notes", (r) => r.notes || "—"],
                    ]} />
                  </div>
                </div>
              ) : null}
            </SectionCard>
          ) : null}

          {detail.precautions ? (
            <SectionCard title="Precautions" icon="AlertTriangle">
              <p className="whitespace-pre-wrap text-sm">{detail.precautions}</p>
            </SectionCard>
          ) : null}

          {/* no longer collected: shown only for older records that have findings */}
          {detail.clinicalImpression || detail.clinicalFindings || detail.impairments || detail.functionalLimitations || detail.additionalNotes ? (
            <SectionCard title="Clinical findings" icon="ClipboardCheck" className="flex-1">
              {detail.clinicalImpression ? (
                <div className="mb-4 rounded-lg border border-navy-200 bg-navy-50/60 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-800">Clinical impression</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm">{detail.clinicalImpression}</p>
                </div>
              ) : null}
              <DetailGrid cols={2}>
                <DRow label="Clinical findings" value={detail.clinicalFindings} />
                <DRow label="Impairments" value={detail.impairments} />
                <DRow label="Functional limitations" value={detail.functionalLimitations} />
                <DRow label="Additional notes" value={detail.additionalNotes} />
              </DetailGrid>
            </SectionCard>
          ) : null}
        </div>

        {/* ---------- right: pain, vitals, functional ---------- */}
        <div className="flex min-w-0 flex-col gap-4">
          {/* no longer collected: shown only for older records that have these details */}
          {detail.painLocation || detail.painType || detail.painFrequency || detail.painNotes ? (
            <SectionCard title="Pain details" icon="Activity">
              <DetailGrid cols={1}>
                <DRow label="Location" value={detail.painLocation} />
                <DRow label="Type" value={detail.painType} />
                <DRow label="Frequency" value={detail.painFrequency} />
                <DRow label="Notes" value={detail.painNotes} />
              </DetailGrid>
            </SectionCard>
          ) : null}

          <SectionCard title="Vital signs" icon="HeartPulse">
            <div className="grid grid-cols-2 gap-2 *:min-w-0">
              {[
                { l: "Blood pressure", v: detail.bloodPressure },
                { l: "Heart rate", v: detail.heartRate != null ? `${detail.heartRate} bpm` : "" },
                { l: "Respiratory rate", v: detail.respiratoryRate != null ? `${detail.respiratoryRate}/min` : "" },
                { l: "Temperature", v: detail.temperature != null ? `${detail.temperature} °C` : "" },
                { l: "SpO₂", v: detail.oxygenSaturation != null ? `${detail.oxygenSaturation}%` : "" },
                { l: "Weight", v: detail.weightKg != null ? `${detail.weightKg} kg` : "" },
                { l: "Height", v: detail.heightCm != null ? `${detail.heightCm} cm` : "" },
              ].map((x) => (
                <div key={x.l} className="rounded-lg border bg-slate-50/60 px-3 py-2">
                  <p className="text-[11px] text-muted-foreground">{x.l}</p>
                  <p className="text-sm font-semibold">{x.v || "—"}</p>
                </div>
              ))}
            </div>
          </SectionCard>

          {functional.length ? (
            <SectionCard title="Functional assessment" icon="Accessibility" noPadding className="flex-1">
              <MeasurementTable rows={functional} columns={[
                ["Activity", (r) => r.activity], ["Difficulty", (r) => FUNCTIONAL_DIFFICULTY_LABELS[Number(r.difficulty ?? 0)] || "—"],
                ["Notes", (r) => r.notes || "—"],
              ]} />
            </SectionCard>
          ) : null}
        </div>
      </div>

      <Dialog open={correctionOpen} onOpenChange={setCorrectionOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Start correction</DialogTitle>
            <DialogDescription>
              Completed assessments are immutable. This creates a new editable draft copied from this record — the original stays in the audit trail.
            </DialogDescription>
          </DialogHeader>
          <Field label="Reason for correction">
            <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Transcription error — passive ROM values were entered from the wrong side" />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCorrectionOpen(false)}>Cancel</Button>
            <Button
              disabled={!reason.trim() || correctQ.isPending}
              onClick={() => correctQ.mutate()}
            >
              {correctQ.isPending ? "Creating…" : "Create correction draft"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
