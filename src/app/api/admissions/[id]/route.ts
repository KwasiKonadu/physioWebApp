// ============ /api/admissions/[id]: preview the bed charge, discharge from the ward ============
// Ends the stay and bills the nights. Diagnoses, plans, appointments and sessions are left as they are.
import { z } from "zod";
import { db, route, json, parseBody, parseJson, getQuery, ApiError, audit, can, requireAuth, requirePermission } from "@/server/api-exports";
import { discountOf, getInsuranceDiscount } from "@/server/services/pricing";
import { nextInvoiceNumber } from "@/server/services/shared";
import { bedCharges, type Move } from "../_lib";
import { PERMS } from "@/lib/constants";

const schema = z.object({
  dischargedAt: z.coerce.date().optional(),
  dischargeNote: z.string().trim().max(1000).optional(),
});

// GET /api/admissions/[id]?at= — what discharging at that time would charge, before insurance
export const GET = route(async (req, ctx) => {
  const auth = requirePermission(req, PERMS.patientsView);
  const { id } = await ctx.params;
  const stay = await db.admission.findFirst({ where: { id, clinicId: auth.clinicId, dischargedAt: null } });
  if (!stay) throw new ApiError(404, "Admission not found");
  const at = new Date(getQuery(req, "at") || Date.now());
  if (Number.isNaN(at.getTime()) || at < stay.admittedAt) throw new ApiError(400, "Invalid discharge time");
  return json(await bedCharges(stay, at));
});

export const PATCH = route(async (req, ctx) => {
  const auth = requireAuth(req);
  if (!can(auth, PERMS.clinicalManage) && !can(auth, PERMS.patientsManage)) throw new ApiError(403, "You cannot discharge patients from the ward");
  const { id } = await ctx.params;
  const b = await parseBody(req, schema);

  const stay = await db.admission.findFirst({ where: { id, clinicId: auth.clinicId } });
  if (!stay) throw new ApiError(404, "Admission not found");
  const dischargedAt = b.dischargedAt ?? new Date();
  if (dischargedAt.getTime() > Date.now() + 5 * 60_000) throw new ApiError(400, "Discharge time cannot be in the future");
  if (dischargedAt < stay.admittedAt) throw new ApiError(400, "Discharge time cannot be before the admission");

  const lastMove = parseJson<Move[]>(stay.transfers, []).pop();
  if (lastMove && dischargedAt < new Date(lastMove.at)) throw new ApiError(400, "Discharge time cannot be before the last transfer");

  const charges = await bedCharges(stay, dischargedAt);
  const insurance = charges.totalCents ? await getInsuranceDiscount(stay.patientId) : null;
  const discountCents = insurance ? discountOf(charges.totalCents, insurance.percent) : 0;
  const invoiceNumber = charges.totalCents ? await nextInvoiceNumber(auth.clinicId) : null;

  // closing the stay and billing it succeed or fail together
  const invoice = await db.$transaction(async (tx) => {
    // only an open, unchanged stay can be closed, so it is never billed twice or from stale beds
    const { count } = await tx.admission.updateMany({
      where: { id, dischargedAt: null, updatedAt: stay.updatedAt },
      data: { dischargedAt, dischargeNote: b.dischargeNote || null, dischargedById: auth.userId, dischargedByName: auth.name },
    });
    if (!count) throw new ApiError(409, "This admission has just changed — try again");
    if (!invoiceNumber) return null;
    const totalCents = charges.totalCents - discountCents;
    return tx.invoice.create({
      data: {
        clinicId: auth.clinicId, invoiceNumber, patientId: stay.patientId, kind: "WARD", arrangement: "PAYG",
        status: totalCents > 0 ? "UNPAID" : "PAID",
        subtotalCents: charges.totalCents, discountCents, totalCents, insuranceCoveredCents: discountCents,
        notes: "Ward stay", issuedById: auth.userId, issuedAt: new Date(),
        items: { create: charges.lines },
      },
      select: { id: true, invoiceNumber: true, totalCents: true },
    });
  });
  await audit({
    clinicId: auth.clinicId, userId: auth.userId, userName: auth.name,
    action: "PATIENT_WARD_DISCHARGED", entityType: "Admission", entityId: id,
    newValues: { patientId: stay.patientId, dischargedAt, invoiceNumber: invoice?.invoiceNumber ?? null },
  });
  return json({ invoice });
});
