import { hasFinding, partsIn, type BodyFinding } from "@/lib/body-findings";

/** The unresolved findings this case covers; all of them when its diagnoses name no particular area. */
export function findingsForCase(findings: BodyFinding[], caseBodyPart: string | null | undefined) {
  const open = findings.filter((f) => hasFinding(f) && !f.resolved);
  const named = new Set((caseBodyPart ?? "").split("; ").flatMap((label) => (label ? partsIn(label, open) : [])));
  return named.size ? open.filter((f) => named.has(f.part)) : open;
}
