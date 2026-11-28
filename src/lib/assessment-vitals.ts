// The vital signs an assessment must record before it can be completed (shared by client and server).
export const REQUIRED_VITALS = [
  { key: "bloodPressure", label: "Blood pressure" },
  { key: "heartRate", label: "Heart rate" },
  { key: "respiratoryRate", label: "Respiratory rate" },
  { key: "temperature", label: "Temperature" },
  { key: "oxygenSaturation", label: "SpO₂" },
  { key: "weightKg", label: "Weight" },
  { key: "heightCm", label: "Height" },
] as const;

/** Labels of the vital signs still empty. */
export function missingVitals(v: Partial<Record<(typeof REQUIRED_VITALS)[number]["key"], string | number | null>>): string[] {
  return REQUIRED_VITALS.filter(({ key }) => String(v[key] ?? "").trim() === "").map((x) => x.label);
}
