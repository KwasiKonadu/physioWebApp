"use client";
// Vital types the clinic has added itself, shared by assessments, sessions and triage.
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";

export function useVitalTypes() {
  return useQuery({
    queryKey: ["vital-types"],
    queryFn: () => apiFetch<{ items: { name: string; unit: string | null }[] }>("/api/assessments/vital-types"),
  }).data?.items ?? [];
}
