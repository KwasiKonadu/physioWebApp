// ============ /api/assessments/[id]: detail + draft updates + completion + correction flow ============
import { billFirstSessionAfterAssessment } from "@/server/services/pricing";
import { Prisma } from "@prisma/client";
import {
  db, route, json, parseBody, getQuery, ApiError, audit, notify,
  requirePermission, transferPatientTherapist,
} from "@/server/api-exports";
import { PERMS } from "@/lib/constants";
import {
  str, assessmentPatchSchema, assessmentFields, romRows, strengthRows, functionalRows,
  completeAssessmentTx, syncAssessmentDiagnosesTx, resolveTherapistId,
  assessmentDetail, patientSelect, resolveBodyPart, type AssessmentInput,
} from "../_shared";

// GET /api/assessments/:id — full detail with nested rows
export const GET = route(async (req, ctx) => {
  const auth = requirePermission(req, PERMS.clinicalView);
  const { id } = await ctx.params;
  return json(await assessmentDetail(id, auth.clinicId));
});

// PATCH /api/assessments/:id
// - DRAFT: update fields / replace nested rows / complete
// - COMPLETED: immutable, except action="correct" with { reason } -> new DRAFT copy + audit trail
export const PATCH = route(async (req, ctx) => {
  const { id } = await ctx.params;
  const auth = requirePermission(req, PERMS.clinicalManage);
  const b = await parseBody(req, assessmentPatchSchema);

  const existing = await db.assessment.findFirst({
    where: { id, clinicId: auth.clinicId },
    include: { patient: patientSelect },
  });
  if (!existing) throw new ApiError(404, "Assessment not found");

  // ---- Correction flow (completed assessments are immutable) ----
  if (existing.status === "COMPLETED") {
    if (b.action !== "correct") {
      throw new ApiError(409, "Completed assessments are immutable. Use action \"correct\" with a reason to start a correction draft.");
    }
    const reason = str(b.reason);
    if (!reason) throw new ApiError(400, "A reason is required to correct a completed assessment");

    const newId = await db.$transaction(async (tx) => {
      const old = await tx.assessment.findUnique({
        where: { id },
        include: { romMeasurements: true, strengthMeasurements: true, functionalItems: true },
      });
      if (!old || old.status !== "COMPLETED") throw new ApiError(409, "Assessment is no longer completed");
      const created = await tx.assessment.create({
        data: {
          clinicId: old.clinicId,
          patientId: old.patientId,
          correctedFromId: old.id,
          therapistId: old.therapistId,
          assessmentDate: new Date(),
          status: "DRAFT",
          ...assessmentFields(old as unknown as Partial<AssessmentInput>, false),
          romMeasurements: { create: old.romMeasurements.map((r) => ({
            bodyPart: r.bodyPart, movement: r.movement, side: r.side,
            activeRom: r.activeRom, passiveRom: r.passiveRom, normalValue: r.normalValue, notes: r.notes,
          })) },
          strengthMeasurements: { create: old.strengthMeasurements.map((s) => ({
            bodyPart: s.bodyPart, muscleGroup: s.muscleGroup, side: s.side, grade: s.grade, notes: s.notes,
          })) },
          functionalItems: { create: old.functionalItems.map((f) => ({
            activity: f.activity, difficulty: f.difficulty, notes: f.notes,
          })) },
        } as Prisma.AssessmentUncheckedCreateInput,
      });
      return created.id;
    });

    await audit({
      clinicId: auth.clinicId, userId: auth.userId, userName: auth.name,
      action: "ASSESSMENT_CORRECTION", entityType: "Assessment", entityId: id,
      reason,
      newValues: { correctionDraftId: newId, originalAssessmentId: id, originalStatus: "COMPLETED" },
    });
    return json(await assessmentDetail(newId, auth.clinicId), 201);
  }

  // ---- Draft update / completion ----
  if (b.action === "correct") throw new ApiError(400, "action \"correct\" applies to completed assessments only");
  if (b.patientId && b.patientId !== existing.patientId) {
    throw new ApiError(400, "An assessment cannot be moved to a different patient");
  }
  const completing = b.status === "COMPLETED";
  const therapistId = b.therapistId
    ? await resolveTherapistId(auth.clinicId, b.therapistId, auth.userId)
    : existing.therapistId;

  const bodyPart = b.bodyPart !== undefined ? await resolveBodyPart(auth.clinicId, b.bodyPart) : undefined;

  const completion = await db.$transaction(async (tx) => {
    const data = {
      ...assessmentFields(b, true),
      ...(bodyPart !== undefined ? { bodyPart } : {}),
      therapistId,
      ...(b.awaitingMedical !== undefined ? { awaitingMedical: b.awaitingMedical && !b.diagnoses?.length } : {}),
    } as Prisma.AssessmentUncheckedUpdateInput;
    if (completing) {
      data.status = "COMPLETED";
      data.completedAt = new Date();
    }
    if (b.rom) {
      await tx.romMeasurement.deleteMany({ where: { assessmentId: id } });
      const rows = romRows(b.rom);
      if (rows.length) data.romMeasurements = { create: rows };
    }
    if (b.strength) {
      await tx.strengthMeasurement.deleteMany({ where: { assessmentId: id } });
      const rows = strengthRows(b.strength);
      if (rows.length) data.strengthMeasurements = { create: rows };
    }
    if (b.functional) {
      await tx.functionalAssessmentItem.deleteMany({ where: { assessmentId: id } });
      const rows = functionalRows(b.functional);
      if (rows.length) data.functionalItems = { create: rows };
    }
    const updated = await tx.assessment.update({ where: { id }, data });
    await syncAssessmentDiagnosesTx(tx, updated, b.diagnoses);
    if (completing) return completeAssessmentTx(tx, id);
    return null;
  });

  await audit({
    clinicId: auth.clinicId, userId: auth.userId, userName: auth.name,
    action: completing ? "ASSESSMENT_COMPLETED" : "DRAFT_SAVED",
    entityType: "Assessment", entityId: id,
    previousValues: { status: existing.status },
    newValues: { status: completing ? "COMPLETED" : "DRAFT", patientId: existing.patientId, therapistId, ...(completion ? { diagnoses: completion.diagnosisTitles } : {}) },
  });

  if (completing && completion) {
    await billFirstSessionAfterAssessment({ clinicId: auth.clinicId, patientId: existing.patientId, userId: auth.userId });
    await notify({
      clinicId: auth.clinicId,
      audienceRole: "PHYSIOTHERAPIST",
      type: "ASSESSMENT_COMPLETED",
      title: "Assessment completed",
      message: `${auth.name} completed the assessment for ${completion.patientName} — ${completion.diagnosisTitles.map((t) => `"${t}"`).join(", ")}. Awaiting a treatment plan.`,
      entityType: "Assessment",
      entityId: id,
    });
  }
  await transferPatientTherapist(existing.patientId, therapistId, auth);

  return json(await assessmentDetail(id, auth.clinicId));
});
