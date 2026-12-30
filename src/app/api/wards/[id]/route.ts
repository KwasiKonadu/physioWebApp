// ============ /api/wards/[id]: rename, move to a branch, take out of / return to service ============
import { z } from "zod";
import { db, route, json, parseBody, ApiError, audit, requirePermission } from "@/server/api-exports";
import { PERMS } from "@/lib/constants";
import { assertBranch, assertWardName, rate } from "../_lib";

const schema = z.object({
  name: z.string().trim().min(1, "Ward name is required").max(80).optional(),
  branchId: z.string().min(1).nullable().optional(),
  active: z.boolean().optional(),
  rateCents: rate.optional(),
});

export const PATCH = route(async (req, ctx) => {
  const auth = requirePermission(req, PERMS.settingsManage);
  const { id } = await ctx.params;
  const b = await parseBody(req, schema);
  const ward = await db.ward.findFirst({ where: { id, clinicId: auth.clinicId } });
  if (!ward) throw new ApiError(404, "Ward not found");
  await assertBranch(auth.clinicId, b.branchId);
  if (b.name) await assertWardName(auth.clinicId, b.name, id);
  if (b.active === false && (await db.admission.count({ where: { dischargedAt: null, bedRef: { wardId: id } } }))) {
    throw new ApiError(409, "Transfer or discharge the patients in this ward first");
  }
  const updated = await db.$transaction(async (tx) => {
    // current stays carry the new name; finished ones keep the name they had
    if (b.name) await tx.admission.updateMany({ where: { dischargedAt: null, bedRef: { wardId: id } }, data: { ward: b.name } });
    return tx.ward.update({ where: { id }, data: b });
  });
  await audit({ clinicId: auth.clinicId, userId: auth.userId, userName: auth.name, action: "WARD_UPDATED", entityType: "Ward", entityId: id, previousValues: ward, newValues: b });
  return json(updated);
});
