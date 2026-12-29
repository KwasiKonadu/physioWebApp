// ============ /api/assessments/body-diagnoses: possible diagnoses previously recorded on body charts ============
import { db, route, json, requirePermission } from "@/server/api-exports";
import { PERMS } from "@/lib/constants";
import { areaOf, parseBodyFindings } from "@/lib/body-findings";

// GET — distinct { area, name } pairs used on this clinic's assessments
export const GET = route(async (req) => {
  const auth = requirePermission(req, PERMS.clinicalView);
  const rows = await db.assessment.findMany({
    where: { clinicId: auth.clinicId, bodyFindings: { not: "[]" } },
    select: { bodyFindings: true },
  });
  const found = new Map<string, { area: string; name: string }>();
  for (const row of rows) {
    for (const f of parseBodyFindings(row.bodyFindings)) {
      if (!f.diagnosis) continue;
      const area = areaOf(f.part);
      found.set(`${area}|${f.diagnosis.toLowerCase()}`, { area, name: f.diagnosis });
    }
  }
  return json({ items: [...found.values()].sort((a, b) => a.name.localeCompare(b.name)) });
});
