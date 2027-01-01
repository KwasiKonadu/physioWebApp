"use client";
// FEATURE: Treatment plan form wizard — create / edit draft / revise (objectives → interventions → schedule → precautions → review)
import { parseConditions } from "@/lib/conditions";
import { currentByPart, type BodyRecord } from "@/lib/body-findings";
import { objectiveTotals, type TotalSource } from "./plan-sessions";
import { findingsForCase } from "./plan-case-findings";
import { scheduleUnit, periodName } from "@/lib/schedule";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

import { PageBreadcrumb } from "@/components/molecules/page-breadcrumb";
import { PageHeader } from "@/components/molecules/page-header";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PatientSearchSelect } from "../assessments/PatientSearchSelect";
import type { PatientLite } from "../assessments/assessments-api";
import { apiFetch } from "@/lib/api-client";
import { setNavGuard, useUIStore } from "@/stores/app-store";
import type { Crumb } from "@/components/molecules/page-breadcrumb";
import { StatusBadge } from "@/components/atoms/status-badge";
import { AtomIcon } from "@/components/atoms/icon";
import { EmptyStateCompact } from "@/components/molecules/empty-state";
import { fullName, initials, ymd } from "@/lib/format";
import { plansApi, fetchPatientDiagnoses, searchPatients } from "./plan-api";
import type { TreatmentPlanDto } from "./types";
import { buildSchema, FormValues, emptyObjective, emptyIntervention, expectedEndDate, intOrNull, dateOrNull } from "./plan-form-schema";
import { ObjectivesStep, InterventionsStep, ScheduleStep, PrecautionsStep, ReviewStep } from "./PlanFormSteps";
import { Field } from "@/components/molecules/field";
import { celebrate } from "@/components/ui/success-popup";

// ---------- main ----------
export function PlanForm({
  mode, sourcePlanId, preselectPatientId, preselectDiagnosisId, onDone, onCancel, title, subtitle, trail,
}: {
  /** breadcrumb items leading to this page */
  trail: Crumb[];
  title: string;
  subtitle?: string;
  mode: "create" | "edit" | "revise";
  sourcePlanId?: string | null;
  preselectPatientId?: string;
  preselectDiagnosisId?: string;
  onDone: (plan: TreatmentPlanDto) => void;
  onCancel: () => void;
}) {
  const qc = useQueryClient();
  const navigate = useUIStore((s) => s.navigate);
  const schema = useMemo(() => buildSchema(mode), [mode]);

  // entry-step lookups
  const [patientSearch, setPatientSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedPatientId, setSelectedPatientId] = useState<string>(preselectPatientId || "");
  const [pickedPatient, setPickedPatient] = useState<PatientLite | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const pendingLeave = useRef<(() => void) | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(patientSearch.trim()), 350);
    return () => clearTimeout(t);
  }, [patientSearch]);

  const patientsQuery = useQuery({
    queryKey: ["plans", "patient-search", debouncedSearch],
    queryFn: () => searchPatients(debouncedSearch),
    // only list patients that match what was typed — never the whole directory
    enabled: mode === "create" && debouncedSearch.trim().length > 0,
  });
  const patientInfoQ = useQuery({
    queryKey: ["plans", "patient-info", selectedPatientId],
    queryFn: async () => {
      const res = await apiFetch<Record<string, unknown>>(`/api/patients/${selectedPatientId}?view=summary`);
      return (res?.patient ?? res) as { firstName?: string; lastName?: string; middleName?: string | null; patientCode?: string };
    },
    enabled: mode === "create" && !!selectedPatientId && !pickedPatient,
  });
  const diagnosesQuery = useQuery({
    queryKey: ["plans", "patient-diagnoses", selectedPatientId],
    queryFn: () => fetchPatientDiagnoses(selectedPatientId),
    enabled: mode === "create" && !!selectedPatientId,
  });

  const sourceQuery = useQuery({
    queryKey: ["plans", "detail", sourcePlanId],
    queryFn: () => plansApi.detail(sourcePlanId as string),
    enabled: (mode === "edit" || mode === "revise") && !!sourcePlanId,
  });

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      diagnosisId: "",
      objectives: [{ ...emptyObjective }],
      interventions: [],
      sessionsPerWeek: "", scheduleUnit: "WEEK", expectedTotalSessions: "", totalSource: "longest", sessionDurationMin: "",
      startDate: "", endDate: "", reviewThresholdSessions: "",
      contraindications: "", restrictions: "", activitiesToAvoid: "",
      specialPrecautions: "", patientRecommendations: "", referralInstructions: "",
      changeReason: "",
    },
  });
  const { fields: objectiveFields, append: appendObjective, remove: removeObjective } = useFieldArray({ control: form.control, name: "objectives" });
  const { fields: interventionFields, append: appendIntervention, remove: removeIntervention, replace: replaceInterventions } = useFieldArray({ control: form.control, name: "interventions" });

  const objectivesWatch = useWatch({ control: form.control, name: "objectives" });
  const interventionsWatch = useWatch({ control: form.control, name: "interventions" });
  const scheduleWatch = useWatch({
    control: form.control,
    name: ["sessionsPerWeek", "expectedTotalSessions", "sessionDurationMin", "startDate", "endDate", "scheduleUnit"] as never,
  });
  const [perWeekW, totalW, durationW, startW, endW, unitW] = scheduleWatch as [string, string, string, string, string, string];
  const diagnosisIdWatch = useWatch({ control: form.control, name: "diagnosisId" });

  const totalSource = useWatch({ control: form.control, name: "totalSource" });
  const totals = objectiveTotals(objectivesWatch);
  const fromObjectives = totalSource === "sum" ? totals.sum : totals.longest;
  const appliedTotal = useRef(0);
  const writeTotal = (n: number) => {
    appliedTotal.current = n;
    form.setValue("expectedTotalSessions", n ? String(n) : "", { shouldDirty: true });
    const [start, rate, total, per] = form.getValues(["startDate", "sessionsPerWeek", "expectedTotalSessions", "scheduleUnit"]);
    form.setValue("endDate", expectedEndDate(start, rate, total, per), { shouldDirty: true });
  };
  // the total follows the objectives until one is typed
  useEffect(() => {
    if (totalSource !== "manual" && fromObjectives !== appliedTotal.current) writeTotal(fromObjectives);
  });
  const applyObjectives = (source: "longest" | "sum") => {
    form.setValue("totalSource", source);
    writeTotal(source === "sum" ? totals.sum : totals.longest);
  };

  const hydratedRef = useRef(false);
  useEffect(() => {
    if (!sourceQuery.data || hydratedRef.current) return;
    const p = sourceQuery.data;
    const objectives = p.objectives.map((o) => ({
      description: o.description || "",
      target: o.target || "",
      timeline: o.timeline || "",
      priority: o.priority || "",
      condition: o.condition || "",
    }));
    const interventions = p.interventions.map((iv) => ({
      name: iv.name || "", targetArea: iv.targetArea || "", frequency: iv.frequency || "",
      duration: iv.duration || "", intensity: iv.intensity || "", instructions: iv.instructions || "", condition: iv.condition || "",
    }));
    // a saved total that matches the objectives keeps following them; any other was typed
    const saved = p.expectedTotalSessions;
    const totals = objectiveTotals(objectives);
    const totalSource: TotalSource = saved == null || saved === totals.longest ? "longest" : saved === totals.sum ? "sum" : "manual";
    // opening a plan must not change it
    appliedTotal.current = totalSource === "sum" ? totals.sum : totals.longest;
    form.reset({
      totalSource,
      diagnosisId: p.diagnosisId,
      objectives: objectives.length ? objectives : [{ ...emptyObjective }],
      interventions,
      sessionsPerWeek: p.sessionsPerWeek != null ? String(p.sessionsPerWeek) : "",
      scheduleUnit: scheduleUnit(p.scheduleUnit),
      expectedTotalSessions: p.expectedTotalSessions != null ? String(p.expectedTotalSessions) : "",
      sessionDurationMin: p.sessionDurationMin != null ? String(p.sessionDurationMin) : "",
      startDate: p.startDate ? ymd(new Date(p.startDate)) : "",
      endDate: p.endDate ? ymd(new Date(p.endDate)) : "",
      reviewThresholdSessions: String(p.reviewThresholdSessions ?? ""),
      contraindications: p.contraindications || "",
      restrictions: p.restrictions || "",
      activitiesToAvoid: p.activitiesToAvoid || "",
      specialPrecautions: p.specialPrecautions || "",
      patientRecommendations: p.patientRecommendations || "",
      referralInstructions: p.referralInstructions || "",
      changeReason: "",
    });
    hydratedRef.current = true;
  }, [sourceQuery.data, form]);

  // auto-pick the preselected diagnosis once its list arrives
  useEffect(() => {
    if (mode !== "create" || !preselectDiagnosisId || !diagnosesQuery.data) return;
    const exists = diagnosesQuery.data.some((e) => e.id === preselectDiagnosisId);
    if (exists && !form.getValues("diagnosisId")) {
      form.setValue("diagnosisId", preselectDiagnosisId, { shouldValidate: true });
    }
  }, [diagnosesQuery.data, preselectDiagnosisId, mode, form]);

  // ---------- wizard steps ----------
  const steps = useMemo(() => {
    const base: { key: string; label: string; icon: string }[] = [];
    base.push(
      { key: "objectives", label: "Objectives", icon: "Target" },
      { key: "interventions", label: "Interventions", icon: "ClipboardList" },
      { key: "schedule", label: "Schedule", icon: "CalendarClock" },
      { key: "precautions", label: "Precautions", icon: "ShieldAlert" },
      { key: "review", label: "Review & save", icon: "CheckCircle2" },
    );
    return base;
  }, [mode]);
  const [stepIdx, setStepIdx] = useState(0);
  const step = steps[stepIdx];

  const stepFields: Record<string, string[]> = {
    diagnosis: ["diagnosisId"],
    objectives: ["objectives"],
    interventions: ["interventions"],
    schedule: [],
    precautions: [],
    review: mode === "revise" ? ["changeReason"] : [],
  };

  const goNext = async () => {
    const fields = stepFields[step.key] || [];
    const ok = fields.length === 0 ? true : await form.trigger(fields as never, { shouldFocus: true });
    if (ok) setStepIdx((i) => Math.min(steps.length - 1, i + 1));
  };

  // ---------- submit ----------
  const buildBody = (v: FormValues, activate: boolean) => {
    const schedule = {
      sessionsPerWeek: intOrNull(v.sessionsPerWeek),
      scheduleUnit: v.scheduleUnit,
      expectedTotalSessions: intOrNull(v.expectedTotalSessions),
      sessionDurationMin: intOrNull(v.sessionDurationMin),
      startDate: dateOrNull(v.startDate),
      endDate: dateOrNull(v.endDate),
      reviewThresholdSessions: intOrNull(v.reviewThresholdSessions),
    };
    const precautions = {
      contraindications: v.contraindications || null,
      restrictions: v.restrictions || null,
      activitiesToAvoid: v.activitiesToAvoid || null,
      specialPrecautions: v.specialPrecautions || null,
      patientRecommendations: v.patientRecommendations || null,
      referralInstructions: v.referralInstructions || null,
    };
    if (mode === "revise") {
      return {
        objectives: v.objectives.map((o) => ({
          description: o.description, target: o.target || null,
          timeline: o.timeline || null, priority: o.priority || null, condition: o.condition || null,
        })),
        interventions: v.interventions.map((iv) => ({
          name: iv.name, targetArea: iv.targetArea || null, frequency: iv.frequency || null,
          duration: iv.duration || null, intensity: iv.intensity || null, instructions: iv.instructions || null, condition: iv.condition || null,
        })),
        schedule, precautions, changeReason: v.changeReason.trim(),
      };
    }
    const shared = {
      objectives: v.objectives.map((o) => ({
        description: o.description, target: o.target || null,
        timeline: o.timeline || null, priority: o.priority || null, condition: o.condition || null,
      })),
      interventions: v.interventions.map((iv) => ({
        name: iv.name, targetArea: iv.targetArea || null, frequency: iv.frequency || null,
        duration: iv.duration || null, intensity: iv.intensity || null, instructions: iv.instructions || null, condition: iv.condition || null,
      })),
      ...schedule,
    };
    // POST (create) expects precautions nested; PATCH (edit) expects them flat and must not carry a status change
    return mode === "create"
      ? { diagnosisId: v.diagnosisId, status: activate ? "ACTIVE" : "DRAFT", ...shared, precautions }
      : { ...shared, ...precautions };
  };

  const submitMutation = useMutation({
    mutationFn: async ({ activate }: { activate: boolean }) => {
      const v = form.getValues();
      if (mode === "create") {
        return plansApi.create(buildBody(v, activate) as never);
      }
      if (mode === "edit" && sourcePlanId) {
        const updated = await plansApi.update(sourcePlanId, buildBody(v, activate));
        return activate ? plansApi.activate(updated.id) : updated;
      }
      // revise
      const newPlan = await plansApi.revise(sourcePlanId as string, buildBody(v, activate));
      return activate ? plansApi.activate(newPlan.id) : newPlan;
    },
    onSuccess: (plan, vars) => {
      qc.invalidateQueries({ queryKey: ["plans"] });
      celebrate(
        mode === "revise"
          ? `Plan v${plan.version} ${vars.activate ? "activated" : "saved as draft"} — previous version preserved`
          : mode === "edit"
            ? `Draft v${plan.version} ${vars.activate ? "activated" : "saved"}`
            : `Plan ${vars.activate ? `v${plan.version} created and activated` : "saved as draft"}`
      );
      onDone(plan);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // steps can be visited in any order, so a save that fails validation goes to where the problem is
  const showProblem = (errors: object) => {
    const key = ["objectives", "interventions", "review"].find((k) => (k === "review" ? "changeReason" : k) in errors);
    const at = steps.findIndex((st) => st.key === key);
    if (at >= 0) setStepIdx(at);
    toast.error(key === "review" ? "Give a reason for the change" : `Complete the ${key === "interventions" ? "interventions" : "objectives"} before saving`);
  };
  const saveDraft = form.handleSubmit(() => submitMutation.mutate({ activate: false }), showProblem);
  const saveActivate = form.handleSubmit(() => submitMutation.mutate({ activate: true }), showProblem);

  // ---------- unsaved-changes protection (cancel, breadcrumb, sidebar, tab close) ----------
  const dirty = form.formState.isDirty && !submitMutation.isSuccess;
  const requestLeave = () => { if (dirty) setLeaveOpen(true); else onCancel(); };
  // breadcrumb links ask before discarding unsaved changes
  const guarded = (go?: () => void) => go && (() => { if (dirty) { pendingLeave.current = go; setLeaveOpen(true); } else go(); });
  const finishLeave = () => {
    setLeaveOpen(false);
    setNavGuard(null);
    const go = pendingLeave.current;
    pendingLeave.current = null;
    if (go) go(); else onCancel();
  };
  useEffect(() => {
    if (!dirty) return;
    setNavGuard((proceed) => { pendingLeave.current = proceed; setLeaveOpen(true); return true; });
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => { setNavGuard(null); window.removeEventListener("beforeunload", h); };
  }, [dirty]);

  // the body chart, as it stands after the latest assessment or session
  const caseDiagnosis = mode === "create" ? diagnosesQuery.data?.find((e) => e.id === diagnosisIdWatch) : sourceQuery.data?.diagnosis;
  const bodyPatientId = mode === "create" ? selectedPatientId : sourceQuery.data?.diagnosis.patient.id;
  const bodyQuery = useQuery({
    queryKey: ["patient", bodyPatientId, "body-history"],
    queryFn: () => apiFetch<{ items: BodyRecord[] }>(`/api/patients/${bodyPatientId}/body-history`),
    enabled: !!bodyPatientId,
  });
  const caseFindings = useMemo(
    () => (bodyQuery.data ? findingsForCase([...currentByPart(bodyQuery.data.items).values()], caseDiagnosis?.bodyPart) : []),
    [bodyQuery.data, caseDiagnosis],
  );

  // the diagnoses shown beside the figure on the review step
  const together = parseConditions(caseDiagnosis?.conditions);
  const reviewDiagnoses = (together.length ? together : caseDiagnosis ? [caseDiagnosis] : [])
    .map((c) => {
      const d = c as { title: string; category?: string; bodyPart?: string | null; affectedSide?: string | null; severity?: string | null; explanation?: string | null };
      return { title: d.title, category: d.category ?? "", bodyPart: d.bodyPart ?? "", affectedSide: d.affectedSide ?? "", severity: d.severity ?? "", explanation: d.explanation ?? "" };
    });

  // ---------- loading states ----------
  if ((mode === "edit" || mode === "revise") && sourceQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    );
  }
  if ((mode === "edit" || mode === "revise") && !sourceQuery.data) {
    return <EmptyStateCompact message={sourceQuery.error instanceof Error ? sourceQuery.error.message : "Plan not found"} />;
  }

  const source = sourceQuery.data;
  const selectedPatient = patientsQuery.data?.find((p) => p.id === selectedPatientId);
  const selectedDiagnosis = diagnosesQuery.data?.find((e) => e.id === diagnosisIdWatch);

  const patientForStrip = mode === "create"
    ? (pickedPatient ?? patientInfoQ.data ?? null)
    : (source?.diagnosis.patient ?? null);
  const stripName = patientForStrip ? fullName(patientForStrip as never) : "";
  const stripCode = (patientForStrip as { patientCode?: string } | null)?.patientCode || "";
  const stripPatientId = mode === "create" ? selectedPatientId : source?.diagnosis.patient.id;
  const stripDiagnosis = mode === "create" ? selectedDiagnosis?.title : source?.diagnosis.title;
  // the diagnoses this case covers, for saying which one each goal and intervention is for
  const conditions = parseConditions(mode === "create" ? selectedDiagnosis?.conditions : source?.diagnosis.conditions).map((c) => c.title);

  // gate (create): wait for a preselected diagnosis to resolve before showing the pop-up
  const awaitingPreselect = !!preselectDiagnosisId && !diagnosesQuery.isError && (diagnosesQuery.isLoading || !diagnosesQuery.data);
  const showGate = mode === "create" && !diagnosisIdWatch && !awaitingPreselect;

  const stepDone = (key: string): boolean => {
    switch (key) {
      case "objectives": return (objectivesWatch || []).some((o) => o?.description?.trim());
      case "interventions": return (interventionsWatch || []).some((iv) => iv?.name?.trim());
      case "schedule": return !!(intOrNull(perWeekW) || intOrNull(totalW) || startW);
      case "precautions": return false;
      default: return false;
    }
  };

  return (
    <div className="space-y-4">
      <PageBreadcrumb items={[...trail.map((c) => ({ label: c.label, onClick: guarded(c.onClick) })), { label: title }]} />
      <PageHeader title={title} description={subtitle} icon="ClipboardList" />

      {/* patient strip */}
      {(mode !== "create" || diagnosisIdWatch) ? (
        <div className="flex flex-col gap-3 gradient-border rounded-lg bg-card p-3 md:flex-row md:items-center md:justify-between md:px-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-sm font-semibold text-navy-800">
              {initials(stripName)}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="min-w-0 truncate text-sm font-semibold">
                  {stripPatientId && stripName ? (
                    <button type="button" title="Open patient profile" className="truncate text-left transition-colors hover:text-navy-800 hover:underline focus-visible:outline-none focus-visible:underline" onClick={() => navigate("patients", { patientId: stripPatientId })}>{stripName}</button>
                  ) : (stripName || "—")}
                </p>
                {stripCode ? <span className="rounded-md bg-navy-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-navy-800">{stripCode}</span> : null}
                {source ? <StatusBadge status={source.status} /> : null}
              </div>
              <p className="truncate text-xs text-muted-foreground">{stripDiagnosis || "—"}</p>
            </div>
          </div>
          <dl className="flex flex-wrap gap-x-8 gap-y-1">
            <div><dt className="label-caps-sm">Mode</dt><dd className="text-sm font-medium">{mode === "create" ? "New plan" : mode === "edit" ? "Editing draft" : "Revising"}</dd></div>
            {source ? <div><dt className="label-caps-sm">Version</dt><dd className="text-sm font-medium">v{source.version}</dd></div> : null}
          </dl>
        </div>
      ) : null}

      <div className="grid w-full gap-5 lg:grid-cols-[290px_minmax(0,1fr)] *:min-w-0">
        {/* step list + live summary */}
        <div className="hidden space-y-3 self-start lg:sticky lg:top-28 lg:block">
          <nav className="rounded-lg border bg-white p-2">
            {steps.map((st, i) => {
              const done = stepDone(st.key);
              return (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setStepIdx(i)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                    i === stepIdx ? "bg-navy-50 font-semibold text-navy-800" : "text-muted-foreground hover:bg-muted/60"
                  }`}
                >
                  <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                    done ? "border-emerald-300 bg-emerald-100 text-emerald-700" : i === stepIdx ? "border-navy-800 bg-navy-100 text-navy-800" : "border-border"
                  }`}>
                    <AtomIcon name={done ? "Check" : st.icon} className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{st.label}</span>
                  {st.key !== "review" ? (
                    <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-muted-foreground/70">{["objectives", "interventions"].includes(st.key) ? "Core" : "Optional"}</span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="space-y-3 rounded-lg border bg-card p-4">
            <p className="label-caps-sm">Plan summary</p>
            <div className="grid grid-cols-2 gap-2 text-center text-xs *:min-w-0">
              <div className="rounded-lg border px-2 py-1.5"><p className="font-semibold">{(objectivesWatch || []).filter((o) => o?.description?.trim()).length}</p><p className="text-[10px] text-muted-foreground">Objectives</p></div>
              <div className="rounded-lg border px-2 py-1.5"><p className="font-semibold">{(interventionsWatch || []).filter((iv) => iv?.name?.trim()).length}</p><p className="text-[10px] text-muted-foreground">Interventions</p></div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs *:min-w-0">
              <div><p className="text-muted-foreground">Sessions / {periodName(unitW)}</p><p className="font-medium">{intOrNull(perWeekW) ?? "—"}</p></div>
              <div><p className="text-muted-foreground">Total sessions</p><p className="font-medium">{intOrNull(totalW) ?? "—"}</p></div>
              <div><p className="text-muted-foreground">Start</p><p className="font-medium">{startW || "—"}</p></div>
              <div><p className="text-muted-foreground">End</p><p className="font-medium">{endW || "—"}</p></div>
            </div>
          </div>
        </div>

        <div className="w-full min-w-0 space-y-4 **:data-[slot=card]:w-full">
      {/* mobile / tablet step chips */}
      <div className="custom-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-1 lg:hidden">
        {steps.map((st, i) => {
          const isCurrent = i === stepIdx;
          const isPast = i < stepIdx;
          return (
            <button
              key={st.key}
              type="button"
              onClick={() => setStepIdx(i)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                isCurrent ? "border-navy-800 bg-navy-800 text-white" : isPast ? "border-navy-200 bg-navy-50 text-navy-800" : "border-slate-200 bg-white text-muted-foreground"
              }`}
            >
              {isPast ? <AtomIcon name="Check" className="h-3 w-3" /> : <span>{i + 1}</span>}
              {st.label}
            </button>
          );
        })}
      </div>

      {/* ---------- STEP: objectives ---------- */}
      {step.key === "objectives" ? <ObjectivesStep conditions={conditions} form={form} fields={objectiveFields} onAdd={() => appendObjective({ ...emptyObjective })} onRemove={removeObjective} /> : null}

      {/* ---------- STEP: interventions ---------- */}
      {step.key === "interventions" ? <InterventionsStep conditions={conditions} form={form} fields={interventionFields} onAdd={() => appendIntervention({ ...emptyIntervention })} onRemove={removeIntervention} findings={caseFindings} onReplace={replaceInterventions} /> : null}

      {/* ---------- STEP: schedule ---------- */}
      {step.key === "schedule" ? <ScheduleStep form={form} totals={totals} onApplyTotal={applyObjectives} /> : null}

      {/* ---------- STEP: precautions ---------- */}
      {step.key === "precautions" ? <PrecautionsStep form={form} /> : null}

      {/* ---------- STEP: review ---------- */}
      {step.key === "review" ? <ReviewStep form={form} mode={mode} objectives={objectivesWatch} interventions={interventionsWatch} perWeek={perWeekW} unit={unitW} total={totalW} duration={durationW} start={startW} end={endW} diagnosisLabel={selectedDiagnosis?.title || diagnosisIdWatch || "—"} findings={caseFindings} diagnoses={reviewDiagnoses} /> : null}

      {/* ---------- sticky action bar ---------- */}
      <div className="sticky bottom-0 z-10 rounded-lg border bg-background/95 p-3 backdrop-blur">
        <div className="toolbar-row">
          <div className="flex items-center gap-3">
            <Button type="button" variant="ghost" size="sm" onClick={requestLeave} disabled={submitMutation.isPending}>
              <AtomIcon name="ArrowLeft" className="h-4 w-4" />{trail.length > 1 ? "Back" : "Back to list"}
            </Button>
            <span className="hidden text-xs text-muted-foreground sm:inline">Step {stepIdx + 1} of {steps.length}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {stepIdx > 0 ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setStepIdx((i) => i - 1)} disabled={submitMutation.isPending}>Previous</Button>
            ) : null}
            {stepIdx < steps.length - 1 ? (
              <Button type="button" size="sm" onClick={goNext}>
                Continue <AtomIcon name="ArrowRight" className="ml-1.5 h-4 w-4" />
              </Button>
            ) : (
              <>
                <Button type="button" variant="outline" size="sm" disabled={submitMutation.isPending} onClick={saveDraft}>
                  {submitMutation.isPending ? <AtomIcon name="Loader2" className="mr-1.5 h-4 w-4 animate-spin" /> : <AtomIcon name="Save" className="mr-1.5 h-4 w-4" />}
                  {mode === "revise" ? "Save new version (draft)" : mode === "edit" ? "Save changes" : "Save draft"}
                </Button>
                <Button type="button" size="sm" disabled={submitMutation.isPending} onClick={saveActivate}>
                  {submitMutation.isPending ? <AtomIcon name="Loader2" className="mr-1.5 h-4 w-4 animate-spin" /> : <AtomIcon name="Zap" className="mr-1.5 h-4 w-4" />}
                  {mode === "revise" ? "Save & activate new version" : "Save & activate"}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
        </div>
      </div>

      {/* start pop-up: choose patient & diagnosis (new plans only) */}
      <Dialog open={showGate} onOpenChange={(v) => { if (!v) onCancel(); }}>
        <DialogContent showCloseButton={false} className="sm:max-w-lg" onInteractOutside={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle>Start treatment plan</DialogTitle>
            <DialogDescription>Plans are created against an open diagnosis that already has a completed assessment.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Field label="Patient">
              <PatientSearchSelect
                autoFocus
                selected={pickedPatient}
                onSelect={(pt) => { setPickedPatient(pt); setSelectedPatientId(pt.id); form.setValue("diagnosisId", ""); }}
                onClear={() => { setPickedPatient(null); setSelectedPatientId(""); form.setValue("diagnosisId", ""); }}
              />
            </Field>
            {selectedPatientId ? (
              <Field label="Diagnosis">
                {diagnosesQuery.isLoading ? <Skeleton className="h-9 w-full" /> : null}
                {diagnosesQuery.data && diagnosesQuery.data.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No open diagnoses for this patient — make an assessment first (the diagnosis is recorded there).</p>
                ) : null}
                {diagnosesQuery.data && diagnosesQuery.data.length > 0 ? (
                  <Select value={diagnosisIdWatch || ""} onValueChange={(v) => form.setValue("diagnosisId", v, { shouldValidate: true })}>
                    <SelectTrigger className="w-full"><SelectValue placeholder="Select diagnosis…" /></SelectTrigger>
                    <SelectContent>
                      {diagnosesQuery.data.map((e) => (
                        <SelectItem key={e.id} value={e.id}>
                          {e.title} · {e.status.replace(/_/g, " ").toLowerCase()}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}
              </Field>
            ) : null}
            <p className="text-xs text-muted-foreground">Choosing a diagnosis opens the plan form.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onCancel}>Cancel</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={leaveOpen} onOpenChange={(v) => { setLeaveOpen(v); if (!v) pendingLeave.current = null; }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Leave this plan?</DialogTitle>
            <DialogDescription>You have unsaved changes. Leaving will discard them.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:justify-end">
            <Button variant="outline" onClick={() => setLeaveOpen(false)}>Keep editing</Button>
            <Button variant="outline" className="text-rose-600 hover:text-rose-700" onClick={finishLeave}>Discard &amp; leave</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
