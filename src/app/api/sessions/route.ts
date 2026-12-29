// ============ API: Therapy sessions — list (+ header stats) & manual creation ============
import { untouchedSession, hasRunningPlan } from "@/server/services/session-course";
import { withSessionPayment } from "@/server/services/pricing";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { PERMS, SESSION_STATUSES, labelize } from "@/lib/constants";
import {
  db, route, json, parseBody, getQuery, getQueryInt, ApiError,
  requirePermission,
} from "@/server/api-exports";

// Diagnoses in these states can no longer receive sessions (Business Rule: diagnosis workflow)
const CLOSED_DIAGNOSIS_STATUSES = ["DISCHARGED", "DISCONTINUED"];
const TREATMENT_STATUSES = ["IN_PROGRESS", "COMPLETED", "ON_HOLD", "AWAITING_MEDICAL", "DISCHARGED", "DISCONTINUED"] as const;

const listInclude = {
  diagnosis: {
    select: {
      id: true,
      title: true,
      status: true,
      sessionsSinceReview: true,
      reviewThreshold: true,
      reviewDue: true,
      patient: { select: { patientCode: true, firstName: true, lastName: true, paymentArrangement: true } },
    },
  },
  therapist: { select: { firstName: true, lastName: true } },
  interventions: true,
  vitals: { orderBy: { createdAt: "asc" as const } },
  appointment: { select: { id: true, date: true, startMin: true } },
};

/** Parse a yyyy-mm-dd (or full ISO) query param into a Date, undefined if absent/invalid. */
function parseDateParam(value: string | null, endOfDay = false): Date | undefined {
  if (!value) return undefined;
  const iso = value.length === 10 ? `${value}${endOfDay ? "T23:59:59.999" : "T00:00:00.000"}` : value;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

const newestFirst: Prisma.TherapySessionOrderByWithRelationInput[] = [{ date: "desc" }, { timeMin: "desc" }, { createdAt: "desc" }];

async function listSessions(where: Prisma.TherapySessionWhereInput, page: number, pageSize: number) {
  const [items, total] = await Promise.all([
    db.therapySession.findMany({
      relationLoadStrategy: "join", where, orderBy: newestFirst, skip: (page - 1) * pageSize, take: pageSize, include: listInclude,
    }),
    db.therapySession.count({ where }),
  ]);
  return { items, total };
}

/**
 * One row per treatment (diagnosis). Each shows its current session — the one in progress, else the next
 * planned one, else the latest — with the treatment's progress towards the planned number of sessions.
 */
async function listByDiagnosis(where: Prisma.TherapySessionWhereInput, status: string | null | undefined, page: number, pageSize: number) {
  const matches = await db.therapySession.findMany({ where, orderBy: newestFirst, select: { id: true, diagnosisId: true, status: true } });
  const rank = (st: string) => (st === "IN_PROGRESS" ? 2 : st === "PLANNED" ? 1 : 0);
  // Map keeps the order of first appearance: most recently active treatment first
  const current = new Map<string, { id: string; status: string }>();
  for (const s of matches) {
    const held = current.get(s.diagnosisId);
    // newest comes first, so a later planned entry is the earlier (next due) one
    if (!held || rank(s.status) > rank(held.status) || (s.status === "PLANNED" && held.status === "PLANNED")) current.set(s.diagnosisId, s);
  }

  const ids = [...current.keys()];
  const [diagnoses, counts] = await Promise.all([
    db.diagnosis.findMany({
      where: { id: { in: ids } },
      select: { id: true, status: true, awaitingMedical: true, plans: { where: { status: { in: ["ACTIVE", "UNDER_REVIEW"] } }, orderBy: { version: "desc" }, take: 1, select: { expectedTotalSessions: true } } },
    }),
    db.therapySession.groupBy({ by: ["diagnosisId", "status"], where: { diagnosisId: { in: ids } }, _count: { _all: true } }),
  ]);
  const treatments = ids.map((diagnosisId) => {
    const mine = counts.filter((c) => c.diagnosisId === diagnosisId);
    const count = (...st: string[]) => mine.filter((c) => !st.length || st.includes(c.status)).reduce((n, c) => n + c._count._all, 0);
    const diagnosis = diagnoses.find((d) => d.id === diagnosisId);
    const expectedTotal = diagnosis?.plans[0]?.expectedTotalSessions ?? null;
    const completedCount = count("COMPLETED");
    const done = !!expectedTotal && completedCount >= expectedTotal && !count("PLANNED", "IN_PROGRESS");
    const closed = diagnosis && ["DISCHARGED", "DISCONTINUED", "ON_HOLD"].includes(diagnosis.status) ? (diagnosis.status === "ON_HOLD" && diagnosis.awaitingMedical ? "AWAITING_MEDICAL" : diagnosis.status) : null;
    const treatmentStatus = closed ?? (done ? "COMPLETED" : "IN_PROGRESS");
    return { diagnosisId, treatmentStatus, completedCount, expectedTotal, sessionCount: count() };
  }).filter((t) => !status || t.treatmentStatus === status);

  const pageRows = treatments.slice((page - 1) * pageSize, page * pageSize);
  const sessions = await db.therapySession.findMany({
    relationLoadStrategy: "join", where: { id: { in: pageRows.map((t) => current.get(t.diagnosisId)!.id) } }, include: listInclude,
  });
  const items = pageRows.flatMap((t) => {
    const session = sessions.find((s) => s.diagnosisId === t.diagnosisId);
    return session ? [{ ...session, ...t }] : [];
  });
  return { items, total: treatments.length };
}

export const GET = route(async (req) => {
  const auth = requirePermission(req, PERMS.clinicalView);
  const page = Math.max(1, getQueryInt(req, "page", 1));
  const pageSize = Math.min(Math.max(1, getQueryInt(req, "pageSize", 20)), 100);

  const diagnosisId = getQuery(req, "diagnosisId");
  const patientId = getQuery(req, "patientId");
  const therapistId = getQuery(req, "therapistId");
  const status = getQuery(req, "status");
  const from = getQuery(req, "from");
  const to = getQuery(req, "to");

  // grouped by diagnosis, the status filter is about the treatment as a whole
  const grouped = getQuery(req, "group") === "diagnosis";
  const allowed: readonly string[] = grouped ? TREATMENT_STATUSES : SESSION_STATUSES;
  if (status && !allowed.includes(status)) {
    throw new ApiError(400, `Invalid status filter — expected one of: ${allowed.join(", ")}`);
  }

  const fromDate = parseDateParam(from);
  const toDate = parseDateParam(to, true);

  const base = {
    clinicId: auth.clinicId,
    ...(diagnosisId ? { diagnosisId } : {}),
    ...(patientId ? { patientId } : {}),
    ...(therapistId ? { therapistId } : {}),
  };
  const dateFilter = fromDate || toDate ? { date: { ...(fromDate ? { gte: fromDate } : {}), ...(toDate ? { lte: toDate } : {}) } } : {};
  // triage: sessions still to be held (planned / in progress) on a treatment with a running plan
  const triage = getQuery(req, "open") === "1";
  const q = getQuery(req, "q")?.trim();
  const triageFilter: Prisma.TherapySessionWhereInput = triage
    ? {
        status: { in: ["PLANNED", "IN_PROGRESS"] },
        diagnosis: hasRunningPlan,
        ...(q ? { patient: { OR: [
          { firstName: { contains: q, mode: "insensitive" } },
          { lastName: { contains: q, mode: "insensitive" } },
          { patientCode: { contains: q, mode: "insensitive" } },
        ] } } : {}),
      }
    : {};
  const where: Prisma.TherapySessionWhereInput = { ...base, ...dateFilter, ...(status ? { status } : {}), ...triageFilter };

  const day0 = new Date(); day0.setHours(0, 0, 0, 0);
  const dayEnd = new Date(); dayEnd.setHours(23, 59, 59, 999);

  const [list, statusGroups, today] = await Promise.all([
    grouped ? listByDiagnosis({ ...base, ...dateFilter }, status, page, pageSize) : listSessions(where, page, pageSize),
    // Header stat cards — always measured over the filtered base (ignoring the status filter); one grouped query
    db.therapySession.groupBy({ by: ["status"], where: { ...base, ...dateFilter }, _count: { _all: true } }),
    db.therapySession.count({
      where: { ...base, date: { gte: day0, lte: dayEnd }, status: { notIn: ["CANCELLED", "NO_SHOW"] } },
    }),
  ]);

  const inStatus = (...st: string[]) => statusGroups.filter((g) => st.includes(g.status)).reduce((n, g) => n + g._count._all, 0);
  const completed = inStatus("COMPLETED");
  const planned = inStatus("PLANNED", "IN_PROGRESS");

  const items = await withSessionPayment(auth.clinicId, list.items, (s) => s.diagnosis.patient.paymentArrangement);
  return json({ ...list, items, page, pageSize, stats: { completed, planned, today } });
});

const createSchema = z.object({
  diagnosisId: z.string().min(1, "Diagnosis is required"),
  therapistId: z.string().min(1).optional(),
  date: z.string().min(1, "Date is required"),
  timeMin: z.number().int().min(0).max(1439).optional(),
  durationMin: z.number().int().min(1).max(600).optional(),
  status: z.enum(["PLANNED", "IN_PROGRESS"]).optional(),
});

export const POST = route(async (req) => {
  const auth = requirePermission(req, PERMS.clinicalManage);
  const body = await parseBody(req, createSchema);

  const diagnosis = await db.diagnosis.findFirst({
    where: { id: body.diagnosisId, clinicId: auth.clinicId },
  });
  if (!diagnosis) throw new ApiError(404, "Diagnosis not found");
  if (CLOSED_DIAGNOSIS_STATUSES.includes(diagnosis.status)) {
    throw new ApiError(409, `Cannot add sessions to a ${labelize(diagnosis.status)} diagnosis`);
  }


  if (!(await db.diagnosis.findFirst({ where: { id: diagnosis.id, ...hasRunningPlan }, select: { id: true } }))) {
    throw new ApiError(409, "Sessions need an active treatment plan on a diagnosis in treatment");
  }

  const therapistId = body.therapistId || diagnosis.therapistId;
  if (!therapistId) {
    throw new ApiError(400, "No therapist available — provide a therapistId or assign a therapist to the diagnosis");
  }
  const therapist = await db.staffProfile.findFirst({ where: { id: therapistId, clinicId: auth.clinicId } });
  if (!therapist) throw new ApiError(400, "Therapist not found");
  // the session records who treated; the patient's assigned therapist is not changed

  const date = new Date(body.date);
  if (Number.isNaN(date.getTime())) throw new ApiError(400, "Invalid date — use YYYY-MM-DD or an ISO datetime");

  // the course already has its next session waiting: these details apply to it rather than adding another
  const waiting = await db.therapySession.findFirst({ where: { diagnosisId: diagnosis.id, ...untouchedSession }, select: { id: true } });
  if (waiting) {
    const taken = await db.therapySession.update({
      where: { id: waiting.id },
      data: {
        therapistId, date, timeMin: body.timeMin ?? null, status: body.status || "PLANNED", autoScheduled: false,
        ...(body.durationMin ? { durationMin: body.durationMin } : {}),
      },
      include: listInclude,
    });
    return json(taken, 201);
  }

  const created = await db.therapySession.create({
    data: {
      clinicId: auth.clinicId,
      diagnosisId: diagnosis.id,
      patientId: diagnosis.patientId,
      therapistId,
      date,
      timeMin: body.timeMin ?? null,
      durationMin: body.durationMin ?? null,
      status: body.status || "PLANNED",
    },
    include: listInclude,
  });

  return json(created, 201);
});
