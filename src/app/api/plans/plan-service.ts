// ============ Treatment Plans: shared transactional logic ============
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ApiError } from "@/server/api";

export type Tx = Prisma.TransactionClient;

/** Plan statuses that count as "currently governing treatment". */
export const PLAN_GOVERNING_STATUSES = ["ACTIVE", "UNDER_REVIEW"];

/** Diagnosis statuses that allow plan creation. */
export const PLANABLE_DIAGNOSIS_STATUSES = ["AWAITING_PLAN", "ACTIVE_TREATMENT", "UNDER_REVIEW", "ON_HOLD"];

// ---- input shapes (already validated & normalized by route zod schemas) ----
export interface ObjectiveInput {
  description: string;
  baseline?: string | null;
  target?: string | null;
  unit?: string | null;
  priority?: string | null;
  timeline?: string | null;
  expectedDate?: Date | null;
  status?: string | null;
  notes?: string | null;
  condition?: string | null;
}

export interface InterventionInput {
  name: string;
  description?: string | null;
  frequency?: string | null;
  duration?: string | null;
  instructions?: string | null;
  notes?: string | null;
  targetArea?: string | null;
  intensity?: string | null;
  condition?: string | null;
}

export interface ScheduleInput {
  sessionsPerWeek?: number | null;
  scheduleUnit?: string;
  expectedTotalSessions?: number | null;
  sessionDurationMin?: number | null;
  startDate?: Date | null;
  endDate?: Date | null;
  reviewThresholdSessions?: number | null;
}

export interface PrecautionsInput {
  contraindications?: string | null;
  restrictions?: string | null;
  activitiesToAvoid?: string | null;
  specialPrecautions?: string | null;
  patientRecommendations?: string | null;
  referralInstructions?: string | null;
}

// ---- lookups ----

/** Find a plan scoped to the clinic; throws 404 when missing. */
export async function findPlan(id: string, clinicId: string) {
  const plan = await db.treatmentPlan.findFirst({ where: { id, clinicId } });
  if (!plan) throw new ApiError(404, "Treatment plan not found");
  return plan;
}

/** Load the diagnosis (clinic-scoped); a plan needs the assessment it was made in to be completed. */
export async function findPlanableDiagnosis(diagnosisId: string, clinicId: string) {
  const diagnosis = await db.diagnosis.findFirst({
    where: { id: diagnosisId, clinicId },
    include: { patient: { select: { firstName: true, lastName: true } }, assessment: { select: { status: true } } },
  });
  if (!diagnosis) throw new ApiError(404, "Diagnosis not found");
  if (diagnosis.assessment.status !== "COMPLETED") {
    throw new ApiError(409, "Complete this patient's assessment before creating a treatment plan");
  }
  if (!PLANABLE_DIAGNOSIS_STATUSES.includes(diagnosis.status)) {
    throw new ApiError(409, `Plans can only be created for diagnoses awaiting a plan, in active treatment, under review or on hold (current: ${diagnosis.status})`);
  }
  return diagnosis;
}

export async function maxPlanVersion(tx: Tx, diagnosisId: string): Promise<number> {
  const agg = await tx.treatmentPlan.aggregate({ where: { diagnosisId }, _max: { version: true } });
  return agg._max.version ?? 0;
}

// ---- create / activate ----

/** Creates objectives → interventions for an existing plan. */
export async function createPlanChildrenTx(tx: Tx, planId: string, opts: {
  objectives: ObjectiveInput[];
  interventions: InterventionInput[];
}) {
  for (const o of opts.objectives) {
    await tx.planObjective.create({
      data: {
        planId: planId,
        description: o.description,
        baseline: o.baseline ?? null,
        target: o.target ?? null,
        unit: o.unit ?? null,
        priority: o.priority ?? null,
        timeline: o.timeline ?? null,
        expectedDate: o.expectedDate ?? null,
        status: o.status || "PENDING",
        notes: o.notes ?? null,
        condition: o.condition ?? null,
      },
    });
  }

  for (const iv of opts.interventions) {
    await tx.planIntervention.create({
      data: {
        planId: planId,
        name: iv.name,
        description: iv.description ?? null,
        frequency: iv.frequency ?? null,
        duration: iv.duration ?? null,
        instructions: iv.instructions ?? null,
        notes: iv.notes ?? null,
        targetArea: iv.targetArea ?? null,
        intensity: iv.intensity ?? null,
        condition: iv.condition ?? null,
      },
    });
  }

}

/**
 * Create one plan version with nested objectives and interventions.
 */
export async function createPlanTx(tx: Tx, opts: {
  clinicId: string;
  diagnosisId: string;
  version: number;
  status: string;
  revisedFromId?: string | null;
  createdById?: string | null;
  schedule: ScheduleInput;
  precautions: PrecautionsInput;
  objectives: ObjectiveInput[];
  interventions: InterventionInput[];
}) {
  const s = opts.schedule;
  const p = opts.precautions;
  const plan = await tx.treatmentPlan.create({
    data: {
      clinicId: opts.clinicId,
      diagnosisId: opts.diagnosisId,
      version: opts.version,
      status: opts.status,
      revisedFromId: opts.revisedFromId ?? null,
      createdById: opts.createdById ?? null,
      sessionsPerWeek: s.sessionsPerWeek ?? null,
      scheduleUnit: s.scheduleUnit ?? "WEEK",
      expectedTotalSessions: s.expectedTotalSessions ?? null,
      sessionDurationMin: s.sessionDurationMin ?? null,
      startDate: s.startDate ?? null,
      endDate: s.endDate ?? null,
      reviewThresholdSessions: s.reviewThresholdSessions ?? 15,
      contraindications: p.contraindications ?? null,
      restrictions: p.restrictions ?? null,
      activitiesToAvoid: p.activitiesToAvoid ?? null,
      specialPrecautions: p.specialPrecautions ?? null,
      patientRecommendations: p.patientRecommendations ?? null,
      referralInstructions: p.referralInstructions ?? null,
      activatedAt: opts.status === "ACTIVE" ? new Date() : null,
    },
  });

  await createPlanChildrenTx(tx, plan.id, opts);

  return plan;
}

/**
 * Activation (Business Rule: ONE governing plan version per diagnosis):
 * - plan → ACTIVE (+activatedAt)
 * - every other ACTIVE/UNDER_REVIEW plan of the diagnosis → REVISED
 * - diagnosis → ACTIVE_TREATMENT (review threshold synced with the plan)
 */
export async function activatePlanTx(tx: Tx, opts: { planId: string; clinicId: string }) {
  const plan = await tx.treatmentPlan.findFirst({
    where: { id: opts.planId, clinicId: opts.clinicId },
    include: { diagnosis: { include: { patient: { select: { firstName: true, lastName: true } } } } },
  });
  if (!plan) throw new ApiError(404, "Treatment plan not found");
  if (!["DRAFT", "UNDER_REVIEW"].includes(plan.status)) {
    throw new ApiError(409, `Only draft or under-review plans can be activated (current: ${plan.status})`);
  }

  await tx.treatmentPlan.updateMany({
    where: { diagnosisId: plan.diagnosisId, id: { not: plan.id }, status: { in: PLAN_GOVERNING_STATUSES } },
    data: { status: "REVISED" },
  });

  const updated = await tx.treatmentPlan.update({
    where: { id: plan.id },
    data: { status: "ACTIVE", activatedAt: new Date() },
  });

  const diagnosis = await tx.diagnosis.update({
    where: { id: plan.diagnosisId },
    data: { status: "ACTIVE_TREATMENT", reviewThreshold: plan.reviewThresholdSessions },
  });

  return { plan: updated, diagnosis, patient: plan.diagnosis.patient };
}

// ---- detail shaping ----

const patientSelect = { id: true, patientCode: true, firstName: true, lastName: true, currentStatus: true } as const;
const therapistSelect = { id: true, staffCode: true, firstName: true, lastName: true, jobTitle: true } as const;
const diagnosisSelect = {
  id: true, title: true, conditions: true, status: true, category: true, bodyPart: true, affectedSide: true, severity: true, diagnosisDate: true,
  totalCompletedSessions: true, sessionsSinceReview: true, reviewThreshold: true, reviewDue: true,
  patient: { select: patientSelect },
  therapist: { select: therapistSelect },
} as const;

const planDetailInclude = {
  objectives: { orderBy: { id: "asc" as const } },
  interventions: { orderBy: { id: "asc" as const } },
  diagnosis: { select: diagnosisSelect },
} satisfies Prisma.TreatmentPlanInclude;

/** Full plan detail incl. sibling version history of the same diagnosis. */
export async function fetchPlanDetail(id: string, clinicId: string) {
  const plan = await db.treatmentPlan.findFirst({
    where: { id, clinicId },
    include: planDetailInclude,
  });
  if (!plan) throw new ApiError(404, "Treatment plan not found");
  const versions = await db.treatmentPlan.findMany({
    where: { diagnosisId: plan.diagnosisId },
    orderBy: { version: "asc" },
    select: { id: true, version: true, status: true, createdAt: true, activatedAt: true, revisedFromId: true },
  });
  return { ...plan, versions };
}

/** Summary shape used by the list endpoint. */
export function toPlanSummary(plan: {
  id: string; version: number; status: string; sessionsPerWeek: number | null; scheduleUnit: string;
  expectedTotalSessions: number | null; sessionDurationMin: number | null;
  startDate: Date | null; endDate: Date | null; reviewThresholdSessions: number;
  activatedAt: Date | null; revisedFromId: string | null; updatedAt: Date; createdAt: Date;
  diagnosis: {
    id: string; title: string; status: string; totalCompletedSessions: number;
    sessionsSinceReview: number; reviewThreshold: number; reviewDue: boolean;
    patient: { id: string; patientCode: string; firstName: string; lastName: string };
    therapist: { id: string; staffCode: string; firstName: string; lastName: string } | null;
  };
  objectives: { status: string }[];
  interventions: unknown[];
}) {
  return {
    id: plan.id,
    version: plan.version,
    status: plan.status,
    sessionsPerWeek: plan.sessionsPerWeek,
    scheduleUnit: plan.scheduleUnit,
    expectedTotalSessions: plan.expectedTotalSessions,
    sessionDurationMin: plan.sessionDurationMin,
    startDate: plan.startDate,
    endDate: plan.endDate,
    reviewThresholdSessions: plan.reviewThresholdSessions,
    activatedAt: plan.activatedAt,
    revisedFromId: plan.revisedFromId,
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
    diagnosis: {
      id: plan.diagnosis.id,
      title: plan.diagnosis.title,
      status: plan.diagnosis.status,
      totalCompletedSessions: plan.diagnosis.totalCompletedSessions,
      sessionsSinceReview: plan.diagnosis.sessionsSinceReview,
      reviewThreshold: plan.diagnosis.reviewThreshold,
      reviewDue: plan.diagnosis.reviewDue,
      patient: plan.diagnosis.patient,
      therapist: plan.diagnosis.therapist,
    },
    objectivesTotal: plan.objectives.length,
    objectivesAchieved: plan.objectives.filter((o) => o.status === "ACHIEVED").length,
    interventionsCount: plan.interventions.length,
  };
}
