// ============ /api/assessments/vital-types: vitals the clinic has added beyond the standard ones ============
// Shared by assessments, sessions and triage, so a type added in any of them is offered in all.
import { db, route, json, ApiError, can, requireAuth } from "@/server/api-exports";
import { PERMS } from "@/lib/constants";
import { parseExtraVitals, STANDARD_VITALS } from "@/lib/assessment-vitals";
import { VITAL_TYPES } from "@/components/features/therapy-sessions/session-form";

export const GET = route(async (req) => {
  const auth = requireAuth(req);
  // the front desk records vitals too
  if (!can(auth, PERMS.clinicalView) && !can(auth, PERMS.patientsManage)) throw new ApiError(403, "Not allowed");
  const preset = [...STANDARD_VITALS, ...VITAL_TYPES].map((s) => s.name as string);
  const [assessments, sessions] = await Promise.all([
    db.assessment.findMany({
      where: { clinicId: auth.clinicId, extraVitals: { not: "[]" } },
      select: { extraVitals: true }, orderBy: { updatedAt: "desc" }, take: 500,
    }),
    db.sessionVital.findMany({
      where: { session: { clinicId: auth.clinicId }, name: { notIn: preset } },
      select: { name: true, unit: true }, orderBy: { createdAt: "desc" }, take: 500,
    }),
  ]);
  // newest spelling and unit win
  const types = new Map<string, { name: string; unit: string | null }>();
  const known = new Set(preset.map((n) => n.toLowerCase()));
  for (const { name, unit } of [...assessments.flatMap((a) => parseExtraVitals(a.extraVitals)), ...sessions]) {
    const key = name.toLowerCase();
    if (!known.has(key) && !types.has(key)) types.set(key, { name, unit });
  }
  return json({ items: [...types.values()].sort((a, b) => a.name.localeCompare(b.name)) });
});
