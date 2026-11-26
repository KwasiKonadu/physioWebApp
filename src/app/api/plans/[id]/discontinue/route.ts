// ============ /api/plans/[id]/discontinue — retire a plan (diagnosis falls back to AWAITING_PLAN if unmanaged) ============
import { syncUpcomingSession } from "@/server/services/session-course";
import { z } from "zod";
import { db, route, json, parseBody, ApiError, audit, requirePermission, syncPatientStatus } from "@/server/api-exports";
import { PERMS } from "@/lib/constants";
import { findPlan, PLAN_GOVERNING_STATUSES } from "../../plan-service";

const discontinueSchema = z.object({
  reason: z.string().trim().min(1, "A reason is required to discontinue a plan"),
});

// ---- POST /api/plans/[id]/discontinue ----
export const POST = route(async (req, ctx) => {
  const auth = requirePermission(req, PERMS.clinicalManage);
  const { id } = await ctx.params;
  const { reason } = await parseBody(req, discontinueSchema);

  const plan = await findPlan(id, auth.clinicId);
  if (!["DRAFT", "ACTIVE", "UNDER_REVIEW"].includes(plan.status)) {
    throw new ApiError(409, `A ${plan.status} plan cannot be discontinued`);
  }
  const wasGoverning = PLAN_GOVERNING_STATUSES.includes(plan.status);

  const updated = await db.$transaction(async (tx) => {
    const p = await tx.treatmentPlan.update({
      where: { id: plan.id },
      data: { status: "DISCONTINUED" },
    });

    // if the diagnosis loses its last governing plan, fall back to AWAITING_PLAN
    if (wasGoverning) {
      const remaining = await tx.treatmentPlan.count({
        where: { diagnosisId: plan.diagnosisId, id: { not: plan.id }, status: { in: PLAN_GOVERNING_STATUSES } },
      });
      if (remaining === 0) {
        const diagnosis = await tx.diagnosis.findUnique({
          where: { id: plan.diagnosisId },
          select: { status: true, patientId: true },
        });
        if (diagnosis && ["ACTIVE_TREATMENT", "UNDER_REVIEW"].includes(diagnosis.status)) {
          await tx.diagnosis.update({ where: { id: plan.diagnosisId }, data: { status: "AWAITING_PLAN" } });
        }
      }
    }
    return p;
  });

  if (wasGoverning) {
    const diagnosis = await db.diagnosis.findUnique({ where: { id: plan.diagnosisId }, select: { patientId: true } });
    if (diagnosis) await syncPatientStatus(diagnosis.patientId);
    await syncUpcomingSession(plan.diagnosisId);
  }

  await audit({
    clinicId: auth.clinicId, userId: auth.userId, userName: auth.name,
    action: "PLAN_DISCONTINUED", entityType: "TreatmentPlan", entityId: plan.id,
    reason,
    previousValues: { status: plan.status, version: plan.version },
    newValues: { status: "DISCONTINUED" },
  });

  return json(updated);
});
