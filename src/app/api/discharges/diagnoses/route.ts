// ============ /api/discharges/diagnoses — diagnosis picker for initiating discharges ============
import { db, route, json, getQuery, tokenizedSearchAnd, requirePermission } from "@/server/api-exports";
import { PERMS } from "@/lib/constants";
import { Prisma } from "@prisma/client";

// Open statuses only — closed (DISCHARGED / DISCONTINUED) diagnoses cannot be discharged
const OPEN_STATUSES = ["AWAITING_PLAN", "ACTIVE_TREATMENT", "ON_HOLD", "UNDER_REVIEW"];

export const GET = route(async (req) => {
  const auth = requirePermission(req, PERMS.clinicalView);
  const q = getQuery(req, "q");
  const patientId = getQuery(req, "patientId");
  const diagnosisId = getQuery(req, "diagnosisId");

  const where: Prisma.DiagnosisWhereInput = {
    clinicId: auth.clinicId,
    status: { in: OPEN_STATUSES },
    ...(patientId ? { patientId } : {}),
    ...(diagnosisId ? { id: diagnosisId } : {}),
    ...(q
      ? {
          AND: tokenizedSearchAnd(q, (t) => [
            { title: { contains: t, mode: "insensitive" } },
            { patient: { OR: [
              { firstName: { contains: t, mode: "insensitive" } },
              { middleName: { contains: t, mode: "insensitive" } },
              { lastName: { contains: t, mode: "insensitive" } },
              { patientCode: { contains: t, mode: "insensitive" } },
            ] } },
          ]),
        }
      : {}),
  };

  const items = await db.diagnosis.findMany({
    where,
    orderBy: { diagnosisDate: "desc" },
    take: 20,
    include: {
      patient: { select: { id: true, patientCode: true, firstName: true, lastName: true } },
      therapist: { select: { firstName: true, lastName: true } },
    },
  });

  return json({
    items: items.map((e) => ({
      id: e.id,
      title: e.title,
      status: e.status,
      diagnosisDate: e.diagnosisDate,
      totalCompletedSessions: e.totalCompletedSessions,
      sessionsSinceReview: e.sessionsSinceReview,
      reviewThreshold: e.reviewThreshold,
      reviewDue: e.reviewDue,
      patient: e.patient,
      therapist: e.therapist,
    })),
  });
});
