// ============ Wards & beds: helpers shared by route handlers (not a route) ============
import { z } from "zod";
import { db, ApiError } from "@/server/api-exports";

/** A bed a patient can be put in at `from`: in service and not occupied then. */
export async function freeBed(clinicId: string, bedId: string, from: Date) {
  const bed = await db.bed.findFirst({ where: { id: bedId, ward: { clinicId } }, include: { ward: true } });
  if (!bed) throw new ApiError(404, "Bed not found");
  if (!bed.active || !bed.ward.active) throw new ApiError(400, "That bed is out of service");
  const taken = await db.admission.findFirst({
    where: { bedId, OR: [{ dischargedAt: null }, { dischargedAt: { gt: from } }] },
    select: { dischargedAt: true },
  });
  if (taken) throw new ApiError(409, taken.dischargedAt ? "That bed was still occupied at that time" : "That bed is occupied");
  return bed;
}

export async function assertBranch(clinicId: string, branchId: string | null | undefined) {
  if (!branchId) return;
  const branch = await db.branch.findFirst({ where: { id: branchId, clinicId }, select: { id: true } });
  if (!branch) throw new ApiError(400, "Branch not found");
}

export async function assertWardName(clinicId: string, name: string, exceptId?: string) {
  const clash = await db.ward.findFirst({
    where: { clinicId, name: { equals: name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  if (clash) throw new ApiError(409, "A ward with this name already exists");
}

export async function assertBedLabel(wardId: string, label: string, exceptId?: string) {
  const clash = await db.bed.findFirst({
    where: { wardId, label: { equals: label, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  if (clash) throw new ApiError(409, `This ward already has bed ${label}`);
}

/** Price per night in pesewas. */
export const rate = z.number().int().min(0).max(100_000_000);

/** "Bed 3" is stored as "3": screens add the word "Bed" themselves. */
export const bedLabel = (raw: string) => raw.trim().replace(/^bed\s+/i, "");
