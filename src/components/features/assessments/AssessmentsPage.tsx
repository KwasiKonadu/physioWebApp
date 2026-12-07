"use client";
// ============ AssessmentsPage: clinical assessments + diagnoses module (default export) ============
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { PERMS } from "@/lib/constants";
import { useAuthStore, useUIStore, hasPermission } from "@/stores/app-store";
import type { AssessmentFormTarget } from "./AssessmentForm";
import { AssessmentsList } from "./AssessmentsList";
import DiagnosesTab from "./DiagnosesTab";
import { TriageTab } from "./TriageTab";

export default function AssessmentsPage() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const canManage = hasPermission(user, PERMS.clinicalManage);
  const navOpts = useUIStore((s) => s.navOpts);
  const clearOpts = useUIStore((s) => s.clearOpts);

  // the tab (switched from the top bar) lives in the URL
  const tab = useSearchParams().get("tab");

  // consume navigation options (e.g. patients page → make an assessment for a patient)
  useEffect(() => {
    if (!navOpts) return;
    // one-shot navigation hint from another page: open the form, then clear it
    if (navOpts.assessmentId) {
      router.push(`/assessments/${navOpts.assessmentId}`);
    } else if (navOpts.newAssessment || navOpts.patientId) {
      router.push(navOpts.patientId ? `/assessments/new?patientId=${navOpts.patientId}` : "/assessments/new");
    }
    clearOpts();
  }, [navOpts, clearOpts, router]);

  // open an existing assessment, or start a new one (own URLs: /assessments/[id], /assessments/new)
  const openForm = (target: AssessmentFormTarget) => {
    if (target.assessmentId) {
      router.push(`/assessments/${target.assessmentId}`);
      return;
    }
    const q = new URLSearchParams();
    if (target.patientId) q.set("patientId", target.patientId);
    const qs = q.toString();
    router.push(qs ? `/assessments/new?${qs}` : "/assessments/new");
  };

  if (tab === "triage") return <TriageTab canManage={canManage} />;
  return tab === "diagnoses" ? <DiagnosesTab /> : <AssessmentsList canManage={canManage} onOpen={openForm} />;
}
