// Session documentation: types, form schema and payload helpers.
import type { PaymentInfo } from "@/components/molecules/payment-badge";
import { z } from "zod";
import { PLAN_INTERVENTIONS } from "@/lib/constants";
import { bodyFindingSchema, hasFinding, parseBodyFindings } from "@/lib/body-findings";
export const CUSTOM = "__custom__";
export const UNSET = "__none__";
export const EDITABLE_STATUSES = ["PLANNED", "IN_PROGRESS"];

// ---- Vitals ----
export type VitalPhase = "START" | "END";
export interface SessionVital { id?: string; phase: VitalPhase; name: string; value: string; unit: string | null }

/** Selectable vital signs (name, unit, input hint). "Other" lets the user type any name. */
export const VITAL_TYPES = [
  { name: "Blood pressure", unit: "mmHg", hint: "e.g. 120/80" },
  { name: "Heart rate", unit: "bpm", hint: "e.g. 72" },
  { name: "Respiratory rate", unit: "breaths/min", hint: "e.g. 16" },
  { name: "SpO₂", unit: "%", hint: "e.g. 98" },
  { name: "Temperature", unit: "°C", hint: "e.g. 36.8" },
  { name: "Blood glucose", unit: "mmol/L", hint: "e.g. 5.4" },
  { name: "Weight", unit: "kg", hint: "e.g. 70" },
] as const;
export const OTHER_VITAL = "__other__";

// ---- Types ----
export interface SessionDetail {
  id: string;
  /** null for a session-only client */
  diagnosisId: string | null;
  patientId: string;
  therapistId: string;
  appointmentId: string | null;
  date: string;
  timeMin: number | null;
  durationMin: number | null;
  status: string;
  painLevel: number | null;
  painLevelEnd: number | null;
  vitals: SessionVital[];
  patientResponse: string | null;
  bodyFindings: string;
  observations: string | null;
  notes: string | null;
  therapistSignature: string | null;
  completedAt: string | null;
  updatedAt: string;
  payment?: PaymentInfo | null;
  diagnosis: {
    id: string;
    title: string;
    status: string;
    sessionsSinceReview: number;
    reviewThreshold: number;
    reviewDue: boolean;
    totalCompletedSessions: number;
    awaitingMedical: boolean;
    holdHistory: string;
    patient: { id: string; patientCode: string; firstName: string; lastName: string };
  } | null;
  patient: { id: string; patientCode: string; firstName: string; lastName: string; phone?: string | null; paymentArrangement?: string | null; isSessionClient?: boolean; clientNote?: string | null; admissions?: { ward: string | null; bed: string | null }[] };
  therapist: { id?: string; firstName: string; lastName: string } | null;
  interventions: { id: string; name: string; details: string | null; notes: string | null }[];
  appointment: { id: string; date: string; startMin: number; endMin?: number; status?: string; purpose?: string | null } | null;
}

export interface PackageTx {
  id: string;
  type: string;
  sessions: number;
  description: string | null;
  createdAt: string;
  patientPackage?: {
    totalSessions: number;
    usedSessions: number;
    package?: { name?: string; sessions?: number } | null;
  } | null;
}

export interface SessionPlan {
  id: string; version: number; status: string;
  sessionsPerWeek: number | null; scheduleUnit: string; expectedTotalSessions: number | null; sessionDurationMin: number | null;
  contraindications: string | null; restrictions: string | null; activitiesToAvoid: string | null; specialPrecautions: string | null;
  objectives: { id: string; description: string; target: string | null; timeline: string | null; status: string }[];
  interventions: { id: string; name: string; description: string | null; frequency: string | null; duration: string | null; instructions: string | null; targetArea: string | null; intensity: string | null; condition: string | null }[];
}

export interface DetailResponse {
  session: SessionDetail;
  packageTransactions: PackageTx[];
  plan: SessionPlan | null;
}

export interface CompleteResponse {
  session: SessionDetail;
  reviewDue: boolean;
  packageInfo: { deducted: boolean; remaining?: number | null };
  sessionsSinceReview: number;
  threshold: number;
  packageTransactions: PackageTx[];
}

// ---- Documentation form helpers ----
export const formSchema = z.object({
  therapistId: z.string().min(1, "Select the therapist"),
  painLevel: z.number().min(0).max(10).nullable(),
  painLevelEnd: z.number().min(0).max(10).nullable(),
  vitals: z.array(z.object({
    phase: z.enum(["START", "END"]),
    name: z.string().min(1).max(60),
    value: z.string().min(1).max(40),
    unit: z.string().max(20).nullable(),
  })).max(40),
  patientResponse: z.string().max(2000),
  bodyFindings: z.array(bodyFindingSchema).max(40),
  observations: z.string().max(4000),
  notes: z.string().max(4000),
  durationMin: z.string().max(5).refine((v) => v === "" || /^\d+$/.test(v), "Duration must be a number"),
  therapistSignature: z.string().max(120),
  interventions: z.array(z.object({
    fromPlan: z.boolean(),
    preset: z.string().min(1),
    customName: z.string().max(120),
    details: z.string().max(500),
    notes: z.string().max(1000),
  })).max(30),
});

export type FormValues = z.infer<typeof formSchema>;

type PlannedIntervention = { name: string; targetArea?: string | null; condition?: string | null };

/** Name a planned intervention is recorded under; the target area tells apart two with the same name. */
export function plannedName(item: PlannedIntervention, all: PlannedIntervention[]) {
  const repeated = all.filter((i) => i.name === item.name).length > 1;
  const tag = [item.targetArea, item.condition].filter(Boolean).join(", ");
  return repeated && tag ? `${item.name} (${tag})` : item.name;
}

function toRow(name: string, saved: { details: string | null; notes: string | null } | null, fromPlan: boolean): FormValues["interventions"][number] {
  const preset = (PLAN_INTERVENTIONS as readonly string[]).includes(name);
  return { fromPlan, preset: preset ? name : CUSTOM, customName: preset ? "" : name, details: saved?.details ?? "", notes: saved?.notes ?? "" };
}

/** Every planned intervention is always listed (filled with what was saved), followed by any others added on the session. */
export function buildDefaults(session: SessionDetail, planned: PlannedIntervention[] = []): FormValues {
  const extra = [...session.interventions];
  const fromPlan = planned.map((item) => {
    const name = plannedName(item, planned);
    const at = extra.findIndex((i) => i.name === name);
    const saved = at >= 0 ? extra.splice(at, 1)[0] : null;
    return toRow(name, saved, true);
  });
  const rows = [...fromPlan, ...extra.map((i) => toRow(i.name, i, false))];
  return {
    therapistId: session.therapistId ?? "",
    painLevel: session.painLevel ?? null,
    painLevelEnd: session.painLevelEnd ?? null,
    vitals: (session.vitals ?? []).map((v) => ({ phase: v.phase, name: v.name, value: v.value, unit: v.unit })),
    patientResponse: session.patientResponse ?? "",
    bodyFindings: parseBodyFindings(session.bodyFindings),
    observations: session.observations ?? "",
    notes: session.notes ?? "",
    durationMin: session.durationMin !== null && session.durationMin !== undefined ? String(session.durationMin) : "",
    therapistSignature: session.therapistSignature ?? "",
    interventions: rows.length ? rows : [{ fromPlan: false, preset: UNSET, customName: "", details: "", notes: "" }],
  };
}

export function rowsFrom(values: FormValues) {
  return values.interventions
    // a planned intervention left blank wasn't done, so it isn't recorded
    .filter((r) => !r.fromPlan || !!(r.details.trim() || r.notes.trim()))
    .map((r) => ({
      name: r.preset === CUSTOM ? r.customName.trim() : r.preset === UNSET ? "" : r.preset,
      details: r.details.trim() || undefined,
      notes: r.notes.trim() || undefined,
    }))
    .filter((r) => r.name.length > 0);
}

export function payloadFrom(values: FormValues): Record<string, unknown> {
  return {
    therapistId: values.therapistId,
    painLevel: values.painLevel,
    painLevelEnd: values.painLevelEnd,
    vitals: values.vitals.filter((v) => v.value.trim()).map((v) => ({ phase: v.phase, name: v.name.trim(), value: v.value.trim(), unit: v.unit?.trim() || null })),
    patientResponse: values.patientResponse.trim() || null,
    bodyFindings: values.bodyFindings.filter(hasFinding).map((f) => ({ ...f, notes: f.notes.trim() })),
    observations: values.observations.trim() || null,
    notes: values.notes.trim() || null,
    durationMin: values.durationMin.trim() === "" ? null : Number(values.durationMin),
    therapistSignature: values.therapistSignature.trim() || null,
    interventions: rowsFrom(values),
  };
}
