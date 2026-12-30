// ============ /api/beds/[id]: rename, take out of / return to service ============
import { z } from "zod";
import { db, route, json, parseBody, ApiError, audit, requirePermission } from "@/server/api-exports";
import { PERMS } from "@/lib/constants";
import { assertBedLabel, bedLabel, rate } from "../../wards/_lib";

const schema = z.object({
  label: z.string().transform(bedLabel).pipe(z.string().min(1, "Bed number is required").max(20)).optional(),
  active: z.boolean().optional(),
  rateCents: rate.nullable().optional(), // null = the ward's price
});

export const PATCH = route(async (req, ctx) => {
  const auth = requirePermission(req, PERMS.settingsManage);
  const { id } = await ctx.params;
  const b = await parseBody(req, schema);
  const bed = await db.bed.findFirst({ where: { id, ward: { clinicId: auth.clinicId } } });
  if (!bed) throw new ApiError(404, "Bed not found");
  if (b.label) await assertBedLabel(bed.wardId, b.label, id);
  if (b.active === false && (await db.admission.count({ where: { bedId: id, dischargedAt: null } }))) {
    throw new ApiError(409, "Transfer or discharge the patient in this bed first");
  }
  const updated = await db.$transaction(async (tx) => {
    if (b.label) await tx.admission.updateMany({ where: { bedId: id, dischargedAt: null }, data: { bed: b.label } });
    return tx.bed.update({ where: { id }, data: b });
  });
  await audit({ clinicId: auth.clinicId, userId: auth.userId, userName: auth.name, action: "BED_UPDATED", entityType: "Bed", entityId: id, previousValues: bed, newValues: b });
  return json(updated);
});
