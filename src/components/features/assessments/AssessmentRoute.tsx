"use client";
// Route wrapper for a single assessment: /assessments/[id] (open / continue) and /assessments/new (start).
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import AssessmentForm, { type AssessmentFormTarget } from "./AssessmentForm";

export default function AssessmentRoute({ id }: { id?: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  // read through the router: window.location still shows the previous page while this one first renders
  const params = useSearchParams();
  const [target, setTarget] = useState<AssessmentFormTarget>(() =>
    id ? { assessmentId: id } : { patientId: params.get("patientId") || undefined },
  );

  // opened from a diagnosis row → go back to the diagnoses tab
  const [fromDiagnosis] = useState(() => params.has("diagnosis"));
  const toList = () => router.push(fromDiagnosis ? "/assessments?tab=diagnoses" : "/assessments");

  return (
    <AssessmentForm
      target={target}
      // a new assessment becomes a draft once saved: show its own URL without remounting the form
      onTargetChange={(t) => {
        setTarget(t);
        if (t.assessmentId) window.history.replaceState(null, "", `/assessments/${t.assessmentId}`);
      }}
      onDone={() => {
        void qc.invalidateQueries({ queryKey: ["assessments"] });
        void qc.invalidateQueries({ queryKey: ["patients"] });
        void qc.invalidateQueries({ queryKey: ["dashboard"] });
      }}
      onBack={() => {
        void qc.invalidateQueries({ queryKey: ["assessments"] });
        toList();
      }}
    />
  );
}
