// A treatment's course of sessions: once a plan is active, the next session is always ready
// until the plan's expected total has been completed.
import { adoptWaitingSessionInvoice } from "@/server/services/pricing";
import { periodDays } from "@/lib/schedule";
import { db } from "@/lib/db";
import { ymd } from "@/lib/format";

const RUNNING = ["ACTIVE_TREATMENT", "UNDER_REVIEW"];

/** A diagnosis that sessions can be created for: treatment running under an active plan. */
export const hasRunningPlan = {
  status: { in: RUNNING },
  plans: { some: { status: { in: ["ACTIVE", "UNDER_REVIEW"] } } },
};

/** An automatically scheduled session nobody has touched yet — safe to take over or remove. */
export const untouchedSession = {
  autoScheduled: true,
  status: "PLANNED",
  appointmentId: null,
  painLevel: null,
  patientResponse: null,
  observations: null,
  notes: null,
  interventions: { none: {} },
  vitals: { none: {} },
};

/**
 * Call after anything that can start, move on or end a course: plan activated or discontinued,
 * session completed or cancelled, diagnosis resumed, discontinued or discharged.
 */
export async function syncUpcomingSession(diagnosisId: string) {
  const diagnosis = await db.diagnosis.findUnique({
    where: { id: diagnosisId },
    include: { plans: { where: { status: { in: ["ACTIVE", "UNDER_REVIEW"] } }, orderBy: { version: "desc" }, take: 1 } },
  });
  if (!diagnosis || diagnosis.status === "ON_HOLD") return;

  const plan = diagnosis.plans[0];
  const completed = await db.therapySession.count({ where: { diagnosisId, status: "COMPLETED" } });
  const finished = !!plan?.expectedTotalSessions && completed >= plan.expectedTotalSessions;

  if (!plan || finished || !RUNNING.includes(diagnosis.status)) {
    await db.therapySession.deleteMany({ where: { diagnosisId, ...untouchedSession } });
    return;
  }
  if (!diagnosis.therapistId) return;
  if (await db.therapySession.findFirst({ where: { diagnosisId, status: { in: ["PLANNED", "IN_PROGRESS"] } }, select: { id: true } })) return;

  // a suggested date: one interval after the latest session (or the plan's start), never in the past
  const latest = await db.therapySession.findFirst({ where: { diagnosisId }, orderBy: { date: "desc" }, select: { date: true } });
  const gapDays = plan.sessionsPerWeek ? Math.ceil(periodDays(plan.scheduleUnit) / plan.sessionsPerWeek) : 7;
  const suggested = latest ? new Date(latest.date.getTime() + gapDays * 86_400_000) : plan.startDate ?? new Date();
  const today = new Date(ymd(new Date()));
  const day = new Date(suggested.toISOString().slice(0, 10));

  const next = await db.therapySession.create({
    data: {
      clinicId: diagnosis.clinicId,
      diagnosisId,
      patientId: diagnosis.patientId,
      therapistId: diagnosis.therapistId,
      date: day > today ? day : today,
      durationMin: plan.sessionDurationMin,
      status: "PLANNED",
      autoScheduled: true,
    },
  });
  // a new patient was billed for this session when their assessment was completed
  await adoptWaitingSessionInvoice(next.id);
}