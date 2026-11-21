// ============ /api/assessments/body-parts: custom body parts previously saved on assessments ============
import { db, route, json, requireAuth } from "@/server/api-exports";
import { canonicalBodyPart } from "@/lib/body-part";
import { BODY_PARTS } from "@/lib/constants";

// GET — distinct non-standard body parts used on this clinic's assessments (saved only when an assessment is saved)
export const GET = route(async (req) => {
  const auth = requireAuth(req);
  const rows = await db.assessment.findMany({
    where: { clinicId: auth.clinicId, bodyPart: { not: null } },
    distinct: ["bodyPart"],
    select: { bodyPart: true },
    orderBy: { bodyPart: "asc" },
  });
  const std = new Set((BODY_PARTS as readonly string[]).map((b) => b.toLowerCase()));
  // normalise stored values; "Head" and "HEAD" stay separate, spacing/odd-case variants merge
  const items = [...new Set(rows.map((r) => canonicalBodyPart(r.bodyPart || "")))]
    .filter((b) => b && !std.has(b.toLowerCase()))
    .sort((a, b) => a.localeCompare(b));
  return json({ items });
});
