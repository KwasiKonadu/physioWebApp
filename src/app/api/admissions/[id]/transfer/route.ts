// ============ /api/admissions/[id]/transfer: move an in-patient to another bed ============
// Also places a patient who was admitted before beds were set up.
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db, route, json, parseBody, parseJson, ApiError, audit, can, requireAuth } from "@/server/api-exports";
import { PERMS } from "@/lib/constants";
import { freeBed } from "../../../wards/_lib";
import { nightlyRate, stayRate } from "../../_lib";

const schema = z.object({ bedId: z.string().min(1, "Choose a bed") });

export const POST = route(async (req, ctx) => {
  const auth = requireAuth(req);
  if (!can(auth, PERMS.clinicalManage) && !can(auth, PERMS.patientsManage)) throw new ApiError(403, "You cannot transfer patients");
  const { id } = await ctx.params;
  const { bedId } = await parseBody(req, schema);

  const stay = await db.admission.findFirst({ where: { id, clinicId: auth.clinicId } });
  if (!stay) throw new ApiError(404, "Admission not found");
  if (stay.dischargedAt) throw new ApiError(409, "This patient has already been discharged from the ward");
  if (stay.bedId === bedId) throw new ApiError(400, "The patient is already in that bed");
  const at = new Date();
  const bed = await freeBed(auth.clinicId, bedId, at);
  const move = { at: at.toISOString(), fromWard: stay.ward, fromBed: stay.bed, toWard: bed.ward.name, toBed: bed.label, fromRateCents: await stayRate(stay), by: auth.name };

  try {
    // matching on updatedAt stops two transfers at once from losing one of the history entries
    const { count } = await db.admission.updateMany({
      where: { id, dischargedAt: null, updatedAt: stay.updatedAt },
      data: { bedId, ward: bed.ward.name, bed: bed.label, rateCents: nightlyRate(bed) || null, transfers: JSON.stringify([...parseJson<unknown[]>(stay.transfers, []), move]) },
    });
    if (!count) throw new ApiError(409, "This admission has just changed — try again");
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ApiError(409, "That bed has just been taken");
    throw e;
  }
  await audit({ clinicId: auth.clinicId, userId: auth.userId, userName: auth.name, action: "PATIENT_TRANSFERRED", entityType: "Admission", entityId: id, newValues: move });
  return json(await db.admission.findUnique({ where: { id } }));
});
