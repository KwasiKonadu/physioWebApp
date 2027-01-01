// Assessment form: value types, section list, presets, and payload / validation helpers.
import * as API from "./assessments-api";
import { recordedVitals, type ExtraVital } from "@/lib/assessment-vitals";
import { describeParts, diagnosesFromChart, groupFindings, hasFinding, partsIn } from "@/lib/body-findings";

// ===================== types =====================
export interface RomFormRow { bodyPart: string; movement: string; side: string; activeRom: string; passiveRom: string; normalValue: string; notes: string }
export interface StrengthFormRow { bodyPart: string; muscleGroup: string; side: string; grade: string; notes: string }
export interface FunctionalFormRow { activity: string; difficulty: string; notes: string }

export interface FormValues {
  primaryComplaint: string; bodyPart: string; affectedSide: string;
  duration: string; onset: string; cause: string; aggravating: string; relieving: string;
  previousTreatment: string; additionalHistory: string;
  painCurrent?: number; painWorst?: number; painLowest?: number;
  painLocation: string; painType: string; painFrequency: string; painNotes: string;
  observation: string;
  bodyFindings: API.BodyFinding[];
  rom: RomFormRow[]; strength: StrengthFormRow[]; functional: FunctionalFormRow[];
  bloodPressure: string; heartRate: string; respiratoryRate: string; temperature: string;
  oxygenSaturation: string; weightKg: string; heightCm: string;
  extraVitals: ExtraVital[];
  investigations: string[];
  investigationNotes: string;
  clinicalFindings: string; impairments: string; functionalLimitations: string;
  clinicalImpression: string; precautions: string; additionalNotes: string; therapistSignature: string;
  diagnoses: API.DiagnosisDraft[];
  awaitingMedical: boolean;
}

export const EMPTY_FORM: FormValues = {
  primaryComplaint: "", bodyPart: "", affectedSide: "",
  duration: "", onset: "", cause: "", aggravating: "", relieving: "",
  previousTreatment: "", additionalHistory: "",
  painLocation: "", painType: "", painFrequency: "", painNotes: "",
  observation: "",
  bodyFindings: [],
  rom: [], strength: [], functional: [],
  bloodPressure: "", heartRate: "", respiratoryRate: "", temperature: "", oxygenSaturation: "", weightKg: "", heightCm: "", extraVitals: [], investigations: [], investigationNotes: "",
  clinicalFindings: "", impairments: "", functionalLimitations: "", clinicalImpression: "",
  precautions: "", additionalNotes: "", therapistSignature: "",
  diagnoses: [],
  awaitingMedical: false,
};

export const EMPTY_DIAGNOSIS: API.DiagnosisDraft = {
  title: "", category: "", bodyPart: "", affectedSide: "", severity: "", explanation: "",
};

/** A diagnosis covering assessed parts takes its side and severity from what the chart says now. */
export function withChart(d: API.DiagnosisDraft, v: FormValues): API.DiagnosisDraft {
  const parts = partsIn(d.bodyPart, v.bodyFindings || []);
  return parts.length ? { ...d, ...describeParts(parts, v.bodyFindings) } : d;
}

/** Chart diagnoses whose parts aren't all covered yet; the category is left for the therapist. */
export function missingChartDiagnoses(v: FormValues): API.DiagnosisDraft[] {
  const findings = (v.bodyFindings || []).filter(hasFinding);
  const covered = new Set((v.diagnoses || []).flatMap((d) => partsIn(d.bodyPart, findings)));
  return diagnosesFromChart(findings)
    .filter((d) => partsIn(d.bodyPart, findings).some((p) => !covered.has(p)))
    .map((d) => ({ ...EMPTY_DIAGNOSIS, ...d }));
}

export const SECTIONS = [
  { key: "visit", label: "Visit info", icon: "CalendarDays" },
  { key: "vitals", label: "Vital signs", icon: "HeartPulse" },
  { key: "physical", label: "Physical assessment", icon: "Stethoscope" },
  { key: "diagnosis", label: "Diagnosis", icon: "FileText" },
  { key: "review", label: "Review & complete", icon: "ListChecks" },
] as const;

// Standard (AAOS-style) normal ranges in degrees, used for quick-add sets and auto-filling "Normal"
export const ROM_PRESETS: Record<string, [string, number][]> = {
  "Cervical spine": [["Flexion", 45], ["Extension", 45], ["Lateral flexion", 45], ["Rotation", 80]],
  "Lumbar spine": [["Flexion", 60], ["Extension", 25], ["Lateral flexion", 25], ["Rotation", 30]],
  Shoulder: [["Flexion", 180], ["Extension", 60], ["Abduction", 180], ["Internal rotation", 70], ["External rotation", 90]],
  Elbow: [["Flexion", 150], ["Extension", 0], ["Supination", 80], ["Pronation", 80]],
  "Wrist/Hand": [["Flexion", 80], ["Extension", 70], ["Radial deviation", 20], ["Ulnar deviation", 30]],
  Hip: [["Flexion", 120], ["Extension", 30], ["Abduction", 45], ["Adduction", 30], ["Internal rotation", 45], ["External rotation", 45]],
  Knee: [["Flexion", 135], ["Extension", 0]],
  "Ankle/Foot": [["Dorsiflexion", 20], ["Plantarflexion", 50], ["Inversion", 35], ["Eversion", 15]],
};

export const MRC_GRADES = ["0", "1", "2", "3", "4", "5"] as const;
export const MRC_LABELS: Record<string, string> = {
  "0": "0 — No contraction", "1": "1 — Flicker/trace", "2": "2 — Active, gravity eliminated",
  "3": "3 — Active against gravity", "4": "4 — Active against resistance", "5": "5 — Normal power",
};

export function toFormValues(d: API.AssessmentDetail): FormValues {
  const s = (v?: number | string | null) => (v === null || v === undefined ? "" : String(v));
  return {
    // derived from the body chart when there is one, so not kept as typed text
    primaryComplaint: d.bodyFindings?.length ? "" : d.primaryComplaint || "",
    bodyPart: d.bodyPart || "",
    affectedSide: d.affectedSide || "",
    duration: d.duration || "", onset: d.onset || "", cause: d.cause || "",
    aggravating: d.aggravating || "", relieving: d.relieving || "",
    previousTreatment: d.previousTreatment || "", additionalHistory: d.additionalHistory || "",
    painCurrent: d.bodyFindings?.length ? undefined : d.painCurrent ?? undefined, painWorst: d.painWorst ?? undefined, painLowest: d.painLowest ?? undefined,
    painLocation: d.painLocation || "", painType: d.painType || "", painFrequency: d.painFrequency || "", painNotes: d.painNotes || "",
    observation: d.observation || "",
    bodyFindings: d.bodyFindings || [],
    rom: (d.romMeasurements || []).map((r) => ({
      bodyPart: r.bodyPart, movement: r.movement, side: r.side,
      activeRom: s(r.activeRom), passiveRom: s(r.passiveRom), normalValue: s(r.normalValue), notes: r.notes || "",
    })),
    strength: (d.strengthMeasurements || []).map((r) => ({
      bodyPart: r.bodyPart, muscleGroup: r.muscleGroup, side: r.side, grade: s(r.grade), notes: r.notes || "",
    })),
    functional: (d.functionalItems || []).map((r) => ({
      activity: r.activity, difficulty: s(r.difficulty), notes: r.notes || "",
    })),
    bloodPressure: d.bloodPressure || "",
    heartRate: s(d.heartRate), respiratoryRate: s(d.respiratoryRate), temperature: s(d.temperature),
    oxygenSaturation: s(d.oxygenSaturation), weightKg: s(d.weightKg), heightCm: s(d.heightCm),
    extraVitals: d.extraVitals || [],
    investigations: d.investigations || [], investigationNotes: d.investigationNotes || "",
    clinicalFindings: d.clinicalFindings || "", impairments: d.impairments || "",
    functionalLimitations: d.functionalLimitations || "", clinicalImpression: d.clinicalImpression || "",
    precautions: d.precautions || "", additionalNotes: d.additionalNotes || "", therapistSignature: d.therapistSignature || "",
    awaitingMedical: !!d.awaitingMedical,
    diagnoses: (d.diagnoses || []).map((x) => ({
      id: x.id, title: x.title, category: (x as { category?: string }).category || "",
      bodyPart: (x as { bodyPart?: string | null }).bodyPart || "", affectedSide: (x as { affectedSide?: string | null }).affectedSide || "",
      severity: (x as { severity?: string | null }).severity || "", explanation: (x as { explanation?: string | null }).explanation || "",
      separate: !!(x as { separate?: boolean }).separate,
    })),
  };
}

export function numOrNull(v?: string | null): number | null {
  if (v === undefined || v === null || String(v).trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// The complaint and current pain come from the body chart; records made without one keep what they had.
export function complaintOf(v: FormValues): string {
  const parts = (v.bodyFindings || []).filter(hasFinding);
  return parts.length ? groupFindings(parts).map((g) => (g.diagnosis ? `${g.label}: ${g.diagnosis}` : g.label)).join("; ") : v.primaryComplaint.trim();
}

export function painOf(v: FormValues): number | undefined {
  const parts = (v.bodyFindings || []).filter(hasFinding);
  if (!parts.length) return v.painCurrent;
  const scores = parts.flatMap((f) => (f.pain != null ? [f.pain] : []));
  return scores.length ? Math.max(...scores) : undefined;
}

export function buildPayload(v: FormValues, opts: { patientId: string; therapistId: string; status: "DRAFT" | "COMPLETED"; includeDiagnoses: boolean }): Record<string, unknown> {
  const bodyPart = v.bodyPart.trim() || null;
  return {
    patientId: opts.patientId,
    therapistId: opts.therapistId,
    status: opts.status,
    primaryComplaint: complaintOf(v) || null,
    bodyPart,
    affectedSide: v.affectedSide || null,
    duration: v.duration.trim() || null,
    onset: v.onset || null,
    cause: v.cause.trim() || null,
    aggravating: v.aggravating.trim() || null,
    relieving: v.relieving.trim() || null,
    previousTreatment: v.previousTreatment.trim() || null,
    additionalHistory: v.additionalHistory.trim() || null,
    painCurrent: painOf(v) ?? null,
    painWorst: v.painWorst ?? null,
    painLowest: v.painLowest ?? null,
    painLocation: v.painLocation.trim() || null,
    painType: v.painType.trim() || null,
    painFrequency: v.painFrequency.trim() || null,
    painNotes: v.painNotes.trim() || null,
    observation: v.observation.trim() || null,
    bodyFindings: (v.bodyFindings || []).filter(hasFinding).map((f) => ({ ...f, notes: f.notes.trim() })),
    bloodPressure: v.bloodPressure.trim() || null,
    heartRate: numOrNull(v.heartRate),
    respiratoryRate: numOrNull(v.respiratoryRate),
    temperature: numOrNull(v.temperature),
    oxygenSaturation: numOrNull(v.oxygenSaturation),
    weightKg: numOrNull(v.weightKg),
    heightCm: numOrNull(v.heightCm),
    investigations: v.investigations,
    investigationNotes: v.investigationNotes.trim() || null,
    extraVitals: v.extraVitals.filter((x) => x.value.trim()).map((x) => ({ ...x, value: x.value.trim() })),
    clinicalFindings: v.clinicalFindings.trim() || null,
    impairments: v.impairments.trim() || null,
    functionalLimitations: v.functionalLimitations.trim() || null,
    clinicalImpression: v.clinicalImpression.trim() || null,
    precautions: v.precautions.trim() || null,
    additionalNotes: v.additionalNotes.trim() || null,
    therapistSignature: v.therapistSignature.trim() || null,
    // a correction draft doesn't own diagnoses — those are revised from the Diagnoses tab
    ...(opts.includeDiagnoses ? {
      awaitingMedical: v.awaitingMedical && !(v.diagnoses || []).length,
      diagnoses: (v.diagnoses || [])
        .filter((d) => d.title.trim() || d.category)
        .map((d) => withChart(d, v))
        .map((d) => ({
          id: d.id, title: d.title.trim(), category: d.category,
          bodyPart: d.bodyPart || null, affectedSide: d.affectedSide || null, severity: d.severity || null,
          explanation: d.explanation.trim() || null,
          separate: !!d.separate,
        })),
    } : {}),
    rom: (v.rom || [])
      .filter((r) => r.bodyPart.trim() && r.movement.trim() && r.side)
      .map((r) => ({
        bodyPart: r.bodyPart.trim(), movement: r.movement.trim(), side: r.side,
        activeRom: numOrNull(r.activeRom), passiveRom: numOrNull(r.passiveRom), normalValue: numOrNull(r.normalValue),
        notes: r.notes.trim() || null,
      })),
    strength: (v.strength || [])
      .filter((r) => r.bodyPart.trim() && r.muscleGroup.trim() && r.side)
      .map((r) => ({
        bodyPart: r.bodyPart.trim(), muscleGroup: r.muscleGroup.trim(), side: r.side,
        grade: Number(r.grade || 0), notes: r.notes.trim() || null,
      })),
    functional: (v.functional || [])
      .filter((r) => r.activity.trim())
      .map((r) => ({ activity: r.activity.trim(), difficulty: Number(r.difficulty || 0), notes: r.notes.trim() || null })),
  };
}

export function validateForComplete(v: FormValues, opts: { requireDiagnosis: boolean; requireVitals: boolean }): { section: number; message: string } | null {
  if (opts.requireVitals && !recordedVitals(v).length) return { section: 1, message: "Record at least one vital sign" };
  if (!complaintOf(v)) return { section: 2, message: "Record at least one part on the body chart to complete an assessment" };
  const romIdx = (v.rom || []).findIndex((r) => (r.bodyPart || r.movement || r.side || r.activeRom || r.passiveRom || r.normalValue) && (!r.bodyPart || !r.movement || !r.side));
  if (romIdx >= 0) return { section: 2, message: `ROM row ${romIdx + 1}: body part, movement and side are required (or clear the row)` };
  const strIdx = (v.strength || []).findIndex((r) => (r.bodyPart || r.muscleGroup || r.notes) && (!r.bodyPart || !r.muscleGroup || !r.side));
  if (strIdx >= 0) return { section: 2, message: `Muscle strength row ${strIdx + 1}: body part, muscle group and side are required` };
  const fnIdx = (v.functional || []).findIndex((r) => !r.activity && r.notes);
  if (fnIdx >= 0) return { section: 2, message: `Functional row ${fnIdx + 1}: choose an activity (or clear the row)` };
  if (opts.requireDiagnosis) {
    const dx = v.diagnoses || [];
    if (dx.length === 0) return {
      section: 3,
      message: v.awaitingMedical
        ? "Awaiting further investigation — add the diagnosis once the results are in, then complete"
        : "Add at least one diagnosis to complete the assessment, or request further investigation",
    };
    const bad = dx.findIndex((d) => d.title.trim().length < 2 || !d.category);
    if (bad >= 0) return { section: 3, message: `Diagnosis ${bad + 1}: a title and category are required` };
  }
  return null;
}
