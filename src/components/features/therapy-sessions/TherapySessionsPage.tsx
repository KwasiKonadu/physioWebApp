"use client";
// FEATURE: Therapy Sessions — list + filters + stats + new-session dialog + documentation view
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useUIStore, type NavigateOpts } from "@/stores/app-store";
import { SessionsList } from "./SessionsList";

// ---- Page root: list ↔ documentation view ----
export default function TherapySessionsPage() {
  const router = useRouter();
  const [diagnosisFilter, setDiagnosisFilter] = useState<string | null>(null);
  const [preset, setPreset] = useState<{ patientId: string; diagnosisId: string } | null>(null);
  const clearOpts = useUIStore((s) => s.clearOpts);

  // Consume navOpts (sessionId / diagnosisId) via a store subscription so cross-module
  // navigation links open the right view; appointmentId opts are left for the
  // appointments module.
  useEffect(() => {
    const consume = (opts: NavigateOpts | null) => {
      if (!opts) return;
      if (opts.sessionId) router.push(`/therapy-sessions/${opts.sessionId}`);
      else if (opts.diagnosisId) {
        setDiagnosisFilter(opts.diagnosisId);
        if (opts.focusTab === "new" && opts.patientId) setPreset({ patientId: opts.patientId, diagnosisId: opts.diagnosisId });
      }
      else return;
      clearOpts();
    };
    consume(useUIStore.getState().navOpts);
    return useUIStore.subscribe((s, prev) => {
      if (s.navOpts !== prev.navOpts) consume(s.navOpts);
    });
  }, [clearOpts, router]);

  return (
    <SessionsList
      onOpen={(id, opts) => router.push(`/therapy-sessions/${id}${opts?.start ? "?start=1" : ""}`)}
      diagnosisFilter={diagnosisFilter}
      preset={preset}
      onPresetDone={() => setPreset(null)}
      onClearDiagnosisFilter={() => setDiagnosisFilter(null)}
    />
  );
}
