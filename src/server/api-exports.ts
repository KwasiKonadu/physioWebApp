// ============ Server barrel: one import for all backend helpers ============
export { db } from "@/lib/db";
export { ApiError, json, route, parseBody, getQuery, getQueryInt, audit, notify, getSetting, setSetting, parseJson } from "@/server/api";
export { requireAuth, requirePermission, can, hashPassword } from "@/server/auth";
export {
  nextPatientCode, nextClientCode, nextStaffCode, nextInvoiceNumber, nextClaimNumber, nextSaleNumber,
  findTherapistConflict, deductPackageForSession, completeTherapySessionTx,
  recalcInvoiceStatus, syncPatientStatus, transferPatientTherapist, assertTherapist, completeProgressReviewTx, completeDischargeTx,
  patientTokenOR, patientSearchAnd, tokenizedSearchAnd,
} from "@/server/services/shared";
