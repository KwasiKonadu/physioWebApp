// ============ /api/diagnoses/[id]/status — case lifecycle transitions (hold / resume / discontinue) ============
import { syncUpcomingSession } from "@/server/services/session-course";
import { z } from "zod";
import {
  db, route, json, parseBody, ApiError, audit, requirePermission, parseJson, syncPatientStatus,
} from "@/server/api-exports";
import { PERMS } from "@/lib/constants";

const optStr = (max = 255) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().max(max).optional());

type HoldEntry = { date: string; reason: string; notes?: string };
const NO_HOLDS: HoldEntry[] = [];
const CLOSED_STATUSES = ["DISCHARGED", "DISCONTINUED"];

const patchSchema = z.object({
  action: z.enum(["place_on_hold", "resume", "discontinue"]),
  reason: optStr(500),
  notes: optStr(2000),
});

export const PATCH = route(async (req, ctx) => {
  const auth = requirePermission(req, PERMS.clinicalManage);
  const { id } = await ctx.params;
  const body = await parseBody(req, patchSchema);

  const diagnosis = await db.diagnosis.findFirst({ where: { id, clinicId: auth.clinicId } });
  if (!diagnosis) throw new ApiError(404, "Diagnosis not found");

  const data: { status?: string; holdHistory?: string; closedDate?: Date } = {};
  let auditAction = "DIAGNOSIS_UPDATED";
  const now = new Date();

  if (body.action === "place_on_hold") {
    if (!body.reason) throw new ApiError(400, "A reason is required to place a diagnosis on hold");
    if (CLOSED_STATUSES.includes(diagnosis.status)) throw new ApiError(409, "Cannot place a closed diagnosis on hold");
    if (diagnosis.status === "ON_HOLD") throw new ApiError(409, "Diagnosis is already on hold");
    const history = parseJson<HoldEntry[]>(diagnosis.holdHistory, NO_HOLDS);
    history.push({ date: now.toISOString(), reason: body.reason, ...(body.notes ? { notes: body.notes } : {}) });
    data.status = "ON_HOLD";
    data.holdHistory = JSON.stringify(history);
    auditAction = "DIAGNOSIS_ON_HOLD";
  } else if (body.action === "resume") {
    if (diagnosis.status !== "ON_HOLD") throw new ApiError(409, "Diagnosis is not on hold");
    // recompute the clinical state from the actual plan
    const activePlan = await db.treatmentPlan.findFirst({
      where: { diagnosisId: id, status: { in: ["ACTIVE", "UNDER_REVIEW"] } },
      select: { id: true },
    });
    data.status = activePlan ? "ACTIVE_TREATMENT" : "AWAITING_PLAN";
    auditAction = "DIAGNOSIS_RESUMED";
  } else {
    if (!body.reason) throw new ApiError(400, "A reason is required to discontinue a diagnosis");
    if (CLOSED_STATUSES.includes(diagnosis.status)) throw new ApiError(409, "Diagnosis is already closed");
    data.status = "DISCONTINUED";
    data.closedDate = now;
    auditAction = "DIAGNOSIS_DISCONTINUED";
  }

  const updated = await db.diagnosis.update({
    where: { id },
    data: { ...data, ...(body.notes !== undefined && body.action !== "place_on_hold" ? { notes: body.notes } : {}) },
  });

  await audit({
    clinicId: auth.clinicId,
    userId: auth.userId,
    userName: auth.name,
    action: auditAction,
    entityType: "Diagnosis",
    entityId: id,
    previousValues: { status: diagnosis.status },
    newValues: { status: updated.status, reason: body.reason || null },
    reason: body.reason || undefined,
  });

  await syncPatientStatus(diagnosis.patientId);
  await syncUpcomingSession(id);

  return json({ ...updated, holdHistory: parseJson(updated.holdHistory, NO_HOLDS) });
});
