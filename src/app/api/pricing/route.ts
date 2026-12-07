// ============ GET /api/pricing — session price, package and registration fee (set in Settings) ============
// With ?patientId= it also returns what that patient pays after their insurance discount.
import { route, json, getQuery, db, ApiError, requirePermission } from "@/server/api-exports";
import { PERMS } from "@/lib/constants";
import { getPricing, quotePrices } from "@/server/services/pricing";

export const GET = route(async (req) => {
  const auth = requirePermission(req, PERMS.patientsView);
  const patientId = getQuery(req, "patientId");
  if (patientId) {
    const patient = await db.patient.findFirst({ where: { id: patientId, clinicId: auth.clinicId }, select: { id: true } });
    if (!patient) throw new ApiError(404, "Patient not found");
    return json(await quotePrices(auth.clinicId, patientId));
  }
  return json({ pricing: await getPricing(auth.clinicId) });
});
