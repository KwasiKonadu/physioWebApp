// ============ /api/reviews — list progress reviews + due diagnoses; initiate a review ============
import { z } from "zod";
import {
  db, route, json, parseBody, getQuery, getQueryInt, ApiError, audit,
  requirePermission,
} from "@/server/api-exports";
import { PERMS, REVIEW_STATUSES } from "@/lib/constants";
import { buildClinicalBaseline } from "./_lib/baseline";

// GET: params: diagnosisId?, patientId?, status?, page, pageSize
export const GET = route(async (req) => {
  const auth = requirePermission(req, PERMS.clinicalView);
  const page = getQueryInt(req, "page", 1);
  const pageSize = Math.min(100, Math.max(1, getQueryInt(req, "pageSize", 10)));
  const diagnosisId = getQuery(req, "diagnosisId");
  const patientId = getQuery(req, "patientId");
  const status = getQuery(req, "status");

  const where = {
    clinicId: auth.clinicId,
    ...(diagnosisId ? { diagnosisId } : {}),
    ...(status && (REVIEW_STATUSES as readonly string[]).includes(status) ? { status } : {}),
    ...(patientId ? { diagnosis: { patientId } } : {}),
  };

  const [items, total, draftCount, completedCount] = await Promise.all([
    db.progressReview.findMany({
      where,
      orderBy: { reviewDate: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        diagnosis: {
          select: {
            id: true, title: true, status: true,
            patient: { select: { patientCode: true, firstName: true, lastName: true } },
            therapist: { select: { firstName: true, lastName: true } },
          },
        },
        plan: { select: { version: true, status: true } },
      },
    }),
    db.progressReview.count({ where }),
    db.progressReview.count({ where: { clinicId: auth.clinicId, status: "DRAFT" } }),
    db.progressReview.count({
      where: { clinicId: auth.clinicId, status: "COMPLETED", completedAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } },
    }),
  ]);

  // Due diagnoses: reviewDue flag OR active-treatment threshold reached
  const candidates = await db.diagnosis.findMany({
    where: {
      clinicId: auth.clinicId,
      status: { in: ["ACTIVE_TREATMENT", "UNDER_REVIEW", "ON_HOLD", "AWAITING_PLAN"] },
      OR: [{ reviewDue: true }, { status: "ACTIVE_TREATMENT" }],
    },
    orderBy: { diagnosisDate: "asc" },
    include: {
      patient: { select: { id: true, patientCode: true, firstName: true, lastName: true } },
      therapist: { select: { firstName: true, lastName: true } },
    },
  });
  const due = candidates.filter(
    (e) => e.reviewDue || (e.status === "ACTIVE_TREATMENT" && e.sessionsSinceReview >= e.reviewThreshold)
  );
  const diagnosisIds = due.map((e) => e.id);
  const recentReviews = diagnosisIds.length
    ? await db.progressReview.findMany({
        where: { diagnosisId: { in: diagnosisIds } },
        orderBy: { reviewDate: "desc" },
        select: { id: true, diagnosisId: true, reviewDate: true, status: true },
      })
    : [];
  const lastByDiagnosis = new Map<string, { id: string; reviewDate: Date; status: string }>();
  const draftByDiagnosis = new Map<string, string>();
  for (const r of recentReviews) {
    if (!lastByDiagnosis.has(r.diagnosisId)) lastByDiagnosis.set(r.diagnosisId, { id: r.id, reviewDate: r.reviewDate, status: r.status });
    if (r.status === "DRAFT" && !draftByDiagnosis.has(r.diagnosisId)) draftByDiagnosis.set(r.diagnosisId, r.id);
  }

  const dueDiagnoses = due.map((e) => ({
    id: e.id,
    title: e.title,
    status: e.status,
    patient: e.patient,
    therapist: e.therapist,
    totalCompletedSessions: e.totalCompletedSessions,
    sessionsSinceReview: e.sessionsSinceReview,
    reviewThreshold: e.reviewThreshold,
    reviewDue: e.reviewDue,
    lastReviewDate: lastByDiagnosis.get(e.id)?.reviewDate ?? null,
    draftReviewId: draftByDiagnosis.get(e.id) ?? null,
  }));

  return json({
    items, total, page, pageSize,
    dueDiagnoses,
    stats: { due: dueDiagnoses.length, draft: draftCount, completed: completedCount },
  });
});

// POST: initiate a review (threshold-triggered or early)
const initiateSchema = z.object({
  diagnosisId: z.string().min(1, "diagnosisId is required"),
  triggerSessions: z.number().int().min(0).optional(),
  reviewDate: z.string().optional(),
  early: z.boolean().optional(),
  reason: z.string().max(500).optional(),
});

export const POST = route(async (req) => {
  const auth = requirePermission(req, PERMS.clinicalManage);
  const body = await parseBody(req, initiateSchema);

  const diagnosis = await db.diagnosis.findFirst({
    where: { id: body.diagnosisId, clinicId: auth.clinicId },
    include: { plans: { orderBy: { version: "desc" }, take: 1, select: { id: true } } },
  });
  if (!diagnosis) throw new ApiError(404, "Diagnosis not found");
  if (["DISCHARGED", "DISCONTINUED"].includes(diagnosis.status)) {
    throw new ApiError(409, "Cannot start a review on a closed diagnosis");
  }

  const baseline = await buildClinicalBaseline(diagnosis.id, auth.clinicId);
  const review = await db.progressReview.create({
    data: {
      clinicId: auth.clinicId,
      diagnosisId: diagnosis.id,
      planId: diagnosis.plans[0]?.id ?? null,
      triggerSessions: body.triggerSessions ?? diagnosis.sessionsSinceReview,
      reviewDate: body.reviewDate ? new Date(body.reviewDate) : new Date(),
      status: "DRAFT",
      comparison: JSON.stringify(baseline.comparison),
    },
  });

  await audit({
    clinicId: auth.clinicId,
    userId: auth.userId,
    userName: auth.name,
    action: "REVIEW_INITIATED",
    entityType: "ProgressReview",
    entityId: review.id,
    newValues: { diagnosisId: diagnosis.id, triggerSessions: review.triggerSessions, early: body.early || false, reason: body.reason || null },
  });

  return json({ review, baseline }, 201);
});
