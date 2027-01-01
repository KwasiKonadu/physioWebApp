// ============ /api/plans/[id]/revise — branch a new draft version from a governing plan ============
import { z } from "zod";
import { SCHEDULE_UNITS, scheduleUnit } from "@/lib/schedule";
import { db, route, json, parseBody, ApiError, audit, requirePermission } from "@/server/api-exports";
import { PERMS } from "@/lib/constants";
import { createPlanTx, findPlan, maxPlanVersion, type InterventionInput, type ObjectiveInput } from "../../plan-service";

const optInt = z.union([z.number(), z.string(), z.null()]).optional()
  .transform((v) => (v === null || v === undefined || v === "" ? null : Number(v)))
  .refine((v) => v === null || (Number.isFinite(v) && Number.isInteger(v) && v > 0), "Must be a positive whole number");
const optDate = z.union([z.string(), z.null()]).optional()
  .transform((v) => (v ? new Date(v) : null))
  .refine((v) => v === null || !Number.isNaN(v.getTime()), "Invalid date");
const optStr = z.union([z.string(), z.null()]).optional()
  .transform((v) => (v === undefined || v === null || v.trim() === "" ? null : v.trim()));

const objectiveSchema = z.object({
  description: z.string().min(1, "Treatment plan is required"),
  baseline: optStr, target: optStr, unit: optStr, timeline: optStr, condition: optStr,
  priority: z.union([z.literal("HIGH"), z.literal("MEDIUM"), z.literal("LOW"), z.null()]).optional(),
  expectedDate: optDate, status: z.string().optional(), notes: optStr,
});
const interventionSchema = z.object({
  name: z.string().min(1, "Intervention name is required"),
  description: optStr, frequency: optStr, duration: optStr, instructions: optStr, notes: optStr,
  targetArea: optStr, intensity: optStr, condition: optStr,
});

const scheduleObjectSchema = z.object({
  sessionsPerWeek: optInt, scheduleUnit: z.enum(SCHEDULE_UNITS).optional(), expectedTotalSessions: optInt, sessionDurationMin: optInt,
  startDate: optDate, endDate: optDate, reviewThresholdSessions: optInt,
});
const scheduleSchema = scheduleObjectSchema.optional();

const precautionsObjectSchema = z.object({
  contraindications: optStr, restrictions: optStr, activitiesToAvoid: optStr,
  specialPrecautions: optStr, patientRecommendations: optStr, referralInstructions: optStr,
});
const precautionsSchema = precautionsObjectSchema.optional();

const reviseSchema = z.object({
  objectives: z.array(objectiveSchema).max(30).optional(),
  interventions: z.array(interventionSchema).max(30).optional(),
  schedule: scheduleSchema,
  precautions: precautionsSchema,
  changeReason: z.string().trim().min(1, "A change reason is required when revising a plan"),
});

// ---- POST /api/plans/[id]/revise — new DRAFT version (max+1) copied from source; source untouched ----
export const POST = route(async (req, ctx) => {
  const auth = requirePermission(req, PERMS.clinicalManage);
  const { id } = await ctx.params;
  const body = await parseBody(req, reviseSchema);

  const source = await findPlan(id, auth.clinicId);
  if (!["ACTIVE", "UNDER_REVIEW"].includes(source.status)) {
    throw new ApiError(409, `Only active or under-review plans can be revised (current: ${source.status})`);
  }

  const src = await db.treatmentPlan.findUnique({
    where: { id: source.id },
    include: {
      objectives: { orderBy: { id: "asc" as const } },
      interventions: { orderBy: { id: "asc" as const } },
    },
  });
  if (!src) throw new ApiError(404, "Treatment plan not found");

  // resolve overrides (explicit values win, otherwise carry the source forward)
  const sch = body.schedule || ({} as z.infer<typeof scheduleObjectSchema>);
  const prec = body.precautions || ({} as z.infer<typeof precautionsObjectSchema>);
  const schedule = {
    sessionsPerWeek: sch.sessionsPerWeek !== undefined ? sch.sessionsPerWeek : src.sessionsPerWeek,
    scheduleUnit: sch.scheduleUnit ?? scheduleUnit(src.scheduleUnit),
    expectedTotalSessions: sch.expectedTotalSessions !== undefined ? sch.expectedTotalSessions : src.expectedTotalSessions,
    sessionDurationMin: sch.sessionDurationMin !== undefined ? sch.sessionDurationMin : src.sessionDurationMin,
    startDate: sch.startDate !== undefined ? sch.startDate : src.startDate,
    endDate: sch.endDate !== undefined ? sch.endDate : src.endDate,
    reviewThresholdSessions: sch.reviewThresholdSessions !== undefined ? sch.reviewThresholdSessions : src.reviewThresholdSessions,
  };
  const precautions = {
    contraindications: prec.contraindications !== undefined ? prec.contraindications : src.contraindications,
    restrictions: prec.restrictions !== undefined ? prec.restrictions : src.restrictions,
    activitiesToAvoid: prec.activitiesToAvoid !== undefined ? prec.activitiesToAvoid : src.activitiesToAvoid,
    specialPrecautions: prec.specialPrecautions !== undefined ? prec.specialPrecautions : src.specialPrecautions,
    patientRecommendations: prec.patientRecommendations !== undefined ? prec.patientRecommendations : src.patientRecommendations,
    referralInstructions: prec.referralInstructions !== undefined ? prec.referralInstructions : src.referralInstructions,
  };

  // objectives: provided or copied (including live status/notes)
  const objectives: ObjectiveInput[] = (body.objectives ?? src.objectives.map((o) => ({
    description: o.description, baseline: o.baseline, target: o.target, unit: o.unit, timeline: o.timeline,
    priority: o.priority as "HIGH" | "MEDIUM" | "LOW" | null,
    expectedDate: o.expectedDate, status: o.status, notes: o.notes, condition: o.condition,
  }))) as ObjectiveInput[];

  const interventions: InterventionInput[] = (body.interventions ?? src.interventions.map((iv) => ({
    name: iv.name, description: iv.description, frequency: iv.frequency,
    duration: iv.duration, instructions: iv.instructions, notes: iv.notes,
    targetArea: iv.targetArea, intensity: iv.intensity, condition: iv.condition,
  }))) as InterventionInput[];

  const newPlan = await db.$transaction(async (tx) => {
    const version = (await maxPlanVersion(tx, source.diagnosisId)) + 1;
    return createPlanTx(tx, {
      clinicId: auth.clinicId,
      diagnosisId: source.diagnosisId,
      version,
      status: "DRAFT",
      revisedFromId: source.id,
      createdById: auth.userId,
      schedule,
      precautions,
      objectives,
      interventions,
    });
  });

  await audit({
    clinicId: auth.clinicId, userId: auth.userId, userName: auth.name,
    action: "PLAN_REVISED", entityType: "TreatmentPlan", entityId: source.id,
    reason: body.changeReason,
    previousValues: { id: source.id, version: source.version, status: source.status },
    newValues: { newPlanId: newPlan.id, newVersion: newPlan.version, changeReason: body.changeReason },
  });

  const detail = await db.treatmentPlan.findUnique({
    where: { id: newPlan.id },
    include: {
      objectives: true, interventions: true,
      diagnosis: { select: { id: true, title: true, status: true, patient: true } },
    },
  });
  if (!detail) throw new ApiError(500, "Revision failed");
  return json(detail, 201);
});
