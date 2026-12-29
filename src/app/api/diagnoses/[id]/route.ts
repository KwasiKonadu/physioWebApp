// ============ /api/diagnoses/[id]: detail + revise (in place, with history) ============
import { z } from "zod";
import {
  db, route, json, parseBody, ApiError, audit,
  requirePermission, parseJson,
} from "@/server/api-exports";
import { PERMS, DIAGNOSIS_CATEGORIES, SEVERITIES, SIDES } from "@/lib/constants";
import { str, resolveTherapistId, staffNames, patientSelect } from "../../assessments/_shared";

interface HistoryEntry {
  date: string; from: string; justification: string; by: string;
  /** the values the diagnosis held BEFORE this revision */
  previous?: { title: string; category: string; bodyPart: string | null; affectedSide: string | null; severity: string | null; explanation: string | null };
}

const dxPatchSchema = z.object({
  action: z.literal("revise"),
  title: z.string().min(2).optional(),
  category: z.string().optional(),
  bodyPart: z.string().nullish(),
  affectedSide: z.string().nullish(),
  severity: z.string().nullish(),
  explanation: z.string().nullish(),
  therapistId: z.string().optional(),
  justification: z.string().min(3, "A justification is required to revise a diagnosis"),
});

function validateEnumFields(b: { category?: string; severity?: string | null; affectedSide?: string | null }) {
  if (b.category !== undefined && !(DIAGNOSIS_CATEGORIES as readonly string[]).includes(b.category)) {
    throw new ApiError(400, `Invalid category — expected one of: ${DIAGNOSIS_CATEGORIES.join(", ")}`);
  }
  if (b.severity && !(SEVERITIES as readonly string[]).includes(b.severity)) {
    throw new ApiError(400, `Invalid severity — expected one of: ${SEVERITIES.join(", ")}`);
  }
  if (b.affectedSide && !(SIDES as readonly string[]).includes(b.affectedSide)) {
    throw new ApiError(400, `Invalid affected side — expected one of: ${SIDES.join(", ")}`);
  }
}

// GET /api/diagnoses/:id
export const GET = route(async (req, ctx) => {
  const auth = requirePermission(req, PERMS.clinicalView);
  const { id } = await ctx.params;
  const dx = await db.diagnosis.findFirst({
    where: { id, clinicId: auth.clinicId },
    include: { patient: patientSelect, assessment: { select: { id: true, status: true, assessmentDate: true } } },
  });
  if (!dx) throw new ApiError(404, "Diagnosis not found");
  const names = await staffNames(auth.clinicId, [dx.therapistId]);
  return json({ ...dx, therapistName: names.get(dx.therapistId) || null });
});

// PATCH /api/diagnoses/:id
// - action "revise": edit the diagnosis in place and record the previous values in its history (justification required).
//   The plan, sessions, reviews and counters stay attached because the record keeps its id.
export const PATCH = route(async (req, ctx) => {
  const { id } = await ctx.params;
  const auth = requirePermission(req, PERMS.clinicalManage);
  const b = await parseBody(req, dxPatchSchema);

  const old = await db.diagnosis.findFirst({
    where: { id, clinicId: auth.clinicId },
    include: { patient: patientSelect },
  });
  if (!old) throw new ApiError(404, "Diagnosis not found");
  validateEnumFields(b);

  const history = parseJson<HistoryEntry[]>(old.changeHistory, []);

  const snapshot = {
    title: old.title, category: old.category, bodyPart: old.bodyPart, affectedSide: old.affectedSide,
    severity: old.severity, explanation: old.explanation,
  };

  if (old.status === "DISCHARGED" || old.status === "DISCONTINUED") {
    throw new ApiError(409, "This diagnosis is closed — it can no longer be revised");
  }
  const justification = b.justification.trim();
  const therapistId = b.therapistId
    ? await resolveTherapistId(auth.clinicId, b.therapistId, auth.userId)
    : old.therapistId;

  const updated = await db.diagnosis.update({
    where: { id },
    data: {
      title: b.title !== undefined ? b.title.trim() : old.title,
      category: b.category !== undefined ? b.category : old.category,
      bodyPart: b.bodyPart !== undefined ? str(b.bodyPart) : old.bodyPart,
      affectedSide: b.affectedSide !== undefined ? str(b.affectedSide) : old.affectedSide,
      severity: b.severity !== undefined ? str(b.severity) : old.severity,
      explanation: b.explanation !== undefined ? str(b.explanation) : old.explanation,
      therapistId,
      // a new title rewrites the whole case, so the earlier split no longer applies
      ...(b.title !== undefined && b.title.trim() !== old.title ? { conditions: "[]" } : {}),
      changeHistory: JSON.stringify([
        ...history,
        { date: new Date().toISOString(), from: old.title, justification, by: auth.name, previous: snapshot },
      ] satisfies HistoryEntry[]),
    },
  });

  await audit({
    clinicId: auth.clinicId, userId: auth.userId, userName: auth.name,
    action: "DIAGNOSIS_REVISED", entityType: "Diagnosis", entityId: id,
    reason: justification,
    previousValues: snapshot,
    newValues: { title: updated.title, category: updated.category, severity: updated.severity },
  });

  const names = await staffNames(auth.clinicId, [updated.therapistId]);
  return json({ ...updated, patient: old.patient, therapistName: names.get(updated.therapistId) || null });
});

// DELETE is intentionally not allowed — diagnoses are revised in place via PATCH action "revise"
export const DELETE = route(async () => {
  throw new ApiError(405, "Diagnosis records cannot be deleted. Revise the diagnosis instead to preserve the clinical audit trail.");
});
