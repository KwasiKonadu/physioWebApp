// ============ /api/discharges — list discharge records; initiate a discharge ============
import { z } from "zod";
import {
  db, route, json, parseBody, getQuery, getQueryInt, ApiError, audit,
  requirePermission,
} from "@/server/api-exports";
import { PERMS, DISCHARGE_REASONS, DISCHARGE_STATUSES } from "@/lib/constants";
import { buildClinicalBaseline } from "@/app/api/reviews/_lib/baseline";

// GET: params: patientId?, diagnosisId?, status?, page, pageSize
export const GET = route(async (req) => {
  const auth = requirePermission(req, PERMS.clinicalView);
  const page = getQueryInt(req, "page", 1);
  const pageSize = Math.min(100, Math.max(1, getQueryInt(req, "pageSize", 10)));
  const patientId = getQuery(req, "patientId");
  const diagnosisId = getQuery(req, "diagnosisId");
  const status = getQuery(req, "status");

  const where = {
    clinicId: auth.clinicId,
    ...(patientId ? { patientId } : {}),
    ...(diagnosisId ? { diagnosisId } : {}),
    ...(status && (DISCHARGE_STATUSES as readonly string[]).includes(status) ? { status } : {}),
  };

  const [items, total, draftCount, pendingCount, completedCount] = await Promise.all([
    db.discharge.findMany({
      where,
      orderBy: { dischargeDate: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        patient: { select: { id: true, patientCode: true, firstName: true, lastName: true } },
        diagnosis: { select: { id: true, title: true, status: true } },
      },
    }),
    db.discharge.count({ where }),
    db.discharge.count({ where: { clinicId: auth.clinicId, status: "DRAFT" } }),
    db.discharge.count({ where: { clinicId: auth.clinicId, status: "PENDING_SIGNOFF" } }),
    db.discharge.count({ where: { clinicId: auth.clinicId, status: "COMPLETED" } }),
  ]);

  return json({
    items, total, page, pageSize,
    stats: { draft: draftCount, pending: pendingCount, completed: completedCount },
  });
});

// POST: initiate a discharge record (therapist-led; outstanding payments never block)
const initiateSchema = z.object({
  diagnosisId: z.string().min(1, "diagnosisId is required"),
  reason: z.enum(DISCHARGE_REASONS, { message: "A discharge reason is required" }),
  dischargeDate: z.string().optional(),
  finalAssessment: z.string().max(5000).optional(),
});

export const POST = route(async (req) => {
  const auth = requirePermission(req, PERMS.clinicalManage);
  const body = await parseBody(req, initiateSchema);

  const diagnosis = await db.diagnosis.findFirst({
    where: { id: body.diagnosisId, clinicId: auth.clinicId },
  });
  if (!diagnosis) throw new ApiError(404, "Diagnosis not found");
  if (["DISCHARGED", "DISCONTINUED"].includes(diagnosis.status)) {
    throw new ApiError(409, "This diagnosis is already closed — a discharge record cannot be started");
  }

  const therapistId =
    diagnosis.therapistId ||
    (await db.staffProfile.findFirst({ where: { clinicId: auth.clinicId, userId: auth.userId }, select: { id: true } }))?.id;
  if (!therapistId) throw new ApiError(400, "Diagnosis has no assigned therapist — assign a therapist before discharge");

  const baseline = await buildClinicalBaseline(diagnosis.id, auth.clinicId);
  const discharge = await db.discharge.create({
    data: {
      clinicId: auth.clinicId,
      diagnosisId: diagnosis.id,
      patientId: diagnosis.patientId,
      therapistId,
      dischargeDate: body.dischargeDate ? new Date(body.dischargeDate) : new Date(),
      status: "DRAFT",
      reason: body.reason,
      finalAssessment: body.finalAssessment ?? null,
      baselineComparison: JSON.stringify(baseline.comparison),
    },
  });

  await audit({
    clinicId: auth.clinicId,
    userId: auth.userId,
    userName: auth.name,
    action: "DISCHARGE_INITIATED",
    entityType: "Discharge",
    entityId: discharge.id,
    newValues: { diagnosisId: diagnosis.id, reason: body.reason },
  });

  return json({ discharge, baseline }, 201);
});
