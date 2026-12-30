// ============ /api/wards/[id]/beds: add one or more beds to a ward ============
import { z } from "zod";
import { db, route, json, parseBody, ApiError, audit, requirePermission } from "@/server/api-exports";
import { PERMS } from "@/lib/constants";
import { bedLabel, rate } from "../../_lib";

const label = z.string().transform(bedLabel).pipe(z.string().min(1, "Bed number is required").max(20));
const schema = z.object({ labels: z.array(label).min(1).max(100, "Add at most 100 beds at a time"), rateCents: rate.nullish() });

// all or nothing: one clash and no bed is added
export const POST = route(async (req, ctx) => {
  const auth = requirePermission(req, PERMS.settingsManage);
  const { id } = await ctx.params;
  const { labels, rateCents } = await parseBody(req, schema);
  const ward = await db.ward.findFirst({ where: { id, clinicId: auth.clinicId }, select: { id: true, beds: { select: { label: true } } } });
  if (!ward) throw new ApiError(404, "Ward not found");
  const seen = new Set(ward.beds.map((b) => b.label.toLowerCase()));
  const clashes = labels.filter((l) => {
    const key = l.toLowerCase();
    if (seen.has(key)) return true;
    seen.add(key);
    return false;
  });
  if (clashes.length) throw new ApiError(409, `This ward already has bed ${clashes.slice(0, 5).join(", ")}${clashes.length > 5 ? "…" : ""}`);
  const { count } = await db.bed.createMany({ data: labels.map((l) => ({ wardId: id, label: l, rateCents: rateCents ?? null })) });
  await audit({ clinicId: auth.clinicId, userId: auth.userId, userName: auth.name, action: "BEDS_CREATED", entityType: "Ward", entityId: id, newValues: { labels, rateCents } });
  return json({ count }, 201);
});
