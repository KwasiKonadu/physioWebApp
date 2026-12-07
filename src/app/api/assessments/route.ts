// ============ /api/assessments: list + create clinical assessments ============
import { ensureAssessmentInvoice, paymentFor, billFirstSessionAfterAssessment } from "@/server/services/pricing";
import { Prisma } from "@prisma/client";
import {
  db, route, json, parseBody, getQuery, getQueryInt, ApiError, audit, notify,
  requirePermission, syncPatientStatus, transferPatientTherapist, tokenizedSearchAnd,
} from "@/server/api-exports";
import { PERMS } from "@/lib/constants";
import {
  assessmentInputSchema, assessmentFields, romRows, strengthRows, functionalRows,
  completeAssessmentTx, syncAssessmentDiagnosesTx, resolveTherapistId,
  assessmentDetail, staffNames, patientSelect, resolveBodyPart, shapeDiagnoses,
} from "./_shared";

// GET /api/assessments?patientId&status&search&page&pageSize
export const GET = route(async (req) => {
  const auth = requirePermission(req, PERMS.clinicalView);
  const patientId = getQuery(req, "patientId");
  const status = getQuery(req, "status");
  const search = getQuery(req, "search");
  const page = getQueryInt(req, "page", 1);
  const pageSize = Math.min(getQueryInt(req, "pageSize", 20), 100);

  const where: Prisma.AssessmentWhereInput = {
    clinicId: auth.clinicId,
    ...(patientId ? { patientId } : {}),
    ...(status ? { status } : {}),
    ...(search ? {
      AND: tokenizedSearchAnd(search, (t) => [
        { diagnoses: { some: { title: { contains: t, mode: "insensitive" } } } },
        { patient: { OR: [
          { firstName: { contains: t, mode: "insensitive" } },
          { middleName: { contains: t, mode: "insensitive" } },
          { lastName: { contains: t, mode: "insensitive" } },
          { patientCode: { contains: t, mode: "insensitive" } },
        ] } },
        { primaryComplaint: { contains: t, mode: "insensitive" } },
      ]),
    } : {}),
  };

  const wantStats = getQuery(req, "stats") === "true";
  const [rows, total, statusGroups] = await Promise.all([
    db.assessment.findMany({
      relationLoadStrategy: "join",
      where,
      orderBy: { assessmentDate: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        patient: patientSelect,
        diagnoses: { select: { id: true, title: true, status: true }, orderBy: { createdAt: "asc" } },
        // (draftDiagnoses is a scalar, so it is already part of the row)
        _count: { select: { romMeasurements: true, strengthMeasurements: true, functionalItems: true } },
      },
    }),
    db.assessment.count({ where }),
    // clinic-wide counts by status, only when asked for (KPI cards) — replaces N count-only list calls
    wantStats
      ? db.assessment.groupBy({ by: ["status"], where: { clinicId: auth.clinicId }, _count: { _all: true } })
      : Promise.resolve(null),
  ]);

  const names = await staffNames(auth.clinicId, rows.map((r) => r.therapistId));
  const pay = await paymentFor(auth.clinicId, { assessments: rows.map((r) => r.id) });
  const items = rows.map(({ draftDiagnoses: _d, ...r }) => ({ ...r, diagnoses: shapeDiagnoses({ ...r, draftDiagnoses: _d }), therapistName: names.get(r.therapistId) || null, payment: pay.get(r.id) ?? null }));
  const stats = statusGroups
    ? (() => {
        const by = Object.fromEntries(statusGroups.map((g) => [g.status, g._count._all]));
        return { total: statusGroups.reduce((s, g) => s + g._count._all, 0), drafts: by.DRAFT ?? 0, completed: by.COMPLETED ?? 0 };
      })()
    : undefined;
  return json({ items, total, page, pageSize, ...(stats ? { stats } : {}) });
});

// POST /api/assessments — create DRAFT or COMPLETED assessment with nested measurement rows and its diagnoses
export const POST = route(async (req) => {
  const auth = requirePermission(req, PERMS.clinicalManage);
  const b = await parseBody(req, assessmentInputSchema);

  const patient = await db.patient.findFirst({ where: { id: b.patientId, clinicId: auth.clinicId }, select: { id: true } });
  if (!patient) throw new ApiError(404, "Patient not found");
  const therapistId = await resolveTherapistId(auth.clinicId, b.therapistId, auth.userId);
  const status = b.status || "DRAFT";
  const bodyPart = await resolveBodyPart(auth.clinicId, b.bodyPart);

  const result = await db.$transaction(async (tx) => {
    const created = await tx.assessment.create({
      data: {
        clinicId: auth.clinicId,
        patientId: b.patientId,
        therapistId,
        assessmentDate: b.assessmentDate ? new Date(b.assessmentDate) : new Date(),
        status: "DRAFT",
        ...assessmentFields(b, false),
        bodyPart,
        awaitingMedical: !!b.awaitingMedical && !b.diagnoses?.length,
        ...(romRows(b.rom).length ? { romMeasurements: { create: romRows(b.rom) } } : {}),
        ...(strengthRows(b.strength).length ? { strengthMeasurements: { create: strengthRows(b.strength) } } : {}),
        ...(functionalRows(b.functional).length ? { functionalItems: { create: functionalRows(b.functional) } } : {}),
      } as Prisma.AssessmentUncheckedCreateInput,
    });
    await syncAssessmentDiagnosesTx(tx, created, b.diagnoses ?? []);
    const completion = status === "COMPLETED" ? await completeAssessmentTx(tx, created.id) : null;
    return { id: created.id, completion };
  });

  if (status === "COMPLETED" && result.completion) {
    const c = result.completion;
    await billFirstSessionAfterAssessment({ clinicId: auth.clinicId, patientId: b.patientId, userId: auth.userId });
    await audit({
      clinicId: auth.clinicId, userId: auth.userId, userName: auth.name,
      action: "ASSESSMENT_COMPLETED", entityType: "Assessment", entityId: result.id,
      newValues: { status: "COMPLETED", patientId: b.patientId, therapistId, diagnoses: c.diagnosisTitles },
    });
    await notify({
      clinicId: auth.clinicId,
      audienceRole: "PHYSIOTHERAPIST",
      type: "ASSESSMENT_COMPLETED",
      title: "Assessment completed",
      message: `${auth.name} completed the assessment for ${c.patientName} — ${c.diagnosisTitles.map((t) => `"${t}"`).join(", ")}. Awaiting a treatment plan.`,
      entityType: "Assessment",
      entityId: result.id,
    });
  } else {
    await audit({
      clinicId: auth.clinicId, userId: auth.userId, userName: auth.name,
      action: "DRAFT_SAVED", entityType: "Assessment", entityId: result.id,
      newValues: { status: "DRAFT", patientId: b.patientId, therapistId },
    });
  }
  await transferPatientTherapist(b.patientId, therapistId, auth);
  // billed when the assessment starts; never blocks it (the screens show what is owed)
  await ensureAssessmentInvoice({ clinicId: auth.clinicId, patientId: b.patientId, assessmentId: result.id, userId: auth.userId });

  const detail = await assessmentDetail(result.id, auth.clinicId);
  return json(detail, 201);
});
