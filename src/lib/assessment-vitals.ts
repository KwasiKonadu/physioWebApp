// Assessment vital signs, shared by client and server. The standard ones have their own column;
// any other a clinician adds is kept in `extraVitals`.
export const STANDARD_VITALS = [
  { key: "bloodPressure", name: "Blood pressure", unit: "mmHg", hint: "e.g. 120/80", numeric: false },
  { key: "heartRate", name: "Heart rate", unit: "bpm", hint: "e.g. 72", numeric: true },
  { key: "respiratoryRate", name: "Respiratory rate", unit: "breaths/min", hint: "e.g. 16", numeric: true },
  { key: "temperature", name: "Temperature", unit: "°C", hint: "e.g. 36.8", numeric: true },
  { key: "oxygenSaturation", name: "SpO₂", unit: "%", hint: "e.g. 98", numeric: true },
  { key: "weightKg", name: "Weight", unit: "kg", hint: "e.g. 70", numeric: true },
  { key: "heightCm", name: "Height", unit: "cm", hint: "e.g. 170", numeric: true },
] as const;

export interface ExtraVital { name: string; value: string; unit: string | null }

export type VitalValues = Partial<Record<(typeof STANDARD_VITALS)[number]["key"], string | number | null>> & {
  extraVitals?: ExtraVital[] | string | null;
};

export function parseExtraVitals(raw: ExtraVital[] | string | null | undefined): ExtraVital[] {
  if (Array.isArray(raw)) return raw;
  try {
    const list: unknown = JSON.parse(raw || "[]");
    return Array.isArray(list) ? (list as ExtraVital[]) : [];
  } catch {
    return [];
  }
}

/** Every reading taken, as name and value with its unit. */
export function recordedVitals(v: VitalValues): { name: string; text: string }[] {
  const text = (value: string | number, unit: string | null) => (unit ? `${value} ${unit}` : String(value));
  return [
    ...STANDARD_VITALS.flatMap((s) => {
      const value = String(v[s.key] ?? "").trim();
      return value ? [{ name: s.name as string, text: text(value, s.unit) }] : [];
    }),
    ...parseExtraVitals(v.extraVitals).filter((x) => x.value.trim()).map((x) => ({ name: x.name, text: text(x.value, x.unit) })),
  ];
}
