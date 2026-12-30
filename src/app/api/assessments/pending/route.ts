// ============ GET /api/assessments/pending — the assessment to-do list ============
// One list of everyone whose assessment is not finished, longest waiting first:
//   AWAITING — registered patient with no assessment started
//   DRAFT    — assessment saved but not completed (no diagnosis until it is)
// ?stage=AWAITING|DRAFT&search&page&pageSize
import { Prisma } from "@prisma/client";
import { db, route, json, getQuery, getQueryInt, tokenizedSearchAnd, requirePermission } from "@/server/api-exports";
import { PERMS } from "@/lib/constants";
import { staffNames, patientSelect } from "../_shared";
import { paymentFor, registrationPayments } from "@/server/services/pricing";

export const GET = route(async (req) => {
  const auth = requirePermission(req, PERMS.clinicalView);
  const stage = getQuery(req, "stage");
  const search = getQuery(req, "search");
  const page = Math.max(1, getQueryInt(req, "page", 1));
  const pageSize = Math.min(100, Math.max(1, getQueryInt(req, "pageSize", 10)));

  const patientMatch = (t: string): Prisma.PatientWhereInput[] => [
    { firstName: { contains: t, mode: "insensitive" } },
    { middleName: { contains: t, mode: "insensitive" } },
    { lastName: { contains: t, mode: "insensitive" } },
    { patientCode: { contains: t, mode: "insensitive" } },
  ];
  const awaitingBase: Prisma.PatientWhereInput = {
    clinicId: auth.clinicId, isSessionClient: false, currentStatus: "AWAITING_ASSESSMENT", assessments: { none: { status: "DRAFT" } },
  };
  const draftBase: Prisma.AssessmentWhereInput = { clinicId: auth.clinicId, status: "DRAFT" };
  const awaitingWhere: Prisma.PatientWhereInput = { ...awaitingBase, ...(search ? { AND: tokenizedSearchAnd(search, patientMatch) } : {}) };
  const draftWhere: Prisma.AssessmentWhereInput = {
    ...draftBase,
    ...(search ? { AND: tokenizedSearchAnd(search, (t) => [{ patient: { OR: patientMatch(t) } }, { primaryComplaint: { contains: t, mode: "insensitive" } }]) } : {}),
  };
  const wantAwaiting = stage !== "DRAFT";
  const wantDrafts = stage !== "AWAITING";
  // the two sources are merged by date, so each only needs to supply rows up to the end of the requested page
  const take = page * pageSize;

  const [patients, drafts, awaitingMatches, draftMatches, awaitingAll, draftAll] = await Promise.all([
    wantAwaiting ? db.patient.findMany({ where: awaitingWhere, orderBy: { createdAt: "asc" }, take, select: { id: true, patientCode: true, firstName: true, middleName: true, lastName: true, createdAt: true } }) : [],
    wantDrafts ? db.assessment.findMany({ where: draftWhere, orderBy: { createdAt: "asc" }, take, select: { id: true, createdAt: true, therapistId: true, primaryComplaint: true, correctedFromId: true, awaitingMedical: true, patient: patientSelect } }) : [],
    wantAwaiting ? db.patient.count({ where: awaitingWhere }) : 0,
    wantDrafts ? db.assessment.count({ where: draftWhere }) : 0,
    db.patient.count({ where: awaitingBase }),
    db.assessment.count({ where: draftBase }),
  ]);
  const names = await staffNames(auth.clinicId, drafts.map((d) => d.therapistId));

  const [assessmentPay, registrationPay] = await Promise.all([
    paymentFor(auth.clinicId, { assessments: drafts.map((d) => d.id) }),
    registrationPayments(auth.clinicId, patients.map((p) => p.id)),
  ]);

  const items = [
    ...patients.map((p) => ({
      stage: "AWAITING" as const, since: p.createdAt, assessmentId: null as string | null,
      patient: { id: p.id, patientCode: p.patientCode, firstName: p.firstName, middleName: p.middleName, lastName: p.lastName },
      therapistName: null as string | null, complaint: null as string | null, correction: false, awaitingMedical: false,
      // nothing to assess yet, so what may be owing is the registration fee
      payment: registrationPay.get(p.id) ?? null,
    })),
    ...drafts.map((d) => ({
      stage: "DRAFT" as const, since: d.createdAt, assessmentId: d.id as string | null,
      patient: d.patient,
      therapistName: names.get(d.therapistId) || null, complaint: d.primaryComplaint, correction: !!d.correctedFromId, awaitingMedical: d.awaitingMedical,
      payment: assessmentPay.get(d.id) ?? null,
    })),
  ]
    .sort((a, b) => a.since.getTime() - b.since.getTime())
    .slice((page - 1) * pageSize, page * pageSize);

  return json({ items, total: awaitingMatches + draftMatches, page, pageSize, stats: { awaiting: awaitingAll, drafts: draftAll } });
});
