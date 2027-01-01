// ============ Assessments module: internal helpers shared by route handlers (not a route) ============
import { paymentFor } from "@/server/services/pricing";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db, ApiError, getSetting, parseJson } from "@/server/api-exports";
import { DIAGNOSIS_CATEGORIES, SEVERITIES, SIDES } from "@/lib/constants";
import { canonicalBodyPart } from "@/lib/body-part";
import { combineConditions } from "@/lib/conditions";
import { bodyFindingSchema, parseBodyFindings } from "@/lib/body-findings";
import { parseExtraVitals, recordedVitals } from "@/lib/assessment-vitals";

// ---- Normalizers (SQLite: trim, empty strings -> null) ----
export function str(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t === "" ? null : t;
}
export function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
export function clampInt(v: unknown, min: number, max: number): number | null {
  const n = num(v);
  return n === null ? null : Math.min(max, Math.max(min, Math.round(n)));
}

// ---- Input schema (POST create + PATCH draft update share the same shape) ----
/** A diagnosis entered inside the assessment form. `id` is present when it already exists (draft re-save). */
export const diagnosisInputSchema = z.object({
  id: z.string().optional(),
  // a draft may be unfinished; completing checks both
  title: z.string().trim(),
  category: z.string(),
  bodyPart: z.string().nullish(),
  affectedSide: z.string().nullish(),
  severity: z.string().nullish(),
  explanation: z.string().nullish(),
  // gets its own case (plan, sessions, discharge) instead of joining the others
  separate: z.boolean().optional(),
});
export type DiagnosisInput = z.infer<typeof diagnosisInputSchema>;

export const assessmentInputSchema = z.object({
  patientId: z.string().min(1, "patientId is required"),
  diagnoses: z.array(diagnosisInputSchema).max(10).optional(),
  awaitingMedical: z.boolean().optional(),
  therapistId: z.string().min(1).optional(),
  status: z.enum(["DRAFT", "COMPLETED"]).optional(),
  assessmentDate: z.string().optional(),
  // Presenting complaint
  primaryComplaint: z.string().nullish(),
  bodyPart: z.string().nullish(),
  affectedSide: z.string().nullish(),
  duration: z.string().nullish(),
  onset: z.string().nullish(),
  cause: z.string().nullish(),
  aggravating: z.string().nullish(),
  relieving: z.string().nullish(),
  previousTreatment: z.string().nullish(),
  additionalHistory: z.string().nullish(),
  // Pain assessment
  painCurrent: z.number().nullish(),
  painWorst: z.number().nullish(),
  painLowest: z.number().nullish(),
  painLocation: z.string().nullish(),
  painType: z.string().nullish(),
  painFrequency: z.string().nullish(),
  painNotes: z.string().nullish(),
  // Physical observation
  observation: z.string().nullish(),
  posture: z.string().nullish(),
  swelling: z.string().nullish(),
  deformity: z.string().nullish(),
  skinCondition: z.string().nullish(),
  muscleWasting: z.string().nullish(),
  gait: z.string().nullish(),
  // Vitals
  bloodPressure: z.string().nullish(),
  heartRate: z.number().nullish(),
  respiratoryRate: z.number().nullish(),
  temperature: z.number().nullish(),
  oxygenSaturation: z.number().nullish(),
  weightKg: z.number().nullish(),
  heightCm: z.number().nullish(),
  extraVitals: z.array(z.object({
    name: z.string().trim().min(1).max(60),
    value: z.string().trim().min(1).max(60),
    unit: z.string().trim().max(20).nullable(),
  })).max(30).optional(),
  // Clinical findings
  investigations: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  investigationNotes: z.string().max(300).nullish(),
  clinicalFindings: z.string().nullish(),
  impairments: z.string().nullish(),
  functionalLimitations: z.string().nullish(),
  clinicalImpression: z.string().nullish(),
  precautions: z.string().nullish(),
  additionalNotes: z.string().nullish(),
  therapistSignature: z.string().nullish(),
  // Body chart: one entry per body part
  bodyFindings: z.array(bodyFindingSchema).max(40).optional(),
  // Nested measurement rows
  rom: z.array(z.object({
    bodyPart: z.string().min(1, "ROM: body part is required"),
    movement: z.string().min(1, "ROM: movement is required"),
    side: z.string().min(1, "ROM: side is required"),
    activeRom: z.union([z.number(), z.string()]).nullish(),
    passiveRom: z.union([z.number(), z.string()]).nullish(),
    normalValue: z.union([z.number(), z.string()]).nullish(),
    notes: z.string().nullish(),
  })).optional(),
  strength: z.array(z.object({
    bodyPart: z.string().min(1, "Strength: body part is required"),
    muscleGroup: z.string().min(1, "Strength: muscle group is required"),
    side: z.string().min(1, "Strength: side is required"),
    grade: z.union([z.number(), z.string()]),
    notes: z.string().nullish(),
  })).optional(),
  functional: z.array(z.object({
    activity: z.string().min(1, "Functional: activity is required"),
    difficulty: z.union([z.number(), z.string()]),
    notes: z.string().nullish(),
  })).optional(),
});
export type AssessmentInput = z.infer<typeof assessmentInputSchema>;

/** PATCH: everything optional + correction controls (action/reason). */
export const assessmentPatchSchema = assessmentInputSchema.partial().extend({
  action: z.string().optional(),
  reason: z.string().nullish(),
});

// ---- Scalar field mapping (partial=true only emits provided keys — never nulls out data) ----
const TEXT_FIELDS = [
  "primaryComplaint", "bodyPart", "affectedSide", "duration", "onset", "cause",
  "aggravating", "relieving", "previousTreatment", "additionalHistory",
  "painLocation", "painType", "painFrequency", "painNotes",
  "observation", "posture", "swelling", "deformity", "skinCondition", "muscleWasting", "gait",
  "bloodPressure",
  "clinicalFindings", "impairments", "functionalLimitations", "clinicalImpression",
  "precautions", "additionalNotes", "therapistSignature", "investigationNotes",
] as const;
const PAIN_FIELDS = ["painCurrent", "painWorst", "painLowest"] as const;
const VITAL_INT_FIELDS = ["heartRate", "respiratoryRate", "oxygenSaturation"] as const;
const VITAL_FLOAT_FIELDS = ["temperature", "weightKg", "heightCm"] as const;

/** Canonical body part: standard name keeps its spelling, ALL CAPS kept, anything else "Sentence case". */
export async function resolveBodyPart(_clinicId: string, raw: unknown): Promise<string | null> {
  const t = str(raw);
  return t ? canonicalBodyPart(t) : null;
}

export function assessmentFields(b: Partial<AssessmentInput>, partial: boolean): Record<string, unknown> {
  const src = b as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const set = (key: string, value: unknown) => {
    if (!partial || src[key] !== undefined) out[key] = value;
  };
  for (const f of TEXT_FIELDS) set(f, str(src[f]));
  for (const f of PAIN_FIELDS) set(f, clampInt(src[f], 0, 10));
  for (const f of VITAL_INT_FIELDS) set(f, clampInt(src[f], 0, 999));
  for (const f of VITAL_FLOAT_FIELDS) set(f, num(src[f]));
  // a correction draft passes on the stored JSON as it is
  set("extraVitals", typeof src.extraVitals === "string" ? src.extraVitals : JSON.stringify(src.extraVitals ?? []));
  set("investigations", typeof src.investigations === "string" ? src.investigations : JSON.stringify(src.investigations ?? []));
  set("bodyFindings", typeof src.bodyFindings === "string" ? src.bodyFindings : JSON.stringify(src.bodyFindings ?? []));
  return out;
}

// ---- Nested row mappers (drop incomplete rows; coerce numeric strings) ----
export function romRows(rows: AssessmentInput["rom"]) {
  return (rows || []).map((r) => ({
    bodyPart: (r.bodyPart || "").trim(),
    movement: (r.movement || "").trim(),
    side: (r.side || "").trim(),
    activeRom: num(r.activeRom),
    passiveRom: num(r.passiveRom),
    normalValue: num(r.normalValue),
    notes: str(r.notes),
  })).filter((r) => r.bodyPart && r.movement && r.side);
}

export function strengthRows(rows: AssessmentInput["strength"]) {
  return (rows || []).map((r) => ({
    bodyPart: (r.bodyPart || "").trim(),
    muscleGroup: (r.muscleGroup || "").trim(),
    side: (r.side || "").trim(),
    grade: clampInt(r.grade, 0, 5) ?? 0,
    notes: str(r.notes),
  })).filter((r) => r.bodyPart && r.muscleGroup && r.side);
}

export function functionalRows(rows: AssessmentInput["functional"]) {
  return (rows || []).map((r) => ({
    activity: (r.activity || "").trim(),
    difficulty: clampInt(r.difficulty, 0, 4) ?? 0,
    notes: str(r.notes),
  })).filter((r) => r.activity);
}

// ---- Diagnoses created inside the assessment form ----
function validateDiagnosisEnums(d: DiagnosisInput) {
  if (d.category && !(DIAGNOSIS_CATEGORIES as readonly string[]).includes(d.category)) {
    throw new ApiError(400, `Invalid diagnosis category — expected one of: ${DIAGNOSIS_CATEGORIES.join(", ")}`);
  }
  if (d.severity && !(SEVERITIES as readonly string[]).includes(d.severity)) {
    throw new ApiError(400, `Invalid severity — expected one of: ${SEVERITIES.join(", ")}`);
  }
  if (d.affectedSide && !(SIDES as readonly string[]).includes(d.affectedSide)) {
    throw new ApiError(400, `Invalid affected side — expected one of: ${SIDES.join(", ")}`);
  }
}

/** Diagnoses typed into a draft assessment (stored as JSON on the assessment until it is completed). */
export function parseDraftDiagnoses(raw: string | null | undefined): DiagnosisInput[] {
  try {
    const v = JSON.parse(raw || "[]");
    return Array.isArray(v) ? (v as DiagnosisInput[]) : [];
  } catch {
    return [];
  }
}

/** Diagnoses to show for an assessment: real rows once completed, the typed drafts before that. */
export function shapeDiagnoses<T extends { status: string; draftDiagnoses: string; diagnoses: unknown[] }>(a: T) {
  return a.status === "DRAFT" ? parseDraftDiagnoses(a.draftDiagnoses).map((d) => ({ ...d, status: "DRAFT" })) : a.diagnoses;
}

/**
 * Keep the diagnoses of a DRAFT assessment (validated, stored on the assessment).
 * Correction drafts (correctedFromId) don't own diagnoses — those are revised from the Diagnoses tab.
 */
export async function syncAssessmentDiagnosesTx(
  tx: Prisma.TransactionClient,
  a: { id: string; correctedFromId: string | null },
  diagnoses: DiagnosisInput[] | undefined,
) {
  if (a.correctedFromId || diagnoses === undefined) return;
  diagnoses.forEach(validateDiagnosisEnums);
  const cleaned = diagnoses.map((d) => ({
    title: d.title.trim(), category: d.category, bodyPart: str(d.bodyPart), affectedSide: str(d.affectedSide),
    severity: str(d.severity), explanation: str(d.explanation), ...(d.separate ? { separate: true } : {}),
  }));
  await tx.assessment.update({ where: { id: a.id }, data: { draftDiagnoses: JSON.stringify(cleaned) } });
}

/**
 * Complete an assessment inside a transaction:
 * - at least one vital sign is required (a correction draft keeps what the original recorded)
 * - at least one diagnosis is required (a correction draft keeps the diagnoses of the assessment it corrects)
 * - each typed diagnosis becomes a Diagnosis row (a case) awaiting its treatment plan
 * - marks COMPLETED with completedAt
 */
export async function completeAssessmentTx(tx: Prisma.TransactionClient, assessmentId: string) {
  const a = await tx.assessment.findUnique({
    where: { id: assessmentId },
    include: { patient: { select: { id: true, firstName: true, lastName: true } } },
  });
  if (!a) throw new ApiError(404, "Assessment not found");
  if (!a.correctedFromId && !recordedVitals(a).length) throw new ApiError(400, "Record at least one vital sign to complete the assessment");
  const drafts = parseDraftDiagnoses(a.draftDiagnoses);
  if (!a.correctedFromId && drafts.length === 0) {
    throw new ApiError(400, "Add at least one diagnosis before completing the assessment");
  }
  const threshold = Math.max(1, parseInt(await getSetting(a.clinicId, "reviewThreshold", "15"), 10) || 15);
  const created: string[] = [];
  for (const d of drafts) {
    validateDiagnosisEnums(d);
    if (d.title.trim().length < 2 || !d.category) throw new ApiError(400, "Every diagnosis needs a title and a category");
  }
  const conditions = drafts.map((d) => ({
    title: d.title.trim(), category: d.category,
    bodyPart: str(d.bodyPart) ?? a.bodyPart ?? null, affectedSide: str(d.affectedSide) ?? a.affectedSide ?? null,
    severity: str(d.severity), explanation: str(d.explanation),
  }));
  // one case for everything treated together, plus one for each marked to be treated separately
  const together = conditions.filter((_, i) => !drafts[i].separate);
  const cases = [...(together.length ? [together] : []), ...conditions.filter((_, i) => drafts[i].separate).map((c) => [c])];
  for (const list of cases) {
    const combined = combineConditions(list);
    await tx.diagnosis.create({
      data: {
        clinicId: a.clinicId, patientId: a.patientId, assessmentId: a.id, ...combined,
        diagnosisDate: new Date(), therapistId: a.therapistId, reviewThreshold: threshold, status: "AWAITING_PLAN",
      },
    });
    created.push(combined.title);
  }
  await tx.assessment.update({ where: { id: assessmentId }, data: { status: "COMPLETED", completedAt: new Date(), draftDiagnoses: "[]", awaitingMedical: false } });
  // a correction replaces the record it corrects: its diagnoses move to the corrected version
  if (a.correctedFromId) {
    await tx.diagnosis.updateMany({ where: { assessmentId: a.correctedFromId }, data: { assessmentId } });
  }
  return {
    patientId: a.patientId,
    patientName: `${a.patient.firstName} ${a.patient.lastName}`,
    diagnosisTitles: created,
    therapistId: a.therapistId,
  };
}

// ---- Therapist resolution (body value wins; fallback to the auth user's staff profile) ----
export async function resolveTherapistId(clinicId: string, therapistId: string | undefined, userId?: string): Promise<string> {
  if (therapistId) {
    const s = await db.staffProfile.findFirst({ where: { id: therapistId, clinicId }, select: { id: true } });
    if (!s) throw new ApiError(400, "Selected therapist not found in this clinic");
    return s.id;
  }
  if (userId) {
    const s = await db.staffProfile.findFirst({ where: { clinicId, userId, isTherapist: true }, select: { id: true } });
    if (s) return s.id;
  }
  throw new ApiError(400, "therapistId is required");
}

// ---- Shared selects & enrichment ----
export const patientSelect = { select: { id: true, patientCode: true, firstName: true, lastName: true, currentStatus: true, assignedTherapistId: true } } as const;

export async function staffNames(clinicId: string, ids: string[]): Promise<Map<string, string>> {
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return new Map();
  const rows = await db.staffProfile.findMany({
    where: { id: { in: uniq }, clinicId },
    select: { id: true, firstName: true, lastName: true },
  });
  return new Map(rows.map((r) => [r.id, `${r.firstName} ${r.lastName}`]));
}

/** Full assessment detail: nested rows + patient + diagnoses (the cases it produced) + therapist profile. */
export async function assessmentDetail(id: string, clinicId: string) {
  const a = await db.assessment.findFirst({
    where: { id, clinicId },
    include: {
      patient: patientSelect,
      diagnoses: { orderBy: { createdAt: "asc" }, include: { therapist: { select: { firstName: true, lastName: true } } } },
      romMeasurements: true,
      strengthMeasurements: true,
      functionalItems: true,
    },
  });
  if (!a) throw new ApiError(404, "Assessment not found");
  const therapist = await db.staffProfile.findUnique({
    where: { id: a.therapistId },
    select: { id: true, firstName: true, lastName: true, jobTitle: true },
  });
  const diagnoses = a.diagnoses.map(({ therapist: t, ...d }) => ({ ...d, therapistName: `${t.firstName} ${t.lastName}` }));
  const payment = (await paymentFor(clinicId, { assessments: [a.id] })).get(a.id) ?? null;
  return { ...a, bodyFindings: parseBodyFindings(a.bodyFindings), extraVitals: parseExtraVitals(a.extraVitals), investigations: parseJson<string[]>(a.investigations, []), diagnoses: shapeDiagnoses({ ...a, diagnoses }), therapist, payment };
}
