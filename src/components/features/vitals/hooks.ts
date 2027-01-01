"use client";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import { PERMS } from "@/lib/constants";
import type { ExtraVital } from "@/lib/assessment-vitals";
import type { VitalPurpose } from "@/lib/vital-purposes";
import { hasPermission, useAuthStore } from "@/stores/app-store";

export interface VitalRecord {
  id: string; purpose: VitalPurpose; sessionId: string | null; painLevel: number | null; vitals: ExtraVital[];
  takenAt: string; takenByName: string | null;
}

export function usePatientVitals(patientId: string | null | undefined) {
  return useQuery({
    queryKey: ["patient-vitals", patientId],
    enabled: !!patientId,
    queryFn: () => apiFetch<{ items: VitalRecord[]; sessions: { id: string; date: string; title: string }[]; admitted: boolean }>(`/api/patient-vitals?patientId=${patientId}`),
  });
}

/** Clinical staff and the front desk may take readings. */
export function useCanRecordVitals() {
  const user = useAuthStore((s) => s.user);
  return hasPermission(user, PERMS.clinicalManage) || hasPermission(user, PERMS.patientsManage);
}
