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
  assessmentFeeCents: "0", // flat fee per assessment; 0 = not charged until set in Settings
  walkInPriceCents: "0", // per session for session-only clients; 0 = same as the session price
} as const;

export interface Pricing {
  sessionPriceCents: number;
  packageSessions: number;
  packagePriceCents: number;
  packageValidityDays: number;
  registrationFeeCents: number;
  assessmentFeeCents: number;
  walkInPriceCents: number;
}

const toInt = (v: string, fallback: number) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

export async function getPricing(clinicId: string): Promise<Pricing> {
  const [s, ps, pp, pv, rf, af, wi] = await Promise.all([
    getSetting(clinicId, "sessionPriceCents", PRICING_DEFAULTS.sessionPriceCents),
    getSetting(clinicId, "packageSessions", PRICING_DEFAULTS.packageSessions),
    getSetting(clinicId, "packagePriceCents", PRICING_DEFAULTS.packagePriceCents),
    getSetting(clinicId, "packageValidityDays", PRICING_DEFAULTS.packageValidityDays),
    getSetting(clinicId, "registrationFeeCents", PRICING_DEFAULTS.registrationFeeCents),
    getSetting(clinicId, "assessmentFeeCents", PRICING_DEFAULTS.assessmentFeeCents),
    getSetting(clinicId, "walkInPriceCents", PRICING_DEFAULTS.walkInPriceCents),
  ]);
  return {
    sessionPriceCents: toInt(s, 50000),
    packageSessions: Math.max(1, toInt(ps, 4)),
    packagePriceCents: toInt(pp, 150000),
    packageValidityDays: Math.max(1, toInt(pv, 90)),
    registrationFeeCents: toInt(rf, 10000),
    assessmentFeeCents: toInt(af, 0),
    walkInPriceCents: toInt(wi, 0),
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
  kind?: "REGISTRATION" | "ASSESSMENT" | "SESSION"; assessmentId?: string | null; sessionId?: string | null;
}) {
  const { nextInvoiceNumber } = await import("@/server/services/shared");
  const qty = opts.quantity ?? 1;
  const subtotal = opts.unitPriceCents * qty;
  const discount = discountOf(subtotal, opts.discountPercent ?? 0);
  return db.invoice.create({
    data: {
      clinicId: opts.clinicId, invoiceNumber: await nextInvoiceNumber(opts.clinicId), patientId: opts.patientId,
      diagnosisId: opts.diagnosisId ?? null, kind: opts.kind ?? null, assessmentId: opts.assessmentId ?? null, sessionId: opts.sessionId ?? null,
      arrangement: opts.arrangement, status: subtotal - discount > 0 ? "UNPAID" : "PAID",
      subtotalCents: subtotal, discountCents: discount, totalCents: subtotal - discount, paidCents: 0,
      insuranceCoveredCents: discount, notes: opts.notes ?? null, issuedById: opts.userId ?? null, issuedAt: new Date(),
      items: { create: [{ description: opts.description, quantity: qty, unitPriceCents: opts.unitPriceCents }] },
    },
  });
}

// ---- Charges tied to an activity (they never block it; the UI shows what is owed) ----

const discountNote = (i: { providerName: string | null; percent: number }) =>
  i.providerName ? `Insurance discount: ${i.providerName} (${i.percent}%)` : undefined;

/** A new patient's assessment is billed with their registration, before the assessment exists. */
export async function billAssessmentAtRegistration(opts: { clinicId: string; patientId: string; userId?: string | null }) {
  const fee = (await getPricing(opts.clinicId)).assessmentFeeCents;
  if (fee <= 0) return null;
  const insurance = await getInsuranceDiscount(opts.patientId);
  return createChargeInvoice({
    clinicId: opts.clinicId, patientId: opts.patientId, userId: opts.userId, arrangement: "PAYG",
    description: "Assessment", unitPriceCents: fee, discountPercent: insurance.percent, kind: "ASSESSMENT", notes: discountNote(insurance),
  });
}

/**
 * Each assessment is billed once at the flat fee. A new patient was already billed at registration, so that charge is
 * attached to their first assessment; otherwise (a returning patient) it is billed when the assessment is created.
 */
export async function ensureAssessmentInvoice(opts: { clinicId: string; patientId: string; assessmentId: string; userId?: string | null }) {
  if (await db.invoice.findFirst({ where: { assessmentId: opts.assessmentId }, select: { id: true } })) return null;
  const waiting = await db.invoice.findFirst({
    where: { patientId: opts.patientId, kind: "ASSESSMENT", assessmentId: null, status: { not: "CANCELLED" } },
    orderBy: { createdAt: "asc" }, select: { id: true },
  });
  if (waiting) return db.invoice.update({ where: { id: waiting.id }, data: { assessmentId: opts.assessmentId } });
  const fee = (await getPricing(opts.clinicId)).assessmentFeeCents;
  if (fee <= 0) return null;
  const insurance = await getInsuranceDiscount(opts.patientId);
  return createChargeInvoice({
    clinicId: opts.clinicId, patientId: opts.patientId, userId: opts.userId, arrangement: "PAYG",
    description: "Assessment", unitPriceCents: fee, discountPercent: insurance.percent,
    kind: "ASSESSMENT", assessmentId: opts.assessmentId, notes: discountNote(insurance),
  });
}

/** A new pay-as-you-go patient is billed for their first session as soon as the assessment is completed. */
export async function billFirstSessionAfterAssessment(opts: { clinicId: string; patientId: string; userId?: string | null }) {
  const patient = await db.patient.findUnique({ where: { id: opts.patientId }, select: { paymentArrangement: true } });
  if (patient?.paymentArrangement !== "PAYG") return null;
  if (await db.invoice.findFirst({ where: { patientId: opts.patientId, kind: "SESSION", status: { not: "CANCELLED" } }, select: { id: true } })) return null;
  const q = await quotePrices(opts.clinicId, opts.patientId);
  if (q.session.listCents <= 0) return null;
  return createChargeInvoice({
    clinicId: opts.clinicId, patientId: opts.patientId, userId: opts.userId, arrangement: "PAYG",
    description: "Therapy session", unitPriceCents: q.session.listCents, discountPercent: q.insurance.percent,
    kind: "SESSION", notes: discountNote(q.insurance),
  });
}

/** Attaches a session charge that was billed ahead of the session (see above) to the session now created for it. */
export async function adoptWaitingSessionInvoice(sessionId: string) {
  const s = await db.therapySession.findUnique({ where: { id: sessionId }, select: { id: true, date: true, patientId: true, diagnosisId: true } });
  if (!s) return null;
  const waiting = await db.invoice.findFirst({
    where: { patientId: s.patientId, kind: "SESSION", sessionId: null, status: { not: "CANCELLED" } },
    orderBy: { createdAt: "asc" }, select: { id: true },
  });
  if (!waiting) return null;
  return db.invoice.update({
    where: { id: waiting.id },
    data: { sessionId: s.id, diagnosisId: s.diagnosisId, items: { updateMany: { where: {}, data: { description: `Therapy session — ${new Date(s.date).toISOString().slice(0, 10)}` } } } },
  });
}

/** A session that is cancelled was not delivered: its unpaid charge is cancelled and its triage is discarded. */
export async function undoSessionBilling(sessionId: string) {
  const invoices = await db.invoice.findMany({ where: { sessionId, status: { not: "CANCELLED" } }, include: { payments: { select: { id: true } } } });
  let kept = false;
  for (const i of invoices) {
    if (i.payments.length > 0 || i.paidCents > 0) { kept = true; continue; } // money was taken: staff refund it from Billing
    await db.invoice.update({ where: { id: i.id }, data: { status: "CANCELLED" } });
  }
  await db.$transaction([
    db.sessionVital.deleteMany({ where: { sessionId } }),
    db.therapySession.update({ where: { id: sessionId }, data: { painLevel: null, painLevelEnd: null } }),
  ]);
  return { billingKept: kept };
}

/**
 * Pay-as-you-go sessions are billed once the patient's triage is taken (or, failing that, when the session starts
 * or completes). Package patients are covered by their package and get no session invoice.
 */
export async function ensureSessionInvoice(opts: { clinicId: string; sessionId: string; userId?: string | null }) {
  const session = await db.therapySession.findUnique({
    where: { id: opts.sessionId },
    select: { id: true, date: true, patientId: true, diagnosisId: true, patient: { select: { paymentArrangement: true, isSessionClient: true } } },
  });
  if (!session || session.patient.paymentArrangement !== "PAYG") return null;
  if (await db.invoice.findFirst({ where: { sessionId: session.id }, select: { id: true } })) return null;
  if (await adoptWaitingSessionInvoice(session.id)) return null;
  const q = await quotePrices(opts.clinicId, session.patientId);
  const priceCents = (session.patient.isSessionClient && q.pricing.walkInPriceCents) || q.session.listCents;
  if (priceCents <= 0) return null;
  return createChargeInvoice({
    clinicId: opts.clinicId, patientId: session.patientId, diagnosisId: session.diagnosisId, userId: opts.userId,
    arrangement: "PAYG", description: `Therapy session — ${new Date(session.date).toISOString().slice(0, 10)}`,
    unitPriceCents: priceCents, discountPercent: q.insurance.percent, kind: "SESSION", sessionId: session.id,
    notes: q.insurance.providerName ? `Insurance discount: ${q.insurance.providerName} (${q.insurance.percent}%)` : undefined,
  });
}

export type Payment = { state: "OWING" | "PAID" | "COVERED"; balanceCents: number; invoiceId: string | null };

const owes = (i: { status: string; totalCents: number; paidCents: number }) =>
  i.status !== "CANCELLED" && i.status !== "DRAFT" ? Math.max(0, i.totalCents - i.paidCents) : 0;

/** What is owed for each assessment / session id, from the invoices linked to them. Nothing is returned for ids with no charge. */
export async function paymentFor(clinicId: string, ids: { sessions?: string[]; assessments?: string[] }) {
  const sessions = ids.sessions ?? [], assessments = ids.assessments ?? [];
  const map = new Map<string, Payment>();
  if (!sessions.length && !assessments.length) return map;
  const invoices = await db.invoice.findMany({
    where: { clinicId, status: { not: "CANCELLED" }, OR: [{ sessionId: { in: sessions } }, { assessmentId: { in: assessments } }] },
    select: { id: true, sessionId: true, assessmentId: true, status: true, totalCents: true, paidCents: true },
  });
  for (const i of invoices) {
    const key = i.sessionId ?? i.assessmentId;
    if (!key) continue;
    const balanceCents = owes(i);
    map.set(key, { state: balanceCents > 0 ? "OWING" : "PAID", balanceCents, invoiceId: i.id });
  }
  return map;
}

/** Adds `payment` to each session: what is owed, or COVERED for a package patient with no charge of their own. */
export async function withSessionPayment<T extends { id: string }>(clinicId: string, sessions: T[], arrangementOf: (s: T) => string | null | undefined) {
  const pay = await paymentFor(clinicId, { sessions: sessions.map((s) => s.id) });
  return sessions.map((s) => ({
    ...s,
    payment: pay.get(s.id) ?? (arrangementOf(s) === "PACKAGE" ? ({ state: "COVERED", balanceCents: 0, invoiceId: null } as Payment) : null),
  }));
}

/** What a patient owes from registration: the registration fee plus the assessment billed with it, before it has started. */
export async function registrationPayments(clinicId: string, patientIds: string[]) {
  const map = new Map<string, Payment>();
  if (!patientIds.length) return map;
  const invoices = await db.invoice.findMany({
    where: {
      clinicId, patientId: { in: patientIds }, status: { not: "CANCELLED" },
      OR: [{ kind: "REGISTRATION" }, { kind: "ASSESSMENT", assessmentId: null }],
    },
    select: { id: true, patientId: true, status: true, totalCents: true, paidCents: true },
  });
  for (const i of invoices) {
    const balanceCents = owes(i);
    const held = map.get(i.patientId);
    const total = (held?.balanceCents ?? 0) + balanceCents;
    map.set(i.patientId, { state: total > 0 ? "OWING" : "PAID", balanceCents: total, invoiceId: (balanceCents > 0 && !held?.invoiceId) ? i.id : held?.invoiceId ?? i.id });
  }
  return map;
}
