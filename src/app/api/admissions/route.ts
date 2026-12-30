// ============ /api/admissions: a patient's in-patient stays + admit ============
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db, route, json, parseBody, getQuery, ApiError, audit, can, requireAuth, requirePermission } from "@/server/api-exports";
import { PERMS } from "@/lib/constants";
import { freeBed } from "../wards/_lib";
import { nightlyRate } from "./_lib";

// GET /api/admissions?patientId — newest first; the open stay (if any) has no dischargedAt
export const GET = route(async (req) => {
  const auth = requirePermission(req, PERMS.patientsView);
  const patientId = getQuery(req, "patientId");
  if (!patientId) throw new ApiError(400, "patientId is required");
  const items = await db.admission.findMany({ where: { clinicId: auth.clinicId, patientId }, orderBy: { admittedAt: "desc" } });
  // the reason and discharge note are clinical free text
  const clinical = can(auth, PERMS.clinicalView);
  return json({ items: clinical ? items : items.map((a) => ({ ...a, reason: null, dischargeNote: null })) });
});

const admitSchema = z.object({
  patientId: z.string().min(1),
  assessmentId: z.string().min(1).nullish(),
  admittedAt: z.coerce.date().optional(),
  bedId: z.string().min(1, "Choose a bed"),
  reason: z.string().trim().max(1000).optional(),
});

// POST /api/admissions — admit a patient (clinical staff or front desk)
export const POST = route(async (req) => {
  const auth = requireAuth(req);
  if (!can(auth, PERMS.clinicalManage) && !can(auth, PERMS.patientsManage)) throw new ApiError(403, "You cannot admit patients");
  const b = await parseBody(req, admitSchema);

  const patient = await db.patient.findFirst({ where: { id: b.patientId, clinicId: auth.clinicId }, select: { id: true } });
  if (!patient) throw new ApiError(404, "Patient not found");
  if (b.assessmentId) {
    const a = await db.assessment.findFirst({ where: { id: b.assessmentId, clinicId: auth.clinicId, patientId: patient.id }, select: { id: true } });
    if (!a) throw new ApiError(400, "That assessment does not belong to this patient");
  }
  const admittedAt = b.admittedAt ?? new Date();
  if (admittedAt.getTime() > Date.now() + 5 * 60_000) throw new ApiError(400, "Admission time cannot be in the future");
  const overlap = await db.admission.findFirst({ where: { patientId: patient.id, dischargedAt: { gt: admittedAt } }, select: { id: true } });
  if (overlap) throw new ApiError(400, "Admission time falls before the end of an earlier stay");

  const bed = await freeBed(auth.clinicId, b.bedId, admittedAt);

  let created;
  try {
    created = await db.admission.create({
      data: {
        clinicId: auth.clinicId, patientId: patient.id, assessmentId: b.assessmentId || null, admittedAt,
        bedId: bed.id, ward: bed.ward.name, bed: bed.label, rateCents: nightlyRate(bed) || null, reason: b.reason || null,
        admittedById: auth.userId, admittedByName: auth.name,
      },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ApiError(409, "This patient is already admitted, or the bed has just been taken");
    throw e;
  }
  await audit({
    clinicId: auth.clinicId, userId: auth.userId, userName: auth.name,
    action: "PATIENT_ADMITTED", entityType: "Admission", entityId: created.id,
    newValues: { patientId: patient.id, admittedAt, ward: created.ward, bed: created.bed },
  });
  return json(created, 201);
});
