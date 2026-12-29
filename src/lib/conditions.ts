// A case can cover several diagnoses, treated under one plan and in the same sessions.

export interface Condition {
  title: string; category: string; bodyPart?: string | null; affectedSide?: string | null; severity?: string | null; explanation?: string | null;
}

export function parseConditions(raw: string | null | undefined): Condition[] {
  try {
    const v = JSON.parse(raw || "[]");
    return Array.isArray(v) ? (v as Condition[]) : [];
  } catch {
    return [];
  }
}

const SEVERITY_ORDER = ["MILD", "MODERATE", "SEVERE"];

/** The case record that stands for these diagnoses together. */
export function combineConditions(list: Condition[]) {
  const unique = (values: (string | null | undefined)[]) => [...new Set(values.filter((v): v is string => !!v))];
  const sides = unique(list.map((c) => c.affectedSide)).filter((s) => s !== "N/A");
  return {
    title: list.map((c) => c.title).join("; "),
    category: list[0].category,
    bodyPart: unique(list.map((c) => c.bodyPart)).join("; ") || null,
    affectedSide: sides.length > 1 ? "BILATERAL" : sides[0] ?? list[0].affectedSide ?? null,
    severity: SEVERITY_ORDER.filter((s) => list.some((c) => c.severity === s)).pop() ?? null,
    explanation: list.length > 1
      ? list.filter((c) => c.explanation).map((c) => `${c.title}\n${c.explanation}`).join("\n\n") || null
      : list[0].explanation ?? null,
    conditions: JSON.stringify(list.length > 1 ? list : []),
  };
}
