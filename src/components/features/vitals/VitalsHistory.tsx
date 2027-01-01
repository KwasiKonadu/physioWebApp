"use client";
// Readings taken for a patient from the directory or quick actions; nothing when there are none.
import { SectionCard } from "@/components/molecules/section-card";
import { formatDateTime } from "@/lib/format";
import { VITAL_PURPOSES } from "@/lib/vital-purposes";
import { usePatientVitals } from "./hooks";

export function VitalsHistory({ patientId }: { patientId: string }) {
  const items = usePatientVitals(patientId).data?.items ?? [];
  if (!items.length) return null;
  return (
    <SectionCard title="Vital signs taken" icon="HeartPulse">
      <ul className="max-h-80 divide-y overflow-y-auto">
        {items.map((i) => (
          <li key={i.id} className="space-y-0.5 py-2.5 first:pt-0 last:pb-0">
            <p className="text-sm font-medium">
              {formatDateTime(i.takenAt)} · {VITAL_PURPOSES.find((p) => p.value === i.purpose)?.label ?? i.purpose}
              {i.takenByName ? <span className="font-normal text-muted-foreground"> · {i.takenByName}</span> : null}
            </p>
            <p className="text-sm text-muted-foreground">
              {[i.painLevel !== null ? `Pain ${i.painLevel}/10` : null, ...i.vitals.map((v) => `${v.name} ${v.value}${v.unit ? ` ${v.unit}` : ""}`)].filter(Boolean).join(" · ")}
            </p>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
