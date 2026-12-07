// ============ /api/assessments/activities: custom activities previously saved on assessments ============
import { db, route, json, requirePermission } from "@/server/api-exports";
import { canonicalActivity } from "@/lib/body-part";
import { PERMS, FUNCTIONAL_ACTIVITIES } from "@/lib/constants";

// GET — distinct non-standard functional activities used on this clinic's assessments
export const GET = route(async (req) => {
  const auth = requirePermission(req, PERMS.clinicalView);
  const rows = await db.functionalAssessmentItem.findMany({
    where: { assessment: { clinicId: auth.clinicId } },
    distinct: ["activity"],
    select: { activity: true },
  });
  const std = new Set((FUNCTIONAL_ACTIVITIES as readonly string[]).map((a) => a.toLowerCase()));
  const items = [...new Set(rows.map((r) => canonicalActivity(r.activity)))]
    .filter((a) => a && !std.has(a.toLowerCase()))
    .sort((a, b) => a.localeCompare(b));
  return json({ items });
});
