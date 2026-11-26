// ============ Pricing: one session price, one package, insurance as a % discount ============
// Amounts are set by the clinic in Settings (stored as cents). Everything else derives from them:
//  - PAYG: pay the session price after each completed session
//  - PACKAGE: pay `packagePriceCents` upfront for `packageSessions` sessions (cheaper than N × session price)
//  - Insurance: the patient's provider % comes off every invoice, on top of whatever plan they chose
//  - Registration fee: one-time, charged when the patient registers (never discounted). The patient's first
//    package or session charge is added to that same bill while it is still unpaid.
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getSetting } from "@/server/api";

export const PRICING_DEFAULTS = {
  sessionPriceCents: "50000",
  packageSessions: "4",
  packagePriceCents: "150000",
  packageValidityDays: "90",
  registrationFeeCents: "10000", // on by default; set the real amount (or 0) in Settings
} as const;

export interface Pricing {
  sessionPriceCents: number;
  packageSessions: number;
  packagePriceCents: number;
  packageValidityDays: number;
  registrationFeeCents: number;
}

const toInt = (v: string, fallback: number) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

export async function getPricing(clinicId: string): Promise<Pricing> {
  const [s, ps, pp, pv, rf] = await Promise.all([
    getSetting(clinicId, "sessionPriceCents", PRICING_DEFAULTS.sessionPriceCents),
    getSetting(clinicId, "packageSessions", PRICING_DEFAULTS.packageSessions),
    getSetting(clinicId, "packagePriceCents", PRICING_DEFAULTS.packagePriceCents),
    getSetting(clinicId, "packageValidityDays", PRICING_DEFAULTS.packageValidityDays),
    getSetting(clinicId, "registrationFeeCents", PRICING_DEFAULTS.registrationFeeCents),
  ]);
  return {
    sessionPriceCents: toInt(s, 50000),
    packageSessions: Math.max(1, toInt(ps, 4)),
    packagePriceCents: toInt(pp, 150000),
    packageValidityDays: Math.max(1, toInt(pv, 90)),
    registrationFeeCents: toInt(rf, 10000),
  };
}

export interface InsuranceDiscount { percent: number; providerId: string | null; providerName: string | null }

/** The patient's current insurance discount (active, in-date policy with an active provider), else 0%. */
export async function getInsuranceDiscount(patientId: string): Promise<InsuranceDiscount> {
  const now = new Date();
  const policy = await db.patientInsurance.findFirst({
    where: {
      patientId,
      status: "ACTIVE",
      OR: [{ validTo: null }, { validTo: { gte: now } }],
      provider: { active: true },
    },
    orderBy: { createdAt: "desc" },
    include: { provider: { select: { id: true, name: true, coveragePercent: true } } },
  });
  if (!policy) return { percent: 0, providerId: null, providerName: null };
  return {
    percent: Math.min(100, Math.max(0, policy.provider.coveragePercent)),
    providerId: policy.provider.id,
    providerName: policy.provider.name,
  };
}

export const discountOf = (cents: number, percent: number) => Math.round((cents * percent) / 100);

/** What the patient is charged for one session / the package after their insurance discount. */
export async function quotePrices(clinicId: string, patientId: string) {
  const [pricing, insurance] = await Promise.all([getPricing(clinicId), getInsuranceDiscount(patientId)]);
  const sessionDiscount = discountOf(pricing.sessionPriceCents, insurance.percent);
  const packageDiscount = discountOf(pricing.packagePriceCents, insurance.percent);
  return {
    pricing,
    insurance,
    session: { listCents: pricing.sessionPriceCents, discountCents: sessionDiscount, totalCents: pricing.sessionPriceCents - sessionDiscount },
    package: {
      sessions: pricing.packageSessions,
      listCents: pricing.packagePriceCents,
      fullPriceCents: pricing.sessionPriceCents * pricing.packageSessions, // what the same sessions cost one by one
      discountCents: packageDiscount,
      totalCents: pricing.packagePriceCents - packageDiscount,
    },
  };
}

/**
 * The single standard package. PatientPackage still points at a PackageDefinition row, so one row is kept
 * in step with Settings (created on first use, updated whenever the settings change).
 */
export async function ensureStandardPackage(clinicId: string) {
  const p = await getPricing(clinicId);
  const existing = await db.packageDefinition.findFirst({ where: { clinicId, name: "Standard package" } });
  const data = {
    description: `${p.packageSessions} sessions paid upfront`,
    sessions: p.packageSessions, priceCents: p.packagePriceCents, validityDays: p.packageValidityDays, active: true,
  };
  if (existing) {
    const changed = existing.sessions !== data.sessions || existing.priceCents !== data.priceCents || existing.validityDays !== data.validityDays;
    return changed ? db.packageDefinition.update({ where: { id: existing.id }, data }) : existing;
  }
  return db.packageDefinition.create({ data: { clinicId, name: "Standard package", serviceIds: "[]", ...data } });
}

export const REGISTRATION_FEE_ITEM = "Registration fee";

/**
 * A new patient gets one bill: while the registration invoice is untouched (unpaid, nothing else on it), the
 * first package or session charge is added to it. Returns null when there is no such invoice — bill separately.
 */
export async function addToRegistrationInvoice(tx: Prisma.TransactionClient, opts: {
  patientId: string; arrangement: "PAYG" | "PACKAGE"; diagnosisId?: string | null; description: string;
  unitPriceCents: number; discountCents: number; serviceId?: string | null;
}) {
  const open = await tx.invoice.findFirst({
    where: { patientId: opts.patientId, status: "UNPAID", paidCents: 0, items: { some: { description: REGISTRATION_FEE_ITEM } } },
    include: { items: { select: { id: true } } },
  });
  if (!open || open.items.length !== 1) return null;
  return tx.invoice.update({
    where: { id: open.id },
    data: {
      arrangement: opts.arrangement,
      diagnosisId: opts.diagnosisId ?? open.diagnosisId,
      subtotalCents: { increment: opts.unitPriceCents },
      discountCents: { increment: opts.discountCents },
      insuranceCoveredCents: { increment: opts.discountCents },
      totalCents: { increment: opts.unitPriceCents - opts.discountCents },
      notes: `${REGISTRATION_FEE_ITEM} + ${opts.description}`,
      items: { create: [{ serviceId: opts.serviceId ?? null, description: opts.description, quantity: 1, unitPriceCents: opts.unitPriceCents }] },
    },
  });
}

/** Create an issued (UNPAID) single-line invoice. `discountPercent` is applied as an insurance discount. */
export async function createChargeInvoice(opts: {
  clinicId: string; patientId: string; diagnosisId?: string | null; userId?: string | null;
  arrangement: "PAYG" | "PACKAGE"; description: string; unitPriceCents: number; quantity?: number;
  discountPercent?: number; notes?: string;
}) {
  const { nextInvoiceNumber } = await import("@/server/services/shared");
  const qty = opts.quantity ?? 1;
  const subtotal = opts.unitPriceCents * qty;
  const discount = discountOf(subtotal, opts.discountPercent ?? 0);
  return db.invoice.create({
    data: {
      clinicId: opts.clinicId, invoiceNumber: await nextInvoiceNumber(opts.clinicId), patientId: opts.patientId,
      diagnosisId: opts.diagnosisId ?? null, arrangement: opts.arrangement, status: subtotal - discount > 0 ? "UNPAID" : "PAID",
      subtotalCents: subtotal, discountCents: discount, totalCents: subtotal - discount, paidCents: 0,
      insuranceCoveredCents: discount, notes: opts.notes ?? null, issuedById: opts.userId ?? null, issuedAt: new Date(),
      items: { create: [{ description: opts.description, quantity: qty, unitPriceCents: opts.unitPriceCents }] },
    },
  });
}
