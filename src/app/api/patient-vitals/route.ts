// ============ /api/patient-vitals: readings taken for a patient, whatever they are for ============
import { z } from "zod";
import { db, route, json, parseBody, getQuery, ApiError, can, requireAuth } from "@/server/api-exports";
import { ensureSessionInvoice } from "@/server/services/pricing";
import { PERMS } from "@/lib/constants";
import { parseExtraVitals } from "@/lib/assessment-vitals";
import { VITAL_PURPOSES, type VitalPurpose } from "@/lib/vital-purposes";

// clinical staff or front desk
const assertRecorder = (auth: ReturnType<typeof requireAuth>) => {
  if (!can(auth, PERMS.clinicalManage) && !can(auth, PERMS.patientsManage)) throw new ApiError(403, "You cannot record vital signs");
};

// GET ?patientId — what the form needs (open sessions, whether admitted) and the recent readings
export const GET = route(async (req) => {
  const auth = requireAuth(req);
  const clinical = can(auth, PERMS.clinicalView);
  if (!clinical) assertRecorder(auth);
  const patientId = getQuery(req, "patientId");
  if (!patientId) throw new ApiError(400, "patientId is required");
  const where = { clinicId: auth.clinicId, patientId };
  const [items, sessions, admission] = await Promise.all([
    clinical ? db.patientVitals.findMany({ where, orderBy: { takenAt: "desc" }, take: 30 }) : Promise.resolve([]),
    db.therapySession.findMany({
      where: { ...where, status: { in: ["PLANNED", "IN_PROGRESS"] } },
      orderBy: { date: "asc" }, select: { id: true, date: true, diagnosis: { select: { title: true } } },
    }),
    db.admission.findFirst({ where: { ...where, dischargedAt: null }, select: { id: true } }),
  ]);
  return json({
    items: items.map((i) => ({ ...i, vitals: parseExtraVitals(i.vitals) })),
    sessions: sessions.map((s) => ({ id: s.id, date: s.date, title: s.diagnosis?.title ?? "Session only" })),
    admitted: !!admission,
  });
});

const schema = z.object({
  patientId: z.string().min(1),
  purpose: z.enum(VITAL_PURPOSES.map((p) => p.value) as [VitalPurpose, ...VitalPurpose[]]),
  sessionId: z.string().min(1).nullish(),
  painLevel: z.number().int().min(0).max(10).nullish(),
  vitals: z.array(z.object({
    name: z.string().trim().min(1).max(60),
    value: z.string().trim().min(1).max(40),
    unit: z.string().trim().max(20).nullable(),
  })).max(30),
});

export const POST = route(async (req) => {
  const auth = requireAuth(req);
  assertRecorder(auth);
  const b = await parseBody(req, schema);
  const painLevel = b.purpose === "ASSESSMENT" ? null : b.painLevel ?? null; // assessments score pain on the body chart
  if (!b.vitals.length && painLevel === null) throw new ApiError(400, "Enter at least one reading");

  const patient = await db.patient.findFirst({ where: { id: b.patientId, clinicId: auth.clinicId }, select: { id: true } });
  if (!patient) throw new ApiError(404, "Patient not found");
  if (b.purpose === "WARD" && !(await db.admission.findFirst({ where: { patientId: patient.id, dischargedAt: null }, select: { id: true } }))) {
    throw new ApiError(400, "This patient is not on the ward");
  }
  let sessionId: string | null = null;
  if (b.purpose === "SESSION") {
    const session = await db.therapySession.findFirst({
      where: { id: b.sessionId ?? "-", clinicId: auth.clinicId, patientId: patient.id, status: { in: ["PLANNED", "IN_PROGRESS"] } },
      select: { id: true },
    });
    if (!session) throw new ApiError(400, "Choose one of the patient's upcoming sessions");
    sessionId = session.id;
  }

  const record = await db.$transaction(async (tx) => {
    if (sessionId) {
      // a new reading replaces the same measure; others already on the session stay
      await tx.sessionVital.deleteMany({ where: { sessionId, phase: "START", name: { in: b.vitals.map((v) => v.name) } } });
      if (b.vitals.length) await tx.sessionVital.createMany({ data: b.vitals.map((v) => ({ sessionId: sessionId!, phase: "START", name: v.name, value: v.value, unit: v.unit || null })) });
      if (painLevel !== null) await tx.therapySession.update({ where: { id: sessionId }, data: { painLevel } });
    }
    return tx.patientVitals.create({
      data: {
        clinicId: auth.clinicId, patientId: patient.id, purpose: b.purpose, sessionId, painLevel,
        vitals: JSON.stringify(b.vitals), takenById: auth.userId, takenByName: auth.name,
      },
    });
  });
  // pay-as-you-go sessions are billed once their starting readings are taken
  if (sessionId) await ensureSessionInvoice({ clinicId: auth.clinicId, sessionId, userId: auth.userId });
  return json({ id: record.id }, 201);
});
