"use client";
// ============ Assessments module: typed client API helpers + shared hooks ============
import type { PaymentInfo } from "@/components/molecules/payment-badge";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import type { BodyFinding, BodyRecord } from "@/lib/body-findings";
import { useTherapistOptions } from "@/components/features/staff/use-therapists";

export interface ListRes<T> { items: T[]; total: number; page: number; pageSize: number }

export interface PatientLite {
  id: string; patientCode?: string | null; firstName?: string | null; lastName?: string | null;
  currentStatus?: string | null; phone?: string | null; assignedTherapistId?: string | null;
}
/** A diagnosis as shown next to an assessment. */
export interface DiagnosisLite { id: string; title: string; status: string }
export interface StaffLite {
  id: string; firstName: string; lastName: string; jobTitle?: string | null;
  isTherapist?: boolean; employmentStatus?: string; staffRole?: string;
}

export interface RomRow {
  id?: string;
  bodyPart: string; movement: string; side: string;
  activeRom?: number | string | null; passiveRom?: number | string | null;
  normalValue?: number | string | null; notes?: string | null;
}
export interface StrengthRow { id?: string; bodyPart: string; muscleGroup: string; side: string; grade?: number | string; notes?: string | null }
export interface FunctionalRow { id?: string; activity: string; difficulty?: number | string; notes?: string | null }

export interface TherapistInfo { id?: string; firstName?: string | null; lastName?: string | null; jobTitle?: string | null }

export interface AssessmentListItem {
  id: string; patientId: string; correctedFromId?: string | null; therapistId: string; assessmentDate: string; status: string;
  primaryComplaint?: string | null; bodyPart?: string | null; affectedSide?: string | null;
  painCurrent?: number | null; painWorst?: number | null; painLowest?: number | null;
  completedAt?: string | null; createdAt?: string;
  patient?: PatientLite | null;
  diagnoses?: DiagnosisLite[];
  therapist?: TherapistInfo | null;
  therapistName?: string | null;
  payment?: PaymentInfo | null;
  _count?: { romMeasurements?: number; strengthMeasurements?: number; functionalItems?: number };
}

export interface AssessmentDetail extends AssessmentListItem {
  diagnoses?: DiagnosisListItem[];
  duration?: string | null; onset?: string | null; cause?: string | null;
  aggravating?: string | null; relieving?: string | null;
  previousTreatment?: string | null; additionalHistory?: string | null;
  painLocation?: string | null; painType?: string | null; painFrequency?: string | null; painNotes?: string | null;
  observation?: string | null;
  awaitingMedical?: boolean;
  bodyFindings?: BodyFinding[];
  posture?: string | null; swelling?: string | null; deformity?: string | null;
  skinCondition?: string | null; muscleWasting?: string | null; gait?: string | null;
  bloodPressure?: string | null; heartRate?: number | null; respiratoryRate?: number | null;
  temperature?: number | null; oxygenSaturation?: number | null; weightKg?: number | null; heightCm?: number | null;
  extraVitals?: { name: string; value: string; unit: string | null }[];
  investigations?: string[]; investigationNotes?: string | null;
  clinicalFindings?: string | null; impairments?: string | null; functionalLimitations?: string | null;
  clinicalImpression?: string | null; precautions?: string | null; additionalNotes?: string | null;
  therapistSignature?: string | null;
  romMeasurements?: RomRow[]; strengthMeasurements?: StrengthRow[]; functionalItems?: FunctionalRow[];
}

export interface DiagnosisChangeEntry {
  date: string; from: string; justification: string; by: string;
  previous?: { title: string; category: string; bodyPart?: string | null; affectedSide?: string | null; severity?: string | null; explanation?: string | null };
}

export type { BodyFinding };

/** A diagnosis row inside the assessment form (not yet, or already, saved). */
export interface DiagnosisDraft {
  id?: string; title: string; category: string; bodyPart: string; affectedSide: string; severity: string;
  explanation: string;
  separate?: boolean;
}

export interface DiagnosisListItem {
  id: string; patientId: string; assessmentId: string; title: string; category: string;
  bodyPart?: string | null; affectedSide?: string | null; severity?: string | null;
  explanation?: string | null; diagnosisDate: string; status: string;
  therapistId: string; changeHistory?: string | null; createdAt?: string;
  totalCompletedSessions?: number; sessionsSinceReview?: number; reviewThreshold?: number; reviewDue?: boolean;
  patient?: PatientLite | null;
  assessment?: { id: string; status: string; assessmentDate: string; painCurrent?: number | null; painWorst?: number | null } | null;
  therapistName?: string | null;
}

// ---- querystring builder ----
function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

// ---- assessments ----
export function fetchAssessments(params: {
  patientId?: string; status?: string; search?: string; page?: number; pageSize?: number; stats?: boolean;
}): Promise<ListRes<AssessmentListItem> & { stats?: { total: number; drafts: number; completed: number } }> {
  return apiFetch<ListRes<AssessmentListItem> & { stats?: { total: number; drafts: number; completed: number } }>(`/api/assessments${qs(params)}`);
}
export function fetchAssessment(id: string): Promise<AssessmentDetail> {
  return apiFetch<AssessmentDetail>(`/api/assessments/${id}`);
}
export function createAssessment(body: Record<string, unknown>): Promise<AssessmentDetail> {
  return apiFetch<AssessmentDetail>("/api/assessments", { method: "POST", json: body });
}
export function updateAssessment(id: string, body: Record<string, unknown>): Promise<AssessmentDetail> {
  return apiFetch<AssessmentDetail>(`/api/assessments/${id}`, { method: "PATCH", json: body });
}

// ---- pending (to-do) list ----
export interface PendingAssessment {
  stage: "AWAITING" | "DRAFT"; since: string; assessmentId: string | null; patient: PatientLite;
  therapistName: string | null; complaint: string | null; correction: boolean; awaitingMedical: boolean;
  payment?: PaymentInfo | null;
}
export function fetchPendingAssessments(params: { stage?: string; search?: string; page?: number; pageSize?: number }) {
  return apiFetch<ListRes<PendingAssessment> & { stats: { awaiting: number; drafts: number } }>(`/api/assessments/pending${qs(params)}`);
}

// ---- diagnoses ----
export function fetchDiagnoses(params: {
  assessmentId?: string; patientId?: string; status?: string; category?: string; search?: string; page?: number; pageSize?: number;
}): Promise<ListRes<DiagnosisListItem>> {
  return apiFetch<ListRes<DiagnosisListItem>>(`/api/diagnoses${qs(params)}`);
}
export function createDiagnosis(body: Record<string, unknown>): Promise<DiagnosisListItem> {
  return apiFetch<DiagnosisListItem>("/api/diagnoses", { method: "POST", json: body });
}
export function updateDiagnosis(id: string, body: Record<string, unknown>): Promise<DiagnosisListItem> {
  return apiFetch<DiagnosisListItem>(`/api/diagnoses/${id}`, { method: "PATCH", json: body });
}
export function parseHistory(raw?: string | null): DiagnosisChangeEntry[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? (v as DiagnosisChangeEntry[]) : [];
  } catch {
    return [];
  }
}

// ---- cross-module endpoints (owned by other agents — defensively parsed, never throw) ----
function extractItems<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) return payload as T[];
  const p = payload as Record<string, unknown> | null | undefined;
  if (!p) return [];
  const arr = p.items ?? p.patients ?? p.staff ?? p.diagnoses ?? p.data;
  return Array.isArray(arr) ? (arr as T[]) : [];
}

export async function searchPatients(search: string, hasActivePlan?: boolean): Promise<PatientLite[]> {
  try {
    const res = await apiFetch<unknown>(`/api/patients${qs({ search, page: 1, pageSize: 20, hasActivePlan: hasActivePlan ? "true" : undefined })}`);
    return extractItems<PatientLite>(res);
  } catch {
    return [];
  }
}

export interface PatientBundle { patient: PatientLite; diagnoses: DiagnosisLite[] }

export async function fetchPatientBundle(patientId: string): Promise<PatientBundle | null> {
  try {
    const res = await apiFetch<Record<string, unknown>>(`/api/patients/${patientId}?view=summary`);
    const root = (res ?? {}) as Record<string, unknown>;
    const maybePatient = (root.patient ?? root) as Record<string, unknown>;
    const rawDx = root.diagnoses ?? maybePatient?.diagnoses ?? [];
    const diagnoses = Array.isArray(rawDx) ? (rawDx as DiagnosisLite[]) : [];
    const patient: PatientLite = {
      id: (maybePatient?.id as string) || patientId,
      patientCode: (maybePatient?.patientCode as string) ?? null,
      firstName: (maybePatient?.firstName as string) ?? "",
      lastName: (maybePatient?.lastName as string) ?? "",
      currentStatus: (maybePatient?.currentStatus as string) ?? null,
      phone: (maybePatient?.phone as string) ?? null,
      assignedTherapistId: (maybePatient?.assignedTherapistId as string) ?? null,
    };
    return { patient, diagnoses };
  } catch {
    return null;
  }
}

/** Active therapists, from the shared therapists cache (see staff/use-therapists). */
export const activeTherapists = (items: StaffLite[]): StaffLite[] =>
  items.filter((s) => (s.employmentStatus || "ACTIVE") === "ACTIVE");

export function useActiveTherapists(enabled = true) {
  return useTherapistOptions(activeTherapists, enabled);
}

// ---- small debounce hook ----
export function useDebounced<T>(value: T, delay = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

// Custom functional activities saved on earlier assessments
export function useCustomActivities() {
  return useQuery({
    queryKey: ["assessments", "activities"],
    queryFn: async () => (await apiFetch<{ items: string[] }>("/api/assessments/activities")).items,
    staleTime: 60_000,
  });
}

// The patient's body chart entries from completed assessments and sessions
export function useBodyHistory(patientId: string, enabled = true) {
  return useQuery({
    queryKey: ["patients", "body-history", patientId],
    queryFn: async () => (await apiFetch<{ items: BodyRecord[] }>(`/api/patients/${patientId}/body-history`)).items,
    enabled,
  });
}

// Possible diagnoses recorded on earlier body charts (merged with the suggested ones)
export function useRecordedDiagnoses() {
  return useQuery({
    queryKey: ["assessments", "body-diagnoses"],
    queryFn: async () => (await apiFetch<{ items: { area: string; name: string }[] }>("/api/assessments/body-diagnoses")).items,
    staleTime: 60_000,
  });
}

// Custom body parts saved on earlier assessments (merged with the standard list in the form)
export function useCustomBodyParts() {
  return useQuery({
    queryKey: ["assessments", "body-parts"],
    queryFn: async () => (await apiFetch<{ items: string[] }>("/api/assessments/body-parts")).items,
    staleTime: 60_000,
  });
}
