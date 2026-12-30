// ============ /api/wards: the ward board (wards, beds and who is in them) + create a ward ============
import { z } from "zod";
import { db, route, json, parseBody, audit, requirePermission } from "@/server/api-exports";
import { PERMS } from "@/lib/constants";
import { assertBranch, assertWardName, rate } from "./_lib";

const stay = {
  id: true, admittedAt: true, bedId: true, ward: true, bed: true,
  patient: { select: { id: true, patientCode: true, firstName: true, lastName: true } },
} as const;

export const GET = route(async (req) => {
  const auth = requirePermission(req, PERMS.patientsView);
  const [wards, open] = await Promise.all([
    db.ward.findMany({
      where: { clinicId: auth.clinicId },
      orderBy: { name: "asc" },
      include: { branch: { select: { name: true } }, beds: true },
    }),
    db.admission.findMany({ where: { clinicId: auth.clinicId, dischargedAt: null }, orderBy: { admittedAt: "asc" }, select: stay }),
  ]);
  const byBed = new Map(open.flatMap((a) => (a.bedId ? [[a.bedId, a] as const] : [])));
  return json({
    wards: wards.map((w) => ({
      id: w.id, name: w.name, rateCents: w.rateCents, active: w.active, branchId: w.branchId, branchName: w.branch?.name ?? null,
      beds: w.beds
        .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
        .map((b) => ({ id: b.id, label: b.label, rateCents: b.rateCents, active: b.active, stay: byBed.get(b.id) ?? null })),
    })),
    // admitted before beds were set up
    unassigned: open.filter((a) => !a.bedId),
  });
});

const createSchema = z.object({
  name: z.string().trim().min(1, "Ward name is required").max(80),
  branchId: z.string().min(1).nullish(),
  rateCents: rate.optional(),
});

export const POST = route(async (req) => {
  const auth = requirePermission(req, PERMS.settingsManage);
  const b = await parseBody(req, createSchema);
  await assertBranch(auth.clinicId, b.branchId);
  await assertWardName(auth.clinicId, b.name);
  const ward = await db.ward.create({ data: { clinicId: auth.clinicId, name: b.name, branchId: b.branchId || null, rateCents: b.rateCents ?? 0 } });
  await audit({ clinicId: auth.clinicId, userId: auth.userId, userName: auth.name, action: "WARD_CREATED", entityType: "Ward", entityId: ward.id, newValues: { name: ward.name, rateCents: ward.rateCents } });
  return json(ward, 201);
});
