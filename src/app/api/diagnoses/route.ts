// ============ /api/diagnoses: list + create clinical diagnoses ============
import { hasRunningPlan } from "@/server/services/session-course";
import { z } from "zod";
import {
  db, route, json, parseBody, getQuery, getQueryInt, ApiError, audit,
  requireAuth, requirePermission, tokenizedSearchAnd, syncPatientStatus, getSetting,
} from "@/server/api-exports";
import { PERMS, DIAGNOSIS_CATEGORIES, SEVERITIES, SIDES } from "@/lib/constants";
import { str, resolveTherapistId, staffNames, patientSelect } from "../assessments/_shared";

const dxCreateSchema = z.object({
  assessmentId: z.string().min(1, "assessmentId is required"),
  title: z.string().min(2, "Diagnosis title is required"),
  category: z.string().min(1, "Category is required"),
  bodyPart: z.string().nullish(),
  affectedSide: z.string().nullish(),
  severity: z.string().nullish(),
  explanation: z.string().nullish(),
  provisional: z.boolean().optional(),
  diagnosisDate: z.string().nullish(),
  therapistId: z.string().optional(),
});

// GET /api/diagnoses?assessmentId&patientId&status&category&search&page&pageSize
export const GET = route(async (req) => {
  const auth = requireAuth(req);
  const assessmentId = getQuery(req, "assessmentId");
  const patientId = getQuery(req, "patientId");
  const status = getQuery(req, "status");
  const category = getQuery(req, "category");
  const search = getQuery(req, "search");
  const page = getQueryInt(req, "page", 1);
  const pageSize = Math.min(getQueryInt(req, "pageSize", 20), 100);

  const where = {
    clinicId: auth.clinicId,
    ...(assessmentId ? { assessmentId } : {}),
    ...(patientId ? { patientId } : {}),
    ...(status ? { status } : {}),
    // AND keeps this from overriding the status filter above
    ...(getQuery(req, "hasActivePlan") === "true" ? { AND: [hasRunningPlan] } : {}),
    ...(category ? { category } : {}),
    ...(search ? {
      AND: tokenizedSearchAnd(search, (t) => [
        { title: { contains: t, mode: "insensitive" } },
        { patient: { OR: [
          { firstName: { contains: t, mode: "insensitive" } },
          { middleName: { contains: t, mode: "insensitive" } },
          { lastName: { contains: t, mode: "insensitive" } },
          { patientCode: { contains: t, mode: "insensitive" } },
        ] } },
      ]),
    } : {}),
  };

  const [rows, total] = await Promise.all([
    db.diagnosis.findMany({
      where,
      orderBy: [{ diagnosisDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { patient: patientSelect, assessment: { select: { id: true, status: true, assessmentDate: true, painCurrent: true, painWorst: true } } },
    }),
    db.diagnosis.count({ where }),
  ]);

  const names = await staffNames(auth.clinicId, rows.map((r) => r.therapistId));
  const items = rows.map((r) => ({ ...r, therapistName: names.get(r.therapistId) || null }));
  return json({ items, total, page, pageSize });
});

// POST /api/diagnoses — add a diagnosis to an existing assessment (diagnoses are normally created inside the assessment form)
export const POST = route(async (req) => {
  const auth = requirePermission(req, PERMS.clinicalManage);
  const b = await parseBody(req, dxCreateSchema);

  if (!(DIAGNOSIS_CATEGORIES as readonly string[]).includes(b.category)) {
    throw new ApiError(400, `Invalid category — expected one of: ${DIAGNOSIS_CATEGORIES.join(", ")}`);
  }
  if (b.severity && !(SEVERITIES as readonly string[]).includes(b.severity)) {
    throw new ApiError(400, `Invalid severity — expected one of: ${SEVERITIES.join(", ")}`);
  }
  if (b.affectedSide && !(SIDES as readonly string[]).includes(b.affectedSide)) {
    throw new ApiError(400, `Invalid affected side — expected one of: ${SIDES.join(", ")}`);
  }

  const assessment = await db.assessment.findFirst({
    where: { id: b.assessmentId, clinicId: auth.clinicId },
    include: { patient: patientSelect },
  });
  if (!assessment) throw new ApiError(404, "Assessment not found");
  // default to the assessing therapist when the caller (e.g. an admin) has no therapist profile of their own
  const therapistId = b.therapistId ? await resolveTherapistId(auth.clinicId, b.therapistId, auth.userId) : assessment.therapistId;
  const threshold = Math.max(1, parseInt(await getSetting(auth.clinicId, "reviewThreshold", "15"), 10) || 15);

  const created = await db.diagnosis.create({
    data: {
      clinicId: auth.clinicId,
      patientId: assessment.patientId,
      assessmentId: assessment.id,
      title: b.title.trim(),
      category: b.category,
      bodyPart: str(b.bodyPart),
      affectedSide: str(b.affectedSide),
      severity: str(b.severity),
      explanation: str(b.explanation),
      provisional: b.provisional ?? false,
      diagnosisDate: b.diagnosisDate ? new Date(b.diagnosisDate) : new Date(),
      therapistId,
      reviewThreshold: threshold,
      status: "AWAITING_PLAN",
      changeHistory: "[]",
    },
  });

  await audit({
    clinicId: auth.clinicId, userId: auth.userId, userName: auth.name,
    action: "DIAGNOSIS_ADDED", entityType: "Diagnosis", entityId: created.id,
    newValues: { title: created.title, category: created.category, assessmentId: created.assessmentId, provisional: created.provisional },
  });
  await syncPatientStatus(assessment.patientId);

  const names = await staffNames(auth.clinicId, [created.therapistId]);
  return json({ ...created, patient: assessment.patient, therapistName: names.get(created.therapistId) || null }, 201);
});
