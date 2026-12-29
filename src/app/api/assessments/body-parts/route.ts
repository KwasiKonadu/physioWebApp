// ============ /api/assessments/body-parts: custom body parts previously saved on assessments and diagnoses ============
import { db, route, json, requirePermission } from "@/server/api-exports";
import { canonicalBodyPart } from "@/lib/body-part";
import { PERMS, BODY_PARTS } from "@/lib/constants";

// GET — distinct non-standard body parts used on this clinic's records
export const GET = route(async (req) => {
  const auth = requirePermission(req, PERMS.clinicalView);
  const query = {
    where: { clinicId: auth.clinicId, bodyPart: { not: null } },
    distinct: ["bodyPart" as const],
    select: { bodyPart: true },
  };
  const [fromAssessments, fromDiagnoses] = await Promise.all([db.assessment.findMany(query), db.diagnosis.findMany(query)]);
  const rows = [...fromAssessments, ...fromDiagnoses];
  const std = new Set((BODY_PARTS as readonly string[]).map((b) => b.toLowerCase()));
  // normalise stored values; "Head" and "HEAD" stay separate, spacing/odd-case variants merge
  const items = [...new Set(rows.map((r) => canonicalBodyPart(r.bodyPart || "")))]
    // names filled in from the body chart (sided or combined) are not offered as custom body parts
    .filter((b) => b && !std.has(b.toLowerCase()) && !/^(left|right) |,| and /i.test(b))
    .sort((a, b) => a.localeCompare(b));
  return json({ items });
});
