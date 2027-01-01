// ============ API: Therapy session — full detail (+ package deduction ledger) & documentation save ============
import { z } from "zod";
import { bodyFindingSchema } from "@/lib/body-findings";
import { ensureSessionInvoice, withSessionPayment } from "@/server/services/pricing";
import { PERMS, labelize } from "@/lib/constants";
import {
  db, route, json, parseBody, ApiError, audit,
  requirePermission, assertTherapist,
} from "@/server/api-exports";

const detailInclude = {
  diagnosis: {
    select: {
      id: true,
      title: true,
      status: true,
      awaitingMedical: true,
      holdHistory: true,
      diagnosisDate: true,
      sessionsSinceReview: true,
      reviewThreshold: true,
      reviewDue: true,
      totalCompletedSessions: true,
      patient: { select: { id: true, patientCode: true, firstName: true, lastName: true } },
    },
  },
  patient: { select: { id: true, patientCode: true, firstName: true, lastName: true, phone: true, paymentArrangement: true, isSessionClient: true, clientNote: true, admissions: { where: { dischargedAt: null }, select: { ward: true, bed: true } } } },
  therapist: { select: { id: true, firstName: true, lastName: true } },
  interventions: true,
  vitals: { orderBy: { createdAt: "asc" as const } },
  appointment: { select: { id: true, date: true, startMin: true, endMin: true, status: true, purpose: true } },
};

const ledgerInclude = {
  patientPackage: {
    include: { package: { select: { name: true, sessions: true } } },
  },
};

async function loadLedger(sessionId: string) {
  // PackageTransaction.sessionId is a plain string idempotency key (unique per [sessionId, type])
  return db.packageTransaction.findMany({
    where: { sessionId },
    orderBy: { createdAt: "desc" },
    include: ledgerInclude,
  });
}

export const GET = route(async (req, ctx) => {
  const auth = requirePermission(req, PERMS.clinicalView);
  const { id } = await ctx.params;

  const session = await db.therapySession.findUnique({
    where: { id },
    include: detailInclude,
  });
  if (!session || session.clinicId !== auth.clinicId) {
    throw new ApiError(404, "Therapy session not found");
  }

  const [packageTransactions, plan] = await Promise.all([
    loadLedger(id),
    // the plan governing this diagnosis (latest active / under-review version)
    !session.diagnosisId ? null : db.treatmentPlan.findFirst({
      where: { diagnosisId: session.diagnosisId, status: { in: ["ACTIVE", "UNDER_REVIEW"] } },
      orderBy: { version: "desc" },
      include: { objectives: { orderBy: { id: "asc" } }, interventions: { orderBy: { id: "asc" } } },
    }),
  ]);
  const [withPay] = await withSessionPayment(auth.clinicId, [session], (s) => s.patient.paymentArrangement);
  return json({ session: withPay, packageTransactions, plan });
});

const patchSchema = z.object({
  therapistId: z.string().min(1).optional(),
  therapistSignature: z.string().max(120).nullish(),
  painLevel: z.number().int().min(0).max(10).nullish(),
  painLevelEnd: z.number().int().min(0).max(10).nullish(),
  vitals: z.array(z.object({
    phase: z.enum(["START", "END"]),
    name: z.string().trim().min(1).max(60),
    value: z.string().trim().min(1).max(40),
    unit: z.string().trim().max(20).nullish(),
  })).max(40).optional(),
  patientResponse: z.string().max(2000).nullish(),
  bodyFindings: z.array(bodyFindingSchema).max(40).optional(),
  observations: z.string().max(4000).nullish(),
  notes: z.string().max(4000).nullish(),
  durationMin: z.number().int().min(1).max(600).nullish(),
  date: z.string().min(1).nullish(),
  timeMin: z.number().int().min(0).max(1439).nullish(),
  interventions: z.array(z.object({
    name: z.string().min(1, "Intervention name is required"),
    details: z.string().max(500).optional(),
    notes: z.string().max(1000).optional(),
  })).max(30).optional(),
  status: z.enum(["PLANNED", "IN_PROGRESS"]).optional(),
});

export const PATCH = route(async (req, ctx) => {
  const auth = requirePermission(req, PERMS.clinicalManage);
  const { id } = await ctx.params;
  const body = await parseBody(req, patchSchema);

  const session = await db.therapySession.findUnique({ where: { id } });
  if (!session || session.clinicId !== auth.clinicId) {
    throw new ApiError(404, "Therapy session not found");
  }
  // Only draft-equivalent statuses are editable (Business Rule 4)
  if (session.status !== "PLANNED" && session.status !== "IN_PROGRESS") {
    throw new ApiError(409, `A ${labelize(session.status)} session can no longer be edited`);
  }

  if (body.status === "IN_PROGRESS" && session.diagnosisId && await db.diagnosis.findFirst({ where: { id: session.diagnosisId, awaitingMedical: true, status: "ON_HOLD" }, select: { id: true } })) {
    throw new ApiError(409, "Treatment is paused until the investigation results are received");
  }

  let statusChanged = false;
  if (body.status && body.status !== session.status) {
    if (!(session.status === "PLANNED" && body.status === "IN_PROGRESS")) {
      throw new ApiError(409, `Invalid status transition: ${session.status} → ${body.status}`);
    }
    statusChanged = true;
  }

  if (body.therapistId && body.therapistId !== session.therapistId) {
    await assertTherapist(body.therapistId, auth.clinicId);
  }

  // Build scalar update data — only include explicitly provided keys (null clears the field)
  const data: Record<string, unknown> = {};
  if (body.therapistId) data.therapistId = body.therapistId;
  if ("therapistSignature" in body) data.therapistSignature = body.therapistSignature?.trim() || null;
  if ("painLevel" in body) data.painLevel = body.painLevel;
  if ("painLevelEnd" in body) data.painLevelEnd = body.painLevelEnd;
  if (body.bodyFindings) data.bodyFindings = JSON.stringify(body.bodyFindings);
  if ("patientResponse" in body) data.patientResponse = body.patientResponse?.trim() || null;
  if ("observations" in body) data.observations = body.observations?.trim() || null;
  if ("notes" in body) data.notes = body.notes?.trim() || null;
  if ("durationMin" in body) data.durationMin = body.durationMin;
  if ("timeMin" in body) data.timeMin = body.timeMin;
  if (body.date) {
    const date = new Date(body.date);
    if (Number.isNaN(date.getTime())) throw new ApiError(400, "Invalid date — use YYYY-MM-DD or an ISO datetime");
    data.date = date;
  }
  if (body.status) data.status = body.status;

  const updated = await db.$transaction(async (tx) => {
    if (body.interventions) {
      // Delivered interventions are replaced wholesale
      await tx.sessionIntervention.deleteMany({ where: { sessionId: id } });
      const rows = body.interventions.filter((i) => i.name.trim().length > 0);
      if (rows.length) {
        await tx.sessionIntervention.createMany({
          data: rows.map((i) => ({ sessionId: id, name: i.name.trim(), details: i.details?.trim() || null, notes: i.notes?.trim() || null })),
        });
      }
    }
    if (body.vitals) {
      await tx.sessionVital.deleteMany({ where: { sessionId: id } });
      if (body.vitals.length) await tx.sessionVital.createMany({ data: body.vitals.map((v) => ({ sessionId: id, phase: v.phase, name: v.name, value: v.value, unit: v.unit?.trim() || null })) });
    }
    return tx.therapySession.update({
      where: { id },
      data: data as never,
      include: detailInclude,
    });
  });

  // PAY-as-you-go: billed once triage is taken (pain or starting vitals), or when the session starts
  const hasTriage = updated.painLevel !== null || updated.vitals.some((v) => v.phase === "START");
  if (hasTriage || updated.status === "IN_PROGRESS") {
    await ensureSessionInvoice({ clinicId: auth.clinicId, sessionId: id, userId: auth.userId });
  }

  // Keep audit light: log only status transitions, not routine documentation saves
  if (statusChanged) {
    await audit({
      clinicId: auth.clinicId,
      userId: auth.userId,
      userName: auth.name,
      action: "SESSION_UPDATED",
      entityType: "TherapySession",
      entityId: id,
      previousValues: { status: session.status },
      newValues: { status: body.status },
    });
  }

  const [withPay] = await withSessionPayment(auth.clinicId, [updated], (s) => s.patient.paymentArrangement);
  return json(withPay);
});
