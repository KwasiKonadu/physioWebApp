"use client";
// Vital signs of an assessment. A reading taken today for the assessment is filled in ready.
import { useEffect, useRef, useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { isToday } from "date-fns";
import { SectionCard } from "@/components/molecules/section-card";
import { STANDARD_VITALS } from "@/lib/assessment-vitals";
import { formatDateTime } from "@/lib/format";
import { usePatientVitals } from "../vitals/hooks";
import { VitalFields, type VitalRow } from "../vitals/VitalFields";
import type { FormValues } from "./assessment-form-model";

export function VitalsStep({ form, required, patientId }: { form: UseFormReturn<FormValues>; required: boolean; patientId?: string | null }) {
  const values = form.watch();
  const standard = (name: string) => STANDARD_VITALS.find((s) => s.name === name);
  // the fields on the form, in the order picked: those with a reading, plus any just added and still empty
  const [picked, setPicked] = useState<{ name: string; unit: string | null }[]>([]);
  const filledIn = [
    ...STANDARD_VITALS.filter((s) => values[s.key]).map((s) => ({ name: s.name as string, unit: s.unit as string })),
    ...values.extraVitals,
  ];
  const rows: VitalRow[] = [...picked, ...filledIn.filter((f) => !picked.some((p) => p.name === f.name))].map(({ name, unit }) => {
    const s = standard(name);
    return { name, unit, value: s ? values[s.key] : values.extraVitals.find((x) => x.name === name)?.value ?? "" };
  });

  const write = (next: VitalRow[]) => {
    for (const s of STANDARD_VITALS) {
      const value = next.find((r) => r.name === s.name)?.value ?? "";
      if (value !== form.getValues(s.key)) form.setValue(s.key, value, { shouldDirty: true });
    }
    form.setValue("extraVitals", next.filter((r) => r.value && !standard(r.name)), { shouldDirty: true });
  };
  const change = (next: VitalRow[]) => {
    setPicked(next.map(({ name, unit }) => ({ name, unit })));
    write(next);
  };

  const record = usePatientVitals(required ? patientId : null).data?.items.find((i) => i.purpose === "ASSESSMENT" && isToday(new Date(i.takenAt)));
  const filled = useRef(false);
  useEffect(() => {
    if (!record || filled.current) return;
    filled.current = true;
    // never over something already entered
    if (!rows.some((r) => r.value)) write(record.vitals);
  });

  return (
    <SectionCard title="Vital signs" description={required ? "Record at least one to complete the assessment" : "Correct the readings taken at the assessment"} icon="HeartPulse">
      {record ? (
        <p className="mb-3 rounded-lg border border-navy-200 bg-navy-50 px-3 py-2 text-xs text-navy-900">
          Taken {formatDateTime(record.takenAt)}{record.takenByName ? ` by ${record.takenByName}` : ""} for this assessment.
        </p>
      ) : null}
      <VitalFields rows={rows} onChange={change} className="lg:grid-cols-3" />
    </SectionCard>
  );
}
