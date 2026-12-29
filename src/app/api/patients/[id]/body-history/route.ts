// ============ /api/patients/[id]/body-history: the patient's body chart over time ============
import { db, route, json, requirePermission } from "@/server/api-exports";
import { PERMS } from "@/lib/constants";
import { parseBodyFindings, type BodyRecord } from "@/lib/body-findings";

// GET — dated chart entries from completed assessments and sessions
export const GET = route(async (req, ctx) => {
  const auth = requirePermission(req, PERMS.clinicalView);
  const { id } = await ctx.params;
  const where = { clinicId: auth.clinicId, patientId: id, status: "COMPLETED" };
  const [assessments, sessions] = await Promise.all([
    db.assessment.findMany({ where, select: { id: true, assessmentDate: true, therapistId: true, correctedFromId: true, bodyFindings: true } }),
    db.therapySession.findMany({ where: { ...where, bodyFindings: { not: "[]" } }, select: { id: true, date: true, completedAt: true, therapistId: true, bodyFindings: true } }),
  ]);
  const staff = await db.staffProfile.findMany({
    where: { clinicId: auth.clinicId, id: { in: [...assessments, ...sessions].map((r) => r.therapistId) } },
    select: { id: true, firstName: true, lastName: true },
  });
  const names = new Map(staff.map((s) => [s.id, `${s.firstName} ${s.lastName}`]));

  // a correction replaces the record it corrects, but keeps that record's date
  const byId = new Map(assessments.map((a) => [a.id, a]));
  const replaced = new Set(assessments.map((a) => a.correctedFromId));
  const originalDate = (a: (typeof assessments)[number]): Date => {
    const before = a.correctedFromId ? byId.get(a.correctedFromId) : undefined;
    return before ? originalDate(before) : a.assessmentDate;
  };

  const items: BodyRecord[] = [
    ...assessments.filter((a) => !replaced.has(a.id)).map((a) => ({
      id: a.id, date: originalDate(a).toISOString(), source: "Assessment" as const,
      therapistName: names.get(a.therapistId) ?? null, findings: parseBodyFindings(a.bodyFindings),
    })),
    ...sessions.map((s) => ({
      id: s.id, date: (s.completedAt ?? s.date).toISOString(), source: "Session" as const,
      therapistName: names.get(s.therapistId) ?? null, findings: parseBodyFindings(s.bodyFindings),
    })),
  ].filter((r) => r.findings.length);
  return json({ items });
});
